/**
 * Registration.gs - the registration form's main entry point.
 */

function ticketsGetTicketTypes() {
  var ss = getKernelSs_();
  var rows = getSheetOrThrow_(ss, SHEET_TICKET_TYPES).getDataRange().getValues();
  var types = [];
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][3] === true || String(rows[i][3]).toUpperCase() === 'TRUE') {
      types.push({ id: rows[i][0], name: rows[i][1], price: Number(rows[i][2]) });
    }
  }
  return types;
}

function ticketsGetTicketPrice_(ss, ticketTypeId) {
  var rows = getSheetOrThrow_(ss, SHEET_TICKET_TYPES).getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] === ticketTypeId && (rows[i][3] === true || String(rows[i][3]).toUpperCase() === 'TRUE')) {
      return Number(rows[i][2]);
    }
  }
  throw new Error('Unknown ticket type: ' + ticketTypeId);
}

/**
 * Main entry point, called from Register.html via google.script.run.
 * formData = { ticketTypeId, couponCode, answers: {questionId: value, ...},
 * hp: '', editRegistrationId: '' }
 *
 * editRegistrationId is set only when the registrant used the Payment
 * screen's Back button to return to the registration form and change
 * something before paying. When it still names a Pending Payment
 * registration, that same row is updated in place - its old coupon hold
 * released and the new one taken - instead of a second registration
 * being created (2026-12-17). Left blank (the normal case), this is an
 * ordinary new registration, exactly as before.
 *
 * NOTE: Razorpay Payment Link creation is not wired yet (next build phase,
 * same as before this port) - a non-zero price currently just parks the
 * registration as Pending Payment.
 */
function ticketsSubmitRegistration(formData) {
  if (formData.hp) {
    return { ok: false, error: 'Submission rejected.' };
  }

  var ss = getKernelSs_();
  var errors = ticketsValidateAnswers_(ss, formData.answers || {});
  if (errors.length) {
    return { ok: false, error: errors.join(' ') };
  }

  var registrationsSheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);

  var editId = formData.editRegistrationId ? String(formData.editRegistrationId).trim() : '';
  var editing = editId ? findRowByHeader_(registrationsSheet, 'RegistrationId', editId) : null;
  if (editId && (!editing || editing.row.Status !== 'Pending Payment')) {
    return { ok: false, error: 'This registration can no longer be edited - it may already be verified. Contact the organisers if you need a change.' };
  }

  var basePrice = ticketsGetTicketPrice_(ss, formData.ticketTypeId);

  // Editing an existing Pending Payment registration: give back its old
  // coupon hold first, so taking the new one below never double-counts
  // the same registration's use of a coupon against itself.
  if (editing && editing.row.CouponCode) {
    ticketsReleaseCoupon_(ss, editing.row.CouponCode);
  }

  var couponResult = ticketsHoldCoupon_(ss, formData.couponCode);
  if (!couponResult.ok) {
    // The edit is rejected - put the old hold back exactly as it was,
    // rather than leaving the original registration worse off.
    if (editing && editing.row.CouponCode) ticketsHoldCoupon_(ss, editing.row.CouponCode);
    return { ok: false, error: couponResult.error };
  }

  var discount = couponResult.discountPercent || 0;
  var finalPrice = Math.round(basePrice * (100 - discount) / 100);

  var registrationId = editing ? editing.row.RegistrationId : Utilities.getUuid();
  var status = finalPrice === 0 ? 'Confirmed' : 'Pending Payment';
  var answers = formData.answers || {};

  // Written by header, not position: the fixed fields plus one entry per
  // answer, keyed by its QuestionId - each lands in that question's own
  // column (see ticketsSetup_), wherever it currently sits on the sheet.
  // A question added after this Sheet was last set up would otherwise
  // have no column yet, and appendRowByHeader_ would silently drop its
  // answer - ensureColumns_ here closes that gap by adding any missing
  // question column on the spot, the same way Pulse's storeResponse_
  // grows Responses at submission time (2026-12-17), so no separate
  // setup re-run is needed after adding a question.
  ensureColumns_(registrationsSheet, ticketsGetQuestions_(ss).map(function (q) { return q.QuestionId; }));

  var values = {
    TicketTypeId: formData.ticketTypeId,
    CouponCode: formData.couponCode || '',
    Price: finalPrice,
    Status: status
  };
  Object.keys(answers).forEach(function (qid) { values[qid] = answers[qid]; });

  if (editing) {
    // Only the fields above are touched - setRowByHeader_ leaves
    // RegistrationId, Timestamp, QRCode, CheckedIn and every other
    // column on this row exactly as they were.
    setRowByHeader_(registrationsSheet, editing.rowNumber, values);
    log_(ss, 'tickets', 'system', 'registration_edited', registrationId + ' (' + status + ')');
  } else {
    values.RegistrationId = registrationId;
    values.Timestamp = new Date();
    values.CheckedIn = false;
    appendRowByHeader_(registrationsSheet, values, 'RegistrationId');
    log_(ss, 'tickets', 'system', 'registration_submitted', registrationId + ' (' + status + ')');
  }

  if (status === 'Confirmed') {
    ticketsConfirmRegistration_(ss, registrationId);
    return { ok: true, status: 'confirmed', registrationId: registrationId };
  }

  return { ok: true, status: 'pending_payment', registrationId: registrationId, amount: finalPrice };
}
