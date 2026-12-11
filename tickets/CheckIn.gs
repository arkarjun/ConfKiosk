/**
 * Manual check-in by short code. Every confirmed registration gets a
 * 6-character CheckInCode (see Email.gs) in addition to its QR code,
 * so staff at a gate without camera-based scanning can just type it in.
 * Camera-based scanning is a separate follow-up — this file only covers
 * the typed-code path.
 */

var CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L — easy to read off a phone screen or badge
var CODE_LENGTH = 6;

function generateCheckInCode_() {
  var sheet = getTab_(TABS.REGISTRATIONS);
  var existing = {};
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][11]) existing[String(rows[i][11]).toUpperCase()] = true;
  }

  var code;
  do {
    code = '';
    for (var j = 0; j < CODE_LENGTH; j++) {
      code += CODE_ALPHABET.charAt(Math.floor(Math.random() * CODE_ALPHABET.length));
    }
  } while (existing[code]);

  return code;
}

/**
 * Admin action: looks up a registration by its short check-in code and
 * marks it checked in. Rejects codes for registrations that aren't
 * Confirmed, and reports (without erroring) codes already checked in,
 * so staff at a gate get a clear message either way.
 */
function checkInByCode(code, adminEmail) {
  if (!isAdmin(adminEmail)) throw new Error('Not authorised.');
  var normalized = String(code || '').trim().toUpperCase();
  if (!normalized) return { ok: false, error: 'Enter a check-in code.' };

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getTab_(TABS.REGISTRATIONS);
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][11]).toUpperCase() === normalized) {
        var status = rows[i][5];
        var answers = JSON.parse(rows[i][6] || '{}');
        var name = answers.name || '(no name on file)';

        if (status !== 'Confirmed') {
          return { ok: false, error: name + ' — registration is "' + status + '", not Confirmed. Not checking in.' };
        }
        if (rows[i][8] === true || String(rows[i][8]).toUpperCase() === 'TRUE') {
          return { ok: false, error: name + ' was already checked in at ' + String(rows[i][9]) + '.', alreadyCheckedIn: true, name: name };
        }

        sheet.getRange(i + 1, 9).setValue(true);
        sheet.getRange(i + 1, 10).setValue(new Date());
        sheet.getRange(i + 1, 11).setValue(adminEmail);
        logEvent(adminEmail, 'checked_in', normalized + ' (' + name + ')');
        return { ok: true, name: name, ticketTypeId: rows[i][2] };
      }
    }
    return { ok: false, error: 'No registration found for code ' + normalized + '.' };
  } finally {
    lock.releaseLock();
  }
}
