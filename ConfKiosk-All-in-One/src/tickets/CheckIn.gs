/**
 * CheckIn.gs - manual check-in by short code. Every confirmed
 * registration gets a 6-character CheckInCode (see Email.gs) in
 * addition to its QR code, so staff at a gate without camera-based
 * scanning can just type it in. Camera-based scanning is a separate
 * follow-up - this file only covers the typed-code path.
 *
 * Before this port, check-in was gated the same way as every other
 * admin action: Session.getActiveUser() checked against the Admins
 * tab, via requireAdmin_(). This port switches check-in specifically
 * to the kernel's check-in PIN (requireCheckinPin_, see
 * ../kernel/Auth.gs) - the project-wide admin/check-in identity
 * decision (see ../../docs/ARCHITECTURE.md "Admin identity" and the
 * project decision doc), so gate volunteers do not need a Google
 * account at all, at the cost of per-volunteer audit granularity: the
 * actor recorded below is the fixed string "checkin-pin", not an
 * email. Every other admin action in this module (releasing a
 * registration, generating coupons) is unaffected and still uses
 * requireAdmin_().
 */

var TICKETS_CODE_ALPHABET_ = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L - easy to read off a phone screen or badge
var TICKETS_CODE_LENGTH_ = 6;

function ticketsGenerateCheckInCode_(ss) {
  var sheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
  var existing = {};
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][11]) existing[String(rows[i][11]).toUpperCase()] = true;
  }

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
 * Check-in desk action: looks up a registration by its short check-in
 * code and marks it checked in. Requires the check-in PIN, not a
 * Google sign-in (see file comment above). Rejects codes for
 * registrations that aren't Confirmed, and reports (without erroring)
 * codes already checked in, so staff at a gate get a clear message
 * either way.
 */
function ticketsCheckInByCode(code, pin) {
  requireCheckinPin_(pin);
  var ss = getKernelSs_();
  var actor = 'checkin-pin';
  var normalized = String(code || '').trim().toUpperCase();
  if (!normalized) return { ok: false, error: 'Enter a check-in code.' };

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][11]).toUpperCase() === normalized) {
        var status = rows[i][5];
        var answers = JSON.parse(rows[i][6] || '{}');
        var name = answers.name || '(no name on file)';

        if (status !== 'Confirmed') {
          return { ok: false, error: name + ' - registration is "' + status + '", not Confirmed. Not checking in.' };
        }
        if (rows[i][8] === true || String(rows[i][8]).toUpperCase() === 'TRUE') {
          return { ok: false, error: name + ' was already checked in at ' + String(rows[i][9]) + '.', alreadyCheckedIn: true, name: name };
        }

        sheet.getRange(i + 1, 9).setValue(true);
        sheet.getRange(i + 1, 10).setValue(new Date());
        sheet.getRange(i + 1, 11).setValue(actor);
        log_(ss, 'tickets', actor, 'checked_in', normalized + ' (' + name + ')');
        return { ok: true, name: name, ticketTypeId: rows[i][2] };
      }
    }
    return { ok: false, error: 'No registration found for code ' + normalized + '.' };
  } finally {
    lock.releaseLock();
  }
}
