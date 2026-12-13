/**
 * CheckIn.gs - manual check-in by short code, by search (name/ID), or
 * by camera QR scan (see tickets/ui/CheckInPage.html and the vendored
 * tickets/ui/JsQr.html decoder - the QR image encodes this same short
 * code, see Email.gs, so a decoded scan just feeds the same code path
 * as typing it in).
 *
 * Before this port, check-in was gated the same way as every other
 * admin action: Session.getActiveUser() checked against the Admins
 * tab, via requireAdmin_(). This port switches check-in specifically
 * to the kernel's check-in PIN (requireCheckinPin_, see
 * ../kernel/Auth.gs) - the project-wide admin/check-in identity
 * decision (see ../../docs/ARCHITECTURE.md "Admin identity" and the
 * project decision doc), so gate volunteers do not need a Google
 * account at all, at the cost of per-volunteer audit granularity: the
 * actor recorded below is always "checkin-pin" or "<typed name>
 * (checkin-pin)" rather than a verified email. Every other admin
 * action in this module (releasing a registration, generating
 * coupons) is unaffected and still uses requireAdmin_().
 *
 * Multi-day check-in (one event, several dates, each checked in
 * separately): see TicketsConfig.gs's ticketsGetEventDates_. Every
 * entry point below accepts an optional eventDate; when the event has
 * no configured dates, eventDate is ignored and the original single
 * CheckedIn/CheckedInAt/CheckedInBy columns are used exactly as
 * before this feature existed.
 */

var TICKETS_CODE_ALPHABET_ = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L - easy to read off a phone screen or badge
var TICKETS_CODE_LENGTH_ = 6;

function ticketsGenerateCheckInCode_(ss) {
  var sheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
  var existing = {};
  allRowsByHeader_(sheet, 'RegistrationId').forEach(function (entry) {
    if (entry.row.CheckInCode) existing[String(entry.row.CheckInCode).toUpperCase()] = true;
  });

  var code;
  do {
    code = '';
    for (var j = 0; j < TICKETS_CODE_LENGTH_; j++) {
      code += TICKETS_CODE_ALPHABET_.charAt(Math.floor(Math.random() * TICKETS_CODE_ALPHABET_.length));
    }
  } while (existing[code]);

  return code;
}

/**
 * Builds the actor string recorded in CheckedInBy/the Log tab: the
 * fixed "checkin-pin" string, or - if the staff member typed an
 * optional name on the check-in page - "<name> (checkin-pin)", so a
 * rough attribution trail exists without needing a Google sign-in.
 */
function ticketsCheckInActor_(staffName) {
  var name = String(staffName || '').trim();
  return name ? (name + ' (checkin-pin)') : 'checkin-pin';
}

/**
 * Flips one Registrations row to checked-in, for one event day if the
 * event has configured dates (eventDate truthy), or the original
 * single CheckedIn column otherwise. Always also writes the original
 * CheckedIn/CheckedInAt/CheckedInBy columns regardless of eventDate,
 * so they keep meaning "checked in at least once, most recently
 * when/by whom" - the Dashboard's COUNTIF and the admin page's
 * "Checked in" column both read only this original column, and this
 * keeps them meaningful without a per-day rewrite there too (see
 * Setup.gs's buildTicketsDashboard_ comment).
 *
 * Returns { ok:false, error, alreadyCheckedIn:true } without writing
 * anything if the requested day (or the single day, if eventDate is
 * blank) is already checked in - a different day being already
 * checked in is not a conflict, by design: that is the entire point
 * of per-day columns.
 */
function ticketsApplyCheckIn_(sheet, rowNumber, row, actor, eventDate) {
  var now = new Date();
  var values = { CheckedIn: true, CheckedInAt: now, CheckedInBy: actor };
  if (eventDate) {
    var dayCol = 'CheckedIn: ' + eventDate;
    var dayAtCol = 'CheckedInAt: ' + eventDate;
    if (row[dayCol] === true || String(row[dayCol]).toUpperCase() === 'TRUE') {
      return { ok: false, error: 'Already checked in for ' + eventDate + ' at ' + String(row[dayAtCol]) + '.', alreadyCheckedIn: true };
    }
    values[dayCol] = true;
    values[dayAtCol] = now;
  } else if (row.CheckedIn === true || String(row.CheckedIn).toUpperCase() === 'TRUE') {
    return { ok: false, error: 'Already checked in at ' + String(row.CheckedInAt) + '.', alreadyCheckedIn: true };
  }
  setRowByHeader_(sheet, rowNumber, values);
  return { ok: true };
}

