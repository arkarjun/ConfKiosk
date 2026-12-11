function getAdminSummary() {
  var rows = getTab_(TABS.REGISTRATIONS).getDataRange().getValues();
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
function releaseRegistration(registrationId, adminEmail) {
  if (!isAdmin(adminEmail)) throw new Error('Not authorised.');
  var sheet = getTab_(TABS.REGISTRATIONS);
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] === registrationId) {
      var couponCode = rows[i][3];
      sheet.getRange(i + 1, 6).setValue('Cancelled');
      if (couponCode) releaseCoupon(couponCode, adminEmail);
      logEvent(adminEmail, 'registration_released', registrationId);
      return { ok: true };
    }
  }
  return { ok: false, error: 'Registration not found.' };
}
