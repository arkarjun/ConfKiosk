/**
 * CheckinStaff.gs - admin CRUD for the CheckinStaff sheet (Email, Pin,
 * Active, CreatedAt), and the validator every check-in action gates
 * on (see CheckIn.gs). Replaces the single, shared Script Properties
 * PIN this project used before 2026-12-15 (kernel/Auth.gs's old
 * requireCheckinPin_/setCheckinPin_) with one PIN per desk volunteer,
 * so the Log/CheckedInBy columns can finally record who actually
 * checked someone in, not just "checkin-pin" or a typed, unverified
 * name - the exact trade-off CheckIn.gs's own file comment used to
 * flag as a known limitation.
 *
 * Add and deactivate only, no hard delete - same convention as
 * TicketTypes.gs, since an already-recorded check-in's CheckedInBy
 * column may still reference a deactivated staff member's email; that
 * historical record should never be orphaned by a row disappearing.
 *
 * PINs are plain 4-character codes from the same no-ambiguous-
 * characters alphabet CheckIn.gs already uses for check-in codes, and
 * are stored and shown in plain text to the admin who manages this
 * list - the same trust model this whole project already uses for
 * every other Config/Sheet value (nothing here is hashed or
 * encrypted), so this is a step up in attribution, not a change in
 * the overall security model.
 */

var CHECKIN_STAFF_PIN_LENGTH_ = 4;

/** Pure: a random 4-character code from the same no-ambiguous-
 *  characters alphabet as check-in codes (see CheckIn.gs). Two staff
 *  members ending up with the same PIN is harmless - lookup is always
 *  by email first, PIN second, never PIN alone. */
function ticketsGenerateStaffPin_() {
  var code = '';
  for (var i = 0; i < CHECKIN_STAFF_PIN_LENGTH_; i++) {
    code += TICKETS_CODE_ALPHABET_.charAt(Math.floor(Math.random() * TICKETS_CODE_ALPHABET_.length));
  }
  return code;
}

/** Pure-ish: a very loose "looks like an email" check - good enough to
 *  catch a typo, not meant to be a full RFC validator. */
function isPlausibleEmail_(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

/**
 * Internal: validates an email+PIN pair against the CheckinStaff tab -
 * case-insensitive on email, exact match on PIN, and the entry must be
 * Active. Throws the same message on a wrong PIN, an unknown email, or
 * a deactivated one, so a revoked account can never be distinguished
 * from a typo by trying PINs against it. Returns the email exactly as
 * stored in the Sheet (not necessarily the case the caller typed),
 * which becomes the actor recorded in CheckedInBy/the Log tab.
 */
function ticketsRequireCheckinStaff_(ss, email, pin) {
  var normalizedEmail = String(email || '').trim().toLowerCase();
  var suppliedPin = String(pin || '').trim();
  if (!normalizedEmail || !suppliedPin) {
    throw new Error('Enter your email and check-in PIN.');
  }
  var sheet = getSheetOrThrow_(ss, SHEET_CHECKIN_STAFF);
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toLowerCase() === normalizedEmail) {
      var active = rows[i][2] === true || String(rows[i][2]).toUpperCase() === 'TRUE';
      if (active && String(rows[i][1]).trim() === suppliedPin) {
        return String(rows[i][0]).trim();
      }
      break;
    }
  }
  throw new Error('Email and PIN did not match an active check-in account. Ask an organiser to check or re-add you.');
}

/**
 * Check-in desk action: the check-in page's own login screen calls
 * this to test an email+PIN pair and show a friendly message, rather
 * than letting ticketsRequireCheckinStaff_'s thrown error surface as a
 * generic "something went wrong". Every later check-in action
 * (ticketsCheckInByCode/ticketsCheckInSearch/ticketsCheckInById) still
 * re-validates the same pair itself - this call is purely for the
 * login screen's own feedback, not a session the server remembers.
 */
