/**
 * Coupons.gs - both modes stored the same way:
 *  - "shared": one code, MaxUses = N, first-come-first-served.
 *  - "batch":  N distinct codes, each with MaxUses = 1, generated together.
 * Validation doesn't branch on mode - it just checks UsedCount < MaxUses
 * under a lock, which is what makes both modes work through one path.
 * Column 7 ("Remaining") is maintained here as a plain value alongside
 * UsedCount, so an organiser can see it at a glance in the sheet without
 * opening the admin page.
 *
 * Every function here is prefixed "tickets" (see ../../docs/tickets.md):
 * the originals (previewCoupon, releaseCoupon, generateBatchCoupons,
 * generateSharedCoupon) had no trailing underscore and so were already
 * public - callable by anyone through google.script.run, whatever page
 * they were on - a gap this port closes at the same time as adding the
 * module prefix.
 */

/** Read-only check - does NOT hold/consume a use. For live price preview only. */
function ticketsPreviewCoupon(code) {
  var ss = getKernelSs_();
  if (!code) return { ok: true, discountPercent: 0 };
  var sheet = getSheetOrThrow_(ss, SHEET_COUPONS);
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
 * Holds one use of a coupon if it still has room - counts against the cap
 * immediately, before payment. Call ticketsReleaseCoupon to give the slot
 * back if the registration never completes. Only ever called from
 * ticketsSubmitRegistration.
 */
function ticketsHoldCoupon_(ss, code) {
  if (!code) return { ok: true, discountPercent: 0 };
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getSheetOrThrow_(ss, SHEET_COUPONS);
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).toUpperCase() === String(code).toUpperCase()) {
        var status = rows[i][5];
        var maxUses = Number(rows[i][3]);
        var used = Number(rows[i][4]);
        if (status === 'disabled') return { ok: false, error: 'This code is not currently active.' };
        if (used >= maxUses) return { ok: false, error: 'This code is no longer available - contact the organiser or try again shortly.' };
        var newUsed = used + 1;
        sheet.getRange(i + 1, 5).setValue(newUsed);
        sheet.getRange(i + 1, 7).setValue(maxUses - newUsed);
        if (newUsed >= maxUses) sheet.getRange(i + 1, 6).setValue('exhausted');
        log_(ss, 'tickets', 'system', 'coupon_hold', code + ' (' + newUsed + '/' + maxUses + ')');
        return { ok: true, discountPercent: Number(rows[i][2]) };
      }
    }
    return { ok: false, error: 'That code was not recognised.' };
  } finally {
    lock.releaseLock();
  }
}

/** Admin action: releases one held-but-unpaid use, giving the slot back. */
function ticketsReleaseCoupon(code) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  if (!code) return { ok: true };
  return ticketsReleaseCoupon_(ss, code, email);
}

/**
 * Internal core of ticketsReleaseCoupon, usable without an admin session.
 * Called directly from ticketsSubmitRegistration when a registrant uses
 * the Payment screen's Back button to edit an already-submitted Pending
 * Payment registration, releasing its old coupon hold before a new one
 * is taken so editing never double-counts a coupon against itself
 * (2026-12-17). actorEmail is optional - omit it for a system-triggered
 * release, same as every other system-originated log_ call in this
 * project.
 */
function ticketsReleaseCoupon_(ss, code, actorEmail) {
  if (!code) return { ok: true };
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getSheetOrThrow_(ss, SHEET_COUPONS);
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).toUpperCase() === String(code).toUpperCase()) {
        var maxUses = Number(rows[i][3]);
        var newUsed = Math.max(0, Number(rows[i][4]) - 1);
        sheet.getRange(i + 1, 5).setValue(newUsed);
        sheet.getRange(i + 1, 6).setValue('active');
        sheet.getRange(i + 1, 7).setValue(maxUses - newUsed);
        log_(ss, 'tickets', actorEmail || 'system', 'coupon_release', code);
        return { ok: true };
      }
    }
    return { ok: false, error: 'Code not found.' };
  } finally {
    lock.releaseLock();
  }
}

/** Admin action: creates a batch of N distinct single-use codes. */
function ticketsGenerateBatchCoupons(prefix, count, discountPercent) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_COUPONS);
  var codes = [];
  for (var i = 0; i < count; i++) {
    var code = (prefix || 'CODE') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    appendRowSafely_(sheet, [code, 'batch', discountPercent, 1, 0, 'active', 1]);
    codes.push(code);
  }
  log_(ss, 'tickets', email, 'coupon_batch_created', codes.join(', '));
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
function ticketsGenerateSharedCoupon(code, discountPercent, maxUses) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);

  maxUses = Number(maxUses);
  discountPercent = Number(discountPercent);
  if (!maxUses || maxUses < 1) return { ok: false, error: 'Max uses must be at least 1.' };
  if (isNaN(discountPercent) || discountPercent < 0 || discountPercent > 100) {
    return { ok: false, error: 'Discount % must be between 0 and 100.' };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getSheetOrThrow_(ss, SHEET_COUPONS);
    var rows = sheet.getDataRange().getValues();
    var finalCode = String(code || '').trim().toUpperCase();

    if (finalCode) {
      for (var i = 1; i < rows.length; i++) {
        if (String(rows[i][0]).toUpperCase() === finalCode) {
          return { ok: false, error: 'That code already exists - pick another, or leave it blank to auto-generate one.' };
        }
      }
    } else {
      do {
        finalCode = 'SHARED-' + Utilities.getUuid().slice(0, 6).toUpperCase();
      } while (rows.some(function (r) { return String(r[0]).toUpperCase() === finalCode; }));
    }

    appendRowSafely_(sheet, [finalCode, 'shared', discountPercent, maxUses, 0, 'active', maxUses]);
    log_(ss, 'tickets', email, 'coupon_shared_created', finalCode + ' (max ' + maxUses + ', ' + discountPercent + '%)');
    return { ok: true, code: finalCode, discountPercent: discountPercent, maxUses: maxUses };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Called by the CFP app's decision handler to mint a single speaker comp
 * code (see docs/OVERVIEW.md, Talks -> Tickets). Talks is not built in this
 * pass; when it is, it should call this exact name.
 */
function ticketsCreateSpeakerCoupon_(ss, email) {
  var sheet = getSheetOrThrow_(ss, SHEET_COUPONS);
  var code = 'SPEAKER-' + Utilities.getUuid().slice(0, 6).toUpperCase();
  appendRowSafely_(sheet, [code, 'batch', 100, 1, 0, 'active', 1]);
  log_(ss, 'tickets', 'cfp-app', 'speaker_coupon_created', code + ' for ' + email);
  return code;
}

/** Admin action: every coupon row, read-only - the "Existing coupons" list on the admin page, a plain mirror of the Coupons sheet tab. */
function ticketsAdminListCoupons() {
  var ss = getKernelSs_();
  requireAdmin_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_COUPONS);
  return allRowsByHeader_(sheet, 'Code').map(function (entry) {
    var row = entry.row;
    return {
      code: row.Code,
      mode: row.Mode,
      discountPercent: row.DiscountPercent,
      maxUses: row.MaxUses,
      usedCount: row.UsedCount,
      status: row.Status,
      remaining: row.Remaining
    };
  });
}
