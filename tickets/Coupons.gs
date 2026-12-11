/**
 * Coupon system — both modes stored the same way:
 *  - "shared": one code, MaxUses = N, first-come-first-served.
 *  - "batch":  N distinct codes, each with MaxUses = 1, generated together.
 * Validation doesn't branch on mode — it just checks UsedCount < MaxUses
 * under a lock, which is what makes both modes work through one path.
 * Column 7 ("Remaining") is maintained here as a plain value alongside
 * UsedCount, so an organizer can see it at a glance in the sheet without
 * opening the admin page.
 */

/** Read-only check — does NOT hold/consume a use. For live price preview only. */
function previewCoupon(code) {
  if (!code) return { ok: true, discountPercent: 0 };
  var sheet = getTab_(TABS.COUPONS);
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).toUpperCase() === String(code).toUpperCase()) {
      var maxUses = Number(rows[i][3]);
      var used = Number(rows[i][4]);
      if (rows[i][5] === 'disabled' || used >= maxUses) {
        return { ok: false, error: 'This code is no longer available.' };
      }
      return { ok: true, discountPercent: Number(rows[i][2]) };
    }
  }
  return { ok: false, error: 'That code was not recognised.' };
}

/**
 * Holds one use of a coupon if it still has room — counts against the cap
 * immediately, before payment. Call releaseCoupon to give the slot back
 * if the registration never completes. Only ever called from submitRegistration.
 */
function holdCoupon_(code) {
  if (!code) return { ok: true, discountPercent: 0 };
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getTab_(TABS.COUPONS);
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).toUpperCase() === String(code).toUpperCase()) {
        var status = rows[i][5];
        var maxUses = Number(rows[i][3]);
        var used = Number(rows[i][4]);
        if (status === 'disabled') return { ok: false, error: 'This code is not currently active.' };
        if (used >= maxUses) return { ok: false, error: 'This code is no longer available — contact the organiser or try again shortly.' };
        var newUsed = used + 1;
        sheet.getRange(i + 1, 5).setValue(newUsed);
        sheet.getRange(i + 1, 7).setValue(maxUses - newUsed);
        if (newUsed >= maxUses) sheet.getRange(i + 1, 6).setValue('exhausted');
        logEvent('system', 'coupon_hold', code + ' (' + newUsed + '/' + maxUses + ')');
        return { ok: true, discountPercent: Number(rows[i][2]) };
      }
    }
    return { ok: false, error: 'That code was not recognised.' };
  } finally {
    lock.releaseLock();
  }
}

/** Admin action: releases one held-but-unpaid use, giving the slot back. */
function releaseCoupon(code, adminEmail) {
  if (!isAdmin(adminEmail)) throw new Error('Not authorised.');
  if (!code) return { ok: true };
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getTab_(TABS.COUPONS);
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).toUpperCase() === String(code).toUpperCase()) {
        var maxUses = Number(rows[i][3]);
        var newUsed = Math.max(0, Number(rows[i][4]) - 1);
        sheet.getRange(i + 1, 5).setValue(newUsed);
        sheet.getRange(i + 1, 6).setValue('active');
        sheet.getRange(i + 1, 7).setValue(maxUses - newUsed);
        logEvent(adminEmail, 'coupon_release', code);
        return { ok: true };
      }
    }
    return { ok: false, error: 'Code not found.' };
  } finally {
    lock.releaseLock();
  }
}

/** Admin action: creates a batch of N distinct single-use codes. */
function generateBatchCoupons(prefix, count, discountPercent, adminEmail) {
  if (!isAdmin(adminEmail)) throw new Error('Not authorised.');
  var sheet = getTab_(TABS.COUPONS);
  var codes = [];
  for (var i = 0; i < count; i++) {
    var code = (prefix || 'CODE') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    sheet.appendRow([code, 'batch', discountPercent, 1, 0, 'active', 1]);
    codes.push(code);
  }
  logEvent(adminEmail, 'coupon_batch_created', codes.join(', '));
  return codes;
}

/**
 * Admin action: creates ONE shared code usable up to maxUses times, for
 * sharing in bulk (a WhatsApp group, a poster, a newsletter) rather than
 * distributing distinct codes one per person. If `code` is left blank, one
 * is auto-generated the same way batch codes are; a typed code is checked
 * against existing codes first so it can't silently overwrite one already
 * in use. Returns {ok, code, error?} rather than throwing on a bad input,
 * so the admin page can show the problem without a failure-handler path.
 */
function generateSharedCoupon(code, discountPercent, maxUses, adminEmail) {
  if (!isAdmin(adminEmail)) throw new Error('Not authorised.');

  maxUses = Number(maxUses);
  discountPercent = Number(discountPercent);
  if (!maxUses || maxUses < 1) return { ok: false, error: 'Max uses must be at least 1.' };
  if (isNaN(discountPercent) || discountPercent < 0 || discountPercent > 100) {
    return { ok: false, error: 'Discount % must be between 0 and 100.' };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getTab_(TABS.COUPONS);
    var rows = sheet.getDataRange().getValues();
    var finalCode = String(code || '').trim().toUpperCase();

    if (finalCode) {
      for (var i = 1; i < rows.length; i++) {
        if (String(rows[i][0]).toUpperCase() === finalCode) {
          return { ok: false, error: 'That code already exists — pick another, or leave it blank to auto-generate one.' };
        }
      }
    } else {
      do {
        finalCode = 'SHARED-' + Utilities.getUuid().slice(0, 6).toUpperCase();
      } while (rows.some(function (r) { return String(r[0]).toUpperCase() === finalCode; }));
    }

    sheet.appendRow([finalCode, 'shared', discountPercent, maxUses, 0, 'active', maxUses]);
    logEvent(adminEmail, 'coupon_shared_created', finalCode + ' (max ' + maxUses + ', ' + discountPercent + '%)');
    return { ok: true, code: finalCode, discountPercent: discountPercent, maxUses: maxUses };
  } finally {
    lock.releaseLock();
  }
}

/** Called by the CFP app's decision handler to mint a single speaker comp code. */
function createSpeakerCoupon_(email) {
  var sheet = getTab_(TABS.COUPONS);
  var code = 'SPEAKER-' + Utilities.getUuid().slice(0, 6).toUpperCase();
  sheet.appendRow([code, 'batch', 100, 1, 0, 'active', 1]);
  logEvent('cfp-app', 'speaker_coupon_created', code + ' for ' + email);
  return code;
}
