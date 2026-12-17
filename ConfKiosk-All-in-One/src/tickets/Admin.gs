/**
 * Admin.gs - the admin page's settings/summary/action entry points.
 * Coupon generation lives in Coupons.gs; ticket-type CRUD in
 * TicketTypes.gs; payment-proof submission + verification in
 * Payment.gs; check-in in CheckIn.gs.
 */

/**
 * Pending registrations split into two queues: awaitingPayment (no
 * proof submitted yet - a registrant may still be looking at the QR
 * code) and awaitingVerification (a payment reference + sender ID have
 * been submitted, waiting on an admin to check a bank/UPI statement
 * and confirm or reject). See Payment.gs for the two admin actions
 * these feed - ticketsConfirmPayment and the existing
 * ticketsReleaseRegistration (reused here as "reject").
 */
function ticketsGetAdminSummary() {
  var ss = getKernelSs_();
  requireAdmin_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
  var confirmedCount = 0;
  var awaitingPayment = [];
  var awaitingVerification = [];
  allRowsByHeader_(sheet, 'RegistrationId').forEach(function (entry) {
    var row = entry.row;
    var status = row.Status;
    if (status === 'Confirmed') confirmedCount++;
    // name/email read the same way Email.gs's ticketsConfirmRegistration_
    // does: by the default QuestionIds these two questions are seeded with
    // (see ticketsSetup_). An admin who renames either question's
    // QuestionId away from "name"/"email" would need this updated to
    // match - there is no error today if they no longer line up, the
    // value is just blank.
    if (status === 'Pending Payment') {
      awaitingPayment.push({
        id: row.RegistrationId, since: String(row.Timestamp), amount: row.Price,
        name: row.name || '', email: row.email || ''
      });
    }
    if (status === 'Payment Submitted') {
      awaitingVerification.push({
        id: row.RegistrationId, since: String(row.Timestamp), amount: row.Price,
        paymentRef: row.PaymentRef || '', senderId: row.SenderId || '',
        name: row.name || '', email: row.email || ''
      });
    }
  });
  return { confirmedCount: confirmedCount, awaitingPayment: awaitingPayment, awaitingVerification: awaitingVerification };
}

/**
 * Admin action: every registration (not just the two action queues
 * above), each with its answers already keyed by question id (read
 * straight from that question's own column, not parsed out of a JSON
 * blob), plus the live Tickets_Questions list (id + label, in form
 * order), the live Certify certificate-type list (id + label, []
 * if Certify isn't installed), and the live event-day list (id +
 * label, [] for a single-day event - see TicketsConfig.gs's
 * ticketsGetEventDateOptions_) so the client can render one column per
 * question, one TRUE/FALSE column per certificate type, and one
 * Yes/No column per event day - including any question, certificate
 * type or event day an admin has since added, edited or removed -
 * without a code change. Backs the admin page's searchable/filterable
 * "All registrations" table. Read-only: no action here, unlike the
 * two verification queues in ticketsGetAdminSummary.
 */
function ticketsAdminListRegistrations() {
  var ss = getKernelSs_();
  requireAdmin_(ss);
  var questions = ticketsGetQuestions_(ss).map(function (q) {
    return { id: q.QuestionId, label: q.Label };
  });
  var certs = (typeof certifyGetCertTypesForIntegration_ === 'function') ? certifyGetCertTypesForIntegration_(ss) : [];
  var checkinDays = ticketsGetEventDateOptions_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
  var registrations = allRowsByHeader_(sheet, 'RegistrationId').map(function (entry) {
    var row = entry.row;
    var answers = {};
    questions.forEach(function (q) { if (row[q.id] !== undefined) answers[q.id] = row[q.id]; });
    var certificates = {};
    certs.forEach(function (c) { certificates[c.id] = row['Certificate: ' + c.id] === true || String(row['Certificate: ' + c.id]).toUpperCase() === 'TRUE'; });
    var checkins = {};
    checkinDays.forEach(function (d) {
      var v = row['CheckedIn: ' + d.date];
      checkins[d.date] = v === true || String(v).toUpperCase() === 'TRUE';
    });
    return {
      id: row.RegistrationId,
      timestamp: String(row.Timestamp),
      ticketTypeId: row.TicketTypeId,
      couponCode: row.CouponCode || '',
      price: row.Price,
      status: row.Status,
      answers: answers,
      certificates: certificates,
      checkedIn: row.CheckedIn === true || String(row.CheckedIn).toUpperCase() === 'TRUE',
      checkins: checkins,
      checkInCode: row.CheckInCode || '',
      paymentRef: row.PaymentRef || '',
      senderId: row.SenderId || ''
    };
  });
  return { questions: questions, certs: certs, checkinDays: checkinDays, registrations: registrations };
}

