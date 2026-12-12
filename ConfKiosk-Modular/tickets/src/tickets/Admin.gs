/**
 * Admin.gs - the admin page's two summary/action entry points. Coupon
 * generation lives in Coupons.gs; check-in in CheckIn.gs.
 */

function ticketsGetAdminSummary() {
  var ss = getKernelSs_();
  requireAdmin_(ss);
  var rows = getSheetOrThrow_(ss, SHEET_REGISTRATIONS).getDataRange().getValues();
  var confirmedCount = 0;
  var pending = [];
  for (var i = 1; i < rows.length; i++) {
    var status = rows[i][5];
    if (status === 'Confirmed') confirmedCount++;
    if (status === 'Pending Payment') {
      pending.push({ id: rows[i][0], since: String(rows[i][1]), amount: rows[i][4] });
    }
  }
  return { confirmedCount: confirmedCount, pending: pending };
}

/** Admin action: abandons a Pending Payment registration and frees its coupon slot. */
function ticketsReleaseRegistration(registrationId) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] === registrationId) {
      var couponCode = rows[i][3];
      sheet.getRange(i + 1, 6).setValue('Cancelled');
      if (couponCode) ticketsReleaseCoupon(couponCode);
      log_(ss, 'tickets', email, 'registration_released', registrationId);
      return { ok: true };
    }
  }
  return { ok: false, error: 'Registration not found.' };
}
