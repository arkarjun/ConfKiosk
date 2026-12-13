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
    if (status === 'Pending Payment') {
      awaitingPayment.push({ id: row.RegistrationId, since: String(row.Timestamp), amount: row.Price });
    }
    if (status === 'Payment Submitted') {
      awaitingVerification.push({
        id: row.RegistrationId, since: String(row.Timestamp), amount: row.Price,
        paymentRef: row.PaymentRef || '', senderId: row.SenderId || ''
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
    hasPaymentQr: !!config.PaymentQrDataUri,
    eventStartDate: config.EventStartDate || '',
    eventDays: Number(config.EventDays) || 1
  };
}

/**
 * Admin action: saves every text/number Event setting in one batch. The
 * payment QR image is saved separately (ticketsAdminSavePaymentQr) since
 * it is a large blob and an admin usually only changes it rarely.
 *
 * eventStartDate/eventDays are not strictly validated beyond eventDays
 * being a whole number of 1 or more - an unrecognisable or blank
 * eventStartDate is simply treated as "single-day event" by
 * ticketsGetEventDates_ (TicketsConfig.gs), the same as if these two
 * fields had never been touched, rather than rejected here.
 */
function ticketsAdminSaveSettings(payload) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  payload = payload || {};
  var delayHours = Number(payload.paymentDelayHours);
  if (isNaN(delayHours) || delayHours < 0) {
    return { ok: false, error: 'Email delay (hours) must be 0 or more.' };
  }
  var eventDays = Number(payload.eventDays);
  if (isNaN(eventDays) || eventDays < 1) {
    return { ok: false, error: 'Number of event days must be 1 or more.' };
  }
  setConfigValues_(ss, {
    'tickets.EventName': String(payload.eventName || '').trim(),
    'tickets.SenderName': String(payload.senderName || '').trim(),
    'tickets.ReplyTo': String(payload.replyTo || '').trim(),
    'tickets.EmailIntro': String(payload.emailIntro || ''),
    'tickets.EmailNote': String(payload.emailNote || ''),
    'tickets.PaymentInstructions': String(payload.paymentInstructions || ''),
    'tickets.PaymentDelayHours': delayHours,
    'tickets.SupportEmail': String(payload.supportEmail || '').trim(),
    'tickets.EventStartDate': String(payload.eventStartDate || '').trim(),
    'tickets.EventDays': Math.floor(eventDays)
  });
  log_(ss, 'tickets', email, 'settings_saved', 'Event settings updated');
  return { ok: true };
}

/**
 * Admin action: stores the uploaded payment QR code image as a data:
 * URI - the same self-contained pattern already used for check-in QR
 * codes (see QrCode.gs), so no Drive file or external hosting is
 * needed. A Sheet cell holds up to 50,000 characters; 45,000 leaves
 * headroom, so a too-large image gets a clear error rather than a
 * silent truncation.
 */
function ticketsAdminSavePaymentQr(dataUri) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  dataUri = String(dataUri || '').trim();
  if (!dataUri) return { ok: false, error: 'Choose an image first.' };
  if (dataUri.indexOf('data:image/') !== 0) {
    return { ok: false, error: 'That does not look like an image file.' };
  }
  if (dataUri.length > 45000) {
    return { ok: false, error: 'That image is too large to store. Please use a smaller or more compressed image (a cropped screenshot usually works well).' };
  }
  setConfigValues_(ss, { 'tickets.PaymentQrDataUri': dataUri });
  log_(ss, 'tickets', email, 'payment_qr_updated', dataUri.length + ' characters');
  return { ok: true };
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
