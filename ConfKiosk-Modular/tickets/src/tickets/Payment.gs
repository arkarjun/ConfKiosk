/**
 * Payment.gs - the manual payment-verification flow for a non-zero
 * price ticket type, for events without a payment gateway yet. An
 * admin uploads a static QR code image (Admin.gs's
 * ticketsAdminSavePaymentQr) and sets payment instructions (Event
 * settings); a registrant scans it, pays outside this app, then comes
 * back and submits a payment reference number + the UPI ID/phone
 * number they paid from (ticketsSubmitPaymentProof below); an admin
 * then checks that against their own bank/UPI statement and either
 * confirms it (ticketsConfirmPayment) or rejects it (the existing
 * ticketsReleaseRegistration in Admin.gs, reused unchanged - it cancels
 * regardless of which pending status the registration is in).
 *
 * Gateway integration (Razorpay or similar) is a later build phase -
 * nothing here calls out to a payment provider.
 */

/**
 * Registrant action: records payment proof for manual verification.
 * Can be called again to correct a typo, as long as the registration
 * has not already been confirmed or cancelled.
 */
function ticketsSubmitPaymentProof(registrationId, paymentRef, senderId) {
  var ss = getKernelSs_();
  paymentRef = String(paymentRef || '').trim();
  senderId = String(senderId || '').trim();
  if (!paymentRef || !senderId) {
    return { ok: false, error: 'Enter both the payment reference number and the UPI ID or phone number you paid from.' };
  }

  var sheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
  var found = findRowByHeader_(sheet, 'RegistrationId', registrationId);
  if (!found) return { ok: false, error: 'Registration not found.' };

  var status = found.row.Status;
  if (status !== 'Pending Payment' && status !== 'Payment Submitted') {
    return { ok: false, error: 'This registration is "' + status + '" and can no longer take payment details.' };
  }
  setRowByHeader_(sheet, found.rowNumber, {
    PaymentRef: safeCell_(paymentRef),
    SenderId: safeCell_(senderId),
    Status: 'Payment Submitted'
  });
  log_(ss, 'tickets', 'system', 'payment_submitted', registrationId + ' (ref ' + paymentRef + ')');

  var config = ticketsGetConfig_(ss);
  return {
    ok: true,
    delayHours: Number(config.PaymentDelayHours) || 24,
    supportEmail: config.SupportEmail || config.ReplyTo || ''
  };
}

/**
 * Admin action: marks a Payment Submitted registration Confirmed and
 * sends the ticket email, via the same path a free/100%-off
 * registration already uses (ticketsConfirmRegistration_, Email.gs).
 */
function ticketsConfirmPayment(registrationId) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
  var found = findRowByHeader_(sheet, 'RegistrationId', registrationId);
  if (!found) return { ok: false, error: 'Registration not found.' };
  if (found.row.Status !== 'Payment Submitted') {
    return { ok: false, error: 'This registration is "' + found.row.Status + '", not awaiting verification.' };
  }
  ticketsConfirmRegistration_(ss, registrationId);
  log_(ss, 'tickets', email, 'payment_confirmed', registrationId);
  return { ok: true };
}
