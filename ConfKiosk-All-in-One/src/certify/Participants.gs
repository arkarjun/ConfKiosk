/**
 * Participants.gs - reads and writes the Participants tab.
 *
 * Every function takes the one combined Spreadsheet (`ss`) directly -
 * there is no EventContext here (the old bound/standalone split's
 * concept, retired along with those shells - see
 * ../../docs/ARCHITECTURE.md "One Sheet, no EventContext").
 *
 * Columns: Name, Email and Code are required. Any other column is free
 * for the event's own data (Designation, Team, Hours and so on). One
 * checkbox column per certificate type, headed "certify.<id>", says who
 * gets which certificate: TRUE issues it, FALSE or empty does not.
 */

// Only these are required, whatever extra columns an event adds.
var REQUIRED_PARTICIPANT_HEADERS = ['Name', 'Email', 'Code'];

function requireParticipantHeaders_(sheet) {
  var map = getHeaderMap_(sheet);
  REQUIRED_PARTICIPANT_HEADERS.forEach(function (h) {
    if (map[h] === undefined) throw new Error('Missing required column in Participants tab: ' + h);
  });
  return map;
}

/** Add the "certify.<id>" checkbox column if the Participants tab does
 *  not have it yet. Existing rows start unticked. */
function ensureCertColumn_(ss, certId) {
  var sheet = getSheetOrThrow_(ss, SHEET_PARTICIPANTS);
  var map = getHeaderMap_(sheet);
  var existing = findCol_(map, certColumn_(certId));
  if (existing !== undefined) return existing + 1;
  var col = Math.max(sheet.getLastColumn(), 1) + 1;
  if (col > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), col - sheet.getMaxColumns());
  sheet.getRange(1, col).setValue(certColumn_(certId)).setFontWeight('bold');
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) sheet.getRange(2, col, lastRow - 1, 1).insertCheckboxes();
  return col;
}

/** Rows for the Admin panel, for one certificate type. Each row carries
 *  its sheet values plus:
 *    _issue            true if this certificate is due to the person
 *    _emailStatus      "Sent" or "Pending"
 *    _sentDate         text, or ""
 *    _downloaded       true/false
 *  Dates are turned into text because a Date cannot be returned through
 *  google.script.run. */
function listParticipants_(ss, certId) {
  var sheet = getSheetOrThrow_(ss, SHEET_PARTICIPANTS);
  var map = getHeaderMap_(sheet);
  var flagCol = findCol_(map, certColumn_(certId));
  var issued = readIssued_(ss);
  var values = sheet.getDataRange().getValues();
  if (values.length < 1) return [];
  var headers = values[0];
  var emailCol = map['Email'];
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var row = { rowIndex: i + 1 };
    headers.forEach(function (h, colIdx) {
      if (!h) return;
      var v = values[i][colIdx];
      row[h] = (typeof v === 'boolean' || typeof v === 'number') ? v : cellToText_(v);
    });
    if (!row.Name && !row.Email) continue; // skip fully blank rows
    var rec = issued[issuedKey_(certId, emailCol === undefined ? '' : values[i][emailCol])] || {};
    row._issue = flagCol !== undefined && isTruthyFlag_(values[i][flagCol]);
    row._emailStatus = rec.emailStatus || 'Pending';
    row._sentDate = rec.sentDate || '';
    row._downloaded = !!rec.downloaded;
    rows.push(row);
  }
  return rows;
}

/** Set one certificate type's checkbox for many rows in a single write
 *  (used by Select all / Clear all and by single ticks). rowIndexes are
 *  1-based sheet rows. */
function setCertFlags_(ss, certId, rowIndexes, value) {
  var sheet = getSheetOrThrow_(ss, SHEET_PARTICIPANTS);
  ensureCertColumn_(ss, certId);
  var map = getHeaderMap_(sheet);
  var col = findCol_(map, certColumn_(certId)) + 1;
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  var range = sheet.getRange(2, col, lastRow - 1, 1);
  var cells = range.getValues();
  var changed = 0;
  (rowIndexes || []).forEach(function (r) {
    var i = r - 2;
    if (i >= 0 && i < cells.length) { cells[i][0] = !!value; changed++; }
  });
  range.setValues(cells);
  return changed;
}

/** Give every participant who lacks one a unique access code. One code
 *  per person covers every certificate they are due. */
function generateCodesForAll_(ss) {
  var sheet = getSheetOrThrow_(ss, SHEET_PARTICIPANTS);
  var map = requireParticipantHeaders_(sheet);
  var data = getAllDataRows_(sheet);

  var used = {};
  data.forEach(function (r) {
    var c = r[map['Code']];
    if (c) used[c.toString().toUpperCase()] = true;
  });

  var generated = 0;
  for (var i = 0; i < data.length; i++) {
    var name = data[i][map['Name']];
    var email = data[i][map['Email']];
    if (!name && !email) continue; // skip blank rows
    if (!data[i][map['Code']]) {
      var code = generateUniqueCode_(used);
      used[code] = true;
      sheet.getRange(i + 2, map['Code'] + 1).setValue(code);
      generated++;
    }
  }
  return { generated: generated };
}

function findParticipantByEmailCode_(ss, email, code) {
  var sheet = getSheetOrThrow_(ss, SHEET_PARTICIPANTS);
  var map = getHeaderMap_(sheet);
  var data = getAllDataRows_(sheet);
  email = (email || '').trim().toLowerCase();
  code = (code || '').trim().toUpperCase();
  for (var i = 0; i < data.length; i++) {
    var rowEmail = (data[i][map['Email']] || '').toString().trim().toLowerCase();
    var rowCode = (data[i][map['Code']] || '').toString().trim().toUpperCase();
    if (rowEmail && rowEmail === email && rowCode && rowCode === code) {
      return { rowNum: i + 2, row: data[i], map: map, sheet: sheet };
    }
  }
  return null;
}