/**
 * Check-in desk action: looks up a registration by its short check-in
 * code (typed, or decoded from a camera QR scan - both feed this same
 * function) and marks it checked in. Requires the check-in PIN, not a
 * Google sign-in (see file comment above). Rejects codes for
 * registrations that aren't Confirmed, and reports (without erroring)
 * a day already checked in, so staff at a gate get a clear message
 * either way. eventDate is only meaningful (and only validated
 * against the configured list) when the event has one; otherwise it
 * is ignored.
 */
function ticketsCheckInByCode(code, pin, eventDate, staffName) {
  requireCheckinPin_(pin);
  var ss = getKernelSs_();
  var actor = ticketsCheckInActor_(staffName);
  var normalized = String(code || '').trim().toUpperCase();
  if (!normalized) return { ok: false, error: 'Enter a check-in code.' };

  var validDates = ticketsGetEventDates_(ss);
  if (validDates.length && eventDate && validDates.indexOf(eventDate) === -1) {
    return { ok: false, error: 'Not a configured event day.' };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
    var rows = allRowsByHeader_(sheet, 'RegistrationId');
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i].row;
      if (String(row.CheckInCode).toUpperCase() === normalized) {
        var status = row.Status;
        var name = row.name || '(no name on file)';

        if (status !== 'Confirmed') {
          return { ok: false, error: name + ' - registration is "' + status + '", not Confirmed. Not checking in.' };
        }
        var result = ticketsApplyCheckIn_(sheet, rows[i].rowNumber, row, actor, validDates.length ? eventDate : '');
        if (!result.ok) { result.name = name; return result; }
        log_(ss, 'tickets', actor, 'checked_in', normalized + ' (' + name + ')' + (eventDate ? ' [' + eventDate + ']' : ''));
        return { ok: true, name: name, ticketTypeId: row.TicketTypeId };
      }
    }
    return { ok: false, error: 'No registration found for code ' + normalized + '.' };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Check-in desk action: finds Confirmed registrations whose
 * RegistrationId, CheckInCode, name or email contains the typed text
 * (case-insensitive) - the "search by name/ID" alternative to typing
 * the exact 6-character code or scanning its QR, for a registrant who
 * cannot find their email or whose code is hard to read. Requires the
 * check-in PIN, same as every other check-in action. Returns a short
 * list (capped at 8) for staff to glance at and tap the right person,
 * not a full admin search - ticketsAdminListRegistrations (Admin.gs)
 * is the equivalent for the admin page itself.
 */
function ticketsCheckInSearch(query, pin) {
  requireCheckinPin_(pin);
  var ss = getKernelSs_();
  var needle = String(query || '').trim().toLowerCase();
  if (needle.length < 2) return [];
  var sheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
  var matches = [];
  allRowsByHeader_(sheet, 'RegistrationId').some(function (entry) {
    var row = entry.row;
    if (row.Status !== 'Confirmed') return false;
    var haystack = [row.RegistrationId, row.CheckInCode, row.name, row.email].join(' ').toLowerCase();
    if (haystack.indexOf(needle) === -1) return false;
    matches.push({
      registrationId: row.RegistrationId,
      name: row.name || '(no name on file)',
      email: row.email || '',
      ticketTypeId: row.TicketTypeId,
      checkInCode: row.CheckInCode
    });
    return matches.length >= 8;
  });
  return matches;
}

/**
 * Check-in desk action: confirms check-in for a registration chosen
 * from ticketsCheckInSearch's results (by RegistrationId), rather than
 * a typed/scanned code. Same validation, locking and per-day logic as
 * ticketsCheckInByCode, via the shared ticketsApplyCheckIn_ helper.
 */
function ticketsCheckInById(registrationId, pin, eventDate, staffName) {
  requireCheckinPin_(pin);
  var ss = getKernelSs_();
  var actor = ticketsCheckInActor_(staffName);
  var validDates = ticketsGetEventDates_(ss);
  if (validDates.length && eventDate && validDates.indexOf(eventDate) === -1) {
    return { ok: false, error: 'Not a configured event day.' };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
    var found = findRowByHeader_(sheet, 'RegistrationId', registrationId);
    if (!found) return { ok: false, error: 'Registration not found.' };
    var row = found.row;
    var name = row.name || '(no name on file)';
    if (row.Status !== 'Confirmed') {
      return { ok: false, error: name + ' - registration is "' + row.Status + '", not Confirmed. Not checking in.' };
    }
    var result = ticketsApplyCheckIn_(sheet, found.rowNumber, row, actor, validDates.length ? eventDate : '');
    if (!result.ok) { result.name = name; return result; }
    log_(ss, 'tickets', actor, 'checked_in', registrationId + ' (' + name + ')' + (eventDate ? ' [' + eventDate + ']' : ''));
    return { ok: true, name: name, ticketTypeId: row.TicketTypeId };
  } finally {
    lock.releaseLock();
  }
}