function ticketsCheckinLogin(email, pin) {
  var ss = getKernelSs_();
  try {
    var confirmedEmail = ticketsRequireCheckinStaff_(ss, email, pin);
    return { ok: true, email: confirmedEmail };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/** Admin action: every check-in staff entry, active or not (so a
 *  deactivated one can still be seen and reactivated). */
function ticketsAdminListCheckinStaff() {
  var ss = getKernelSs_();
  requireAdmin_(ss);
  var rows = getSheetOrThrow_(ss, SHEET_CHECKIN_STAFF).getDataRange().getValues();
  var staff = [];
  for (var i = 1; i < rows.length; i++) {
    if (!rows[i][0]) continue;
    staff.push({
      email: rows[i][0],
      pin: rows[i][1],
      active: rows[i][2] === true || String(rows[i][2]).toUpperCase() === 'TRUE',
      createdAt: String(rows[i][3] || '')
    });
  }
  return staff;
}

/**
 * Admin action: adds a new check-in staff member with a freshly
 * generated PIN, which is returned so the admin page can show it once
 * for the admin to relay to that person. Re-adding an email that is
 * already active is rejected (deactivate and re-add instead, or use
 * ticketsAdminRegenerateCheckinStaffPin to just issue a new PIN); an
 * email that was previously deactivated is reactivated here with a
 * fresh PIN rather than its old one, since a deactivated PIN should
 * stay revoked.
 */
function ticketsAdminAddCheckinStaff(email) {
  var ss = getKernelSs_();
  var adminEmail = requireAdmin_(ss);
  var normalizedEmail = String(email || '').trim().toLowerCase();
  if (!isPlausibleEmail_(normalizedEmail)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  var sheet = getSheetOrThrow_(ss, SHEET_CHECKIN_STAFF);
  var rows = sheet.getDataRange().getValues();
  var pin = ticketsGenerateStaffPin_();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toLowerCase() === normalizedEmail) {
      var active = rows[i][2] === true || String(rows[i][2]).toUpperCase() === 'TRUE';
      if (active) return { ok: false, error: 'That email is already an active check-in staff member.' };
      sheet.getRange(i + 1, 2).setValue(pin);
      sheet.getRange(i + 1, 3).setValue(true);
      log_(ss, 'tickets', adminEmail, 'checkin_staff_reactivated', normalizedEmail);
      return { ok: true, email: normalizedEmail, pin: pin };
    }
  }
  appendRowSafely_(sheet, [normalizedEmail, pin, true, new Date()]);
  log_(ss, 'tickets', adminEmail, 'checkin_staff_added', normalizedEmail);
  return { ok: true, email: normalizedEmail, pin: pin };
}

/** Admin action: deactivates a check-in staff member. Never deletes
 *  the row, so their past check-ins keep a meaningful CheckedInBy
 *  value and re-adding the same email later is a reactivation, not a
 *  fresh row. */
function ticketsAdminRemoveCheckinStaff(email) {
  var ss = getKernelSs_();
  var adminEmail = requireAdmin_(ss);
  var normalizedEmail = String(email || '').trim().toLowerCase();
  var sheet = getSheetOrThrow_(ss, SHEET_CHECKIN_STAFF);
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toLowerCase() === normalizedEmail) {
      sheet.getRange(i + 1, 3).setValue(false);
      log_(ss, 'tickets', adminEmail, 'checkin_staff_removed', normalizedEmail);
      return { ok: true };
    }
  }
  return { ok: false, error: 'Check-in staff member not found.' };
}

/** Admin action: issues a fresh PIN for an existing, active staff
 *  member (for example, if their old PIN leaked) without touching
 *  their email or Active status. */
function ticketsAdminRegenerateCheckinStaffPin(email) {
  var ss = getKernelSs_();
  var adminEmail = requireAdmin_(ss);
  var normalizedEmail = String(email || '').trim().toLowerCase();
  var sheet = getSheetOrThrow_(ss, SHEET_CHECKIN_STAFF);
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toLowerCase() === normalizedEmail) {
      var pin = ticketsGenerateStaffPin_();
      sheet.getRange(i + 1, 2).setValue(pin);
      log_(ss, 'tickets', adminEmail, 'checkin_staff_pin_regenerated', normalizedEmail);
      return { ok: true, pin: pin };
    }
  }
  return { ok: false, error: 'Check-in staff member not found.' };
}
