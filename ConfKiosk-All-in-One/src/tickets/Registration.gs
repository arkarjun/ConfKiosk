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
 * formData = { ticketTypeId, couponCode, answers: {questionId: value, ...}, hp: '' }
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

  var basePrice = ticketsGetTicketPrice_(ss, formData.ticketTypeId);
  var couponResult = ticketsHoldCoupon_(ss, formData.couponCode);
  if (!couponResult.ok) {
    return { ok: false, error: couponResult.error };
  }

  var discount = couponResult.discountPercent || 0;
  var finalPrice = Math.round(basePrice * (100 - discount) / 100);

  var registrationId = Utilities.getUuid();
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
  var registrationsSheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
  ensureColumns_(registrationsSheet, ticketsGetQuestions_(ss).map(function (q) { return q.QuestionId; }));

  var values = {
    RegistrationId: registrationId,
    Timestamp: new Date(),
    TicketTypeId: formData.ticketTypeId,
    CouponCode: formData.couponCode || '',
    Price: finalPrice,
    Status: status,
    CheckedIn: false
  };
  Object.keys(answers).forEach(function (qid) { values[qid] = answers[qid]; });

  appendRowByHeader_(registrationsSheet, values, 'RegistrationId');
  log_(ss, 'tickets', 'system', 'registration_submitted', registrationId + ' (' + status + ')');

  if (status === 'Confirmed') {
    ticketsConfirmRegistration_(ss, registrationId);
    return { ok: true, status: 'confirmed', registrationId: registrationId };
  }

  return { ok: true, status: 'pending_payment', registrationId: registrationId, amount: finalPrice };
}