/** Admin action: every Event settings field shown on the admin page, in one read. */
function ticketsAdminGetSettings() {
  var ss = getKernelSs_();
  requireAdmin_(ss);
  var config = ticketsGetConfig_(ss);
  return {
    eventName: config.EventName || '',
    senderName: config.SenderName || '',
    replyTo: config.ReplyTo || '',
    emailIntro: config.EmailIntro || '',
    emailNote: config.EmailNote || '',
    paymentInstructions: config.PaymentInstructions || '',
    paymentDelayHours: Number(config.PaymentDelayHours) || 24,
    supportEmail: config.SupportEmail || '',
    paymentQrImageUrl: ticketsPaymentQrImageUrl_(config.PaymentQrFileId),
    checkinMode: String(config.CheckinMode || 'single').trim().toLowerCase() === 'multi' ? 'multi' : 'single',
    checkinDates: ticketsParseCheckinDatesJson_(config.CheckinDates)
  };
}

/**
 * Admin action: saves every text/number Event setting in one batch. The
 * payment QR image is saved separately (ticketsAdminSavePaymentQr) since
 * it is a large blob and an admin usually only changes it rarely.
 *
 * eventName/senderName/replyTo write the kernel's own shared,
 * unprefixed EventName/OrganiserName/ReplyToEmail rows, not
 * tickets.-prefixed ones - every module now reads and writes these
 * same three rows (see TicketsConfig.gs's file comment).
 *
 * checkinDates is cleaned up (deduplicated, sorted, anything not a
 * real calendar date dropped) by ticketsNormalizeCheckinDates_ before
 * being stored, so the admin page's dynamic per-day date pickers never
 * need to get that right themselves. checkinMode "multi" with no
 * valid dates left after cleaning is rejected rather than silently
 * saved as an empty multi-day event; anything else for checkinMode is
 * treated as "single", the same as if this field had never been
 * touched.
 */
function ticketsAdminSaveSettings(payload) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  payload = payload || {};
  var delayHours = Number(payload.paymentDelayHours);
  if (isNaN(delayHours) || delayHours < 0) {
    return { ok: false, error: 'Email delay (hours) must be 0 or more.' };
  }
  var checkinMode = String(payload.checkinMode || 'single').trim().toLowerCase() === 'multi' ? 'multi' : 'single';
  var checkinDates = ticketsNormalizeCheckinDates_(payload.checkinDates);
  if (checkinMode === 'multi' && !checkinDates.length) {
    return { ok: false, error: 'Add at least one event day, or switch back to single check-in.' };
  }
  setConfigValues_(ss, {
    EventName: String(payload.eventName || '').trim(),
    OrganiserName: String(payload.senderName || '').trim(),
    ReplyToEmail: String(payload.replyTo || '').trim(),
    'tickets.EmailIntro': String(payload.emailIntro || ''),
    'tickets.EmailNote': String(payload.emailNote || ''),
    'tickets.PaymentInstructions': String(payload.paymentInstructions || ''),
    'tickets.PaymentDelayHours': delayHours,
    'tickets.SupportEmail': String(payload.supportEmail || '').trim(),
    'tickets.CheckinMode': checkinMode,
    'tickets.CheckinDates': JSON.stringify(checkinMode === 'multi' ? checkinDates : [])
  });
  log_(ss, 'tickets', email, 'settings_saved', 'Event settings updated');
  return { ok: true };
}

/**
 * Finds the Drive folder admin-uploaded files for this event (just the
 * payment QR image today) are stored in, creating it the first time
 * and remembering its ID in tickets.DriveUploadsFolderId so later
 * uploads land in the same folder rather than a fresh one every time.
 * If a previously-remembered folder has since become unreachable (for
 * example deleted from Drive, or owned by an admin whose access has
 * since changed), DriveApp.getFolderById throws and a fresh folder is
 * created and remembered in its place - nothing further to clean up.
 */
