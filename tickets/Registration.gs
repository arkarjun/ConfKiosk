function getTicketTypes() {
  var rows = getTab_(TABS.TICKET_TYPES).getDataRange().getValues();
  var types = [];
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][3] === true || String(rows[i][3]).toUpperCase() === 'TRUE') {
      types.push({ id: rows[i][0], name: rows[i][1], price: Number(rows[i][2]) });
    }
  }
  return types;
}

function getTicketPrice_(ticketTypeId) {
  var match = getTicketTypes().filter(function (t) { return t.id === ticketTypeId; })[0];
  if (!match) throw new Error('Unknown ticket type: ' + ticketTypeId);
  return match.price;
}

/**
 * Main entry point, called from Register.html via google.script.run.
 * formData = { ticketTypeId, couponCode, answers: {questionId: value, ...}, hp: '' }
 *
 * NOTE: Razorpay Payment Link creation is not wired yet (next build phase).
 * A non-zero price currently just parks the registration as Pending Payment.
 */
function submitRegistration(formData) {
  if (formData.hp) {
    return { ok: false, error: 'Submission rejected.' };
  }

  var errors = validateAnswers_(formData.answers || {});
  if (errors.length) {
    return { ok: false, error: errors.join(' ') };
  }

  var basePrice = getTicketPrice_(formData.ticketTypeId);
  var couponResult = holdCoupon_(formData.couponCode);
  if (!couponResult.ok) {
    return { ok: false, error: couponResult.error };
  }

  var discount = couponResult.discountPercent || 0;
  var finalPrice = Math.round(basePrice * (100 - discount) / 100);

  var registrationId = Utilities.getUuid();
  var status = finalPrice === 0 ? 'Confirmed' : 'Pending Payment';

  getTab_(TABS.REGISTRATIONS).appendRow([
    registrationId,
    new Date(),
    formData.ticketTypeId,
    formData.couponCode || '',
    finalPrice,
    status,
    JSON.stringify(formData.answers || {}),
    '',
    false,
    '',
    '',
    ''
  ]);
  logEvent('system', 'registration_submitted', registrationId + ' (' + status + ')');

  if (status === 'Confirmed') {
    confirmRegistration_(registrationId);
    return { ok: true, status: 'confirmed', registrationId: registrationId };
  }

  return { ok: true, status: 'pending_payment', registrationId: registrationId, amount: finalPrice };
}