function ticketsFindOrCreateUploadsFolder_(ss) {
  var raw = getConfigMap_(ss);
  var folderId = raw['tickets.DriveUploadsFolderId'];
  if (folderId) {
    try {
      return DriveApp.getFolderById(folderId);
    } catch (err) {
      // Unreachable - fall through and create a fresh one below.
    }
  }
  var folder = DriveApp.createFolder('ConfKiosk Uploads - ' + ss.getName());
  setConfigValues_(ss, { 'tickets.DriveUploadsFolderId': folder.getId() });
  return folder;
}

/**
 * Uploads a decoded image blob as the event's payment QR code: finds
 * or creates the uploads folder above, trashes whichever file
 * tickets.PaymentQrFileId currently points at (if any - replacing an
 * old upload rather than leaving it behind every time an admin changes
 * the QR image; a failure here, e.g. the old file is already gone, is
 * swallowed rather than blocking the new upload), creates the new file
 * inside that folder, shares it "Anyone with the link can view" (the
 * registration page is public - anyone can open it with no Google
 * sign-in, so the image has to be fetchable the same way), and saves
 * the new file's ID to Config. Returns the new file's ID.
 *
 * Runs as whichever admin account saves it: the admin deployment runs
 * as the accessing user, not as the script owner (see
 * ../../docs/ARCHITECTURE.md "Admin identity"), so the file lands in
 * that admin's own Drive, and the first admin ever to trigger this
 * sees a one-time Google authorisation prompt for Drive access. See
 * docs/tickets.md's "Payment QR image storage" note for what that
 * means in practice.
 */
function ticketsUploadPaymentQrBlob_(ss, blob) {
  var folder = ticketsFindOrCreateUploadsFolder_(ss);
  var raw = getConfigMap_(ss);
  var oldFileId = raw['tickets.PaymentQrFileId'];
  if (oldFileId) {
    try {
      DriveApp.getFileById(oldFileId).setTrashed(true);
    } catch (err) {
      // Already gone, or not reachable from this account - nothing to clean up.
    }
  }
  var file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  setConfigValues_(ss, { 'tickets.PaymentQrFileId': file.getId() });
  return file.getId();
}

/**
 * Admin action: uploads the payment QR code image to Google Drive and
 * saves just the resulting file's ID - not a data: URI in a Config
 * cell any more. The earlier cell-based approach was capped at roughly
 * 35KB by a hard Google Sheets cell-size limit (see docs/tickets.md's
 * "Payment QR image storage" note for the full history); storing the
 * file in Drive instead removes that ceiling. The upload itself is
 * still the same file picker on the admin page - only where the image
 * ends up changed.
 *
 * A generous 5MB sanity cap remains here, purely to catch an
 * accidental huge upload - not a platform ceiling like the old one.
 */
function ticketsAdminSavePaymentQr(dataUri) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  dataUri = String(dataUri || '').trim();
  if (!dataUri) return { ok: false, error: 'Choose an image first.' };
  var parts = ticketsExtractDataUriParts_(dataUri);
  if (!parts) return { ok: false, error: 'That does not look like an image file.' };
  var bytes = Utilities.base64Decode(parts.base64);
  if (bytes.length > 5 * 1024 * 1024) {
    return { ok: false, error: 'That image is too large (over 5MB). Please use a smaller or more compressed image.' };
  }
  var blob = Utilities.newBlob(bytes, parts.mimeType, 'payment-qr.' + parts.extension);
  var fileId = ticketsUploadPaymentQrBlob_(ss, blob);
  log_(ss, 'tickets', email, 'payment_qr_updated', 'Drive file ' + fileId);
  return { ok: true, imageUrl: ticketsPaymentQrImageUrl_(fileId) };
}

/** Admin action: abandons a Pending Payment registration and frees its coupon slot. */
function ticketsReleaseRegistration(registrationId) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
  var found = findRowByHeader_(sheet, 'RegistrationId', registrationId);
  if (!found) return { ok: false, error: 'Registration not found.' };
  var couponCode = found.row.CouponCode;
  setRowByHeader_(sheet, found.rowNumber, { Status: 'Cancelled' });
  if (couponCode) ticketsReleaseCoupon(couponCode);
  log_(ss, 'tickets', email, 'registration_released', registrationId);
  return { ok: true };
}
