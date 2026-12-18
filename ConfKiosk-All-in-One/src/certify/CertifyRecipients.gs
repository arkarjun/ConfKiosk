/**
 * CertifyRecipients.gs - reads and writes a new-style certificate
 * type's recipients directly on whichever sheet it was frozen to at
 * creation (see CertTypes.gs's CERT_SOURCE_KEYS_/certSourceToRaw_),
 * rather than the original fixed Participants tab (see
 * Participants.gs, which still serves every old-style certificate
 * type exactly as before - this file changes nothing about it).
 *
 * A new-style type owns one column on that sheet, headed "crtfy_<id>"
 * (see newStyleFlagColumn_ in CertTypes.gs), found and written by
 * header text only, never by position - so it can sit on another
 * module's own sheet (e.g. Tickets' Registrations) without needing to
 * know or care what else is on it. The cell carries the type's whole
 * lifecycle as plain text (see parseCertCellState_ in CertTypes.gs):
 *   False -> True -> <generated code> -> "Downloaded - <code>"
 * Manually overwriting that cell at any stage is a documented known
 * limitation, not guarded against here - the same trust model this
 * project already applies to Status, CheckedIn and check-in PINs (see
 * docs/certify.md "Certify recipient redesign").
 *
 * There is deliberately no separate Certify_Issued-style bookkeeping
 * tab for new-style types: send/download events are logged through
 * the kernel's shared log_() instead (see certifySendCertificateEmails_
 * in Email.gs and markDownloaded_ in Render.gs).
 */

function newStyleSheet_(ss, cert) {
  return getSheetOrThrow_(ss, cert.sourceSheet);
}

/** Creates the "crtfy_<id>" column on this type's chosen sheet if it
 *  is not there yet - a plain appended column, never a checkbox
 *  control (the cell holds text states, not a boolean - see this
 *  file's header comment). Existing rows start blank (read as False
 *  by parseCertCellState_). */
function ensureNewStyleFlagColumn_(ss, cert) {
  var sheet = newStyleSheet_(ss, cert);
  var colName = newStyleFlagColumn_(cert.id);
  ensureColumns_(sheet, [colName]);
  return colName;
}

/**
 * Rows for the Admin panel, for one new-style certificate type - the
 * same shape listParticipants_ (Participants.gs) returns for an
 * old-style one, so the Admin panel's recipients table can render
 * either kind the same way:
 *   _issue         true once this row is pending, sent or downloaded
 *                  (i.e. the cell is not False) - renders the same as
 *                  listParticipants_'s own "ticked" flag
 *   _emailStatus   "Sent" or "Pending"
 *   _downloaded    true/false
 * There is no _sentDate here - no separate Issued tab to read a
 * timestamp from for a new-style type (see this file's header
 * comment: that history now lives in the shared Log tab instead) -
 * the admin panel shows a blank for it.
 */
function listNewStyleParticipants_(ss, cert) {
  var sheet = newStyleSheet_(ss, cert);
  var map = getHeaderMap_(sheet);
  var flagCol = findCol_(map, newStyleFlagColumn_(cert.id));
  var nameCol = findCol_(map, cert.nameColumn);
  var emailCol = findCol_(map, cert.emailColumn);
  var values = sheet.getDataRange().getValues();
  if (values.length < 1) return [];
  var headers = values[0];
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var rawName = nameCol === undefined ? '' : values[i][nameCol];
    var rawEmail = emailCol === undefined ? '' : values[i][emailCol];
    if (!rawName && !rawEmail) continue; // skip fully blank rows
    var row = { rowIndex: i + 1 };
    headers.forEach(function (h, colIdx) {
      if (!h) return;
      var v = values[i][colIdx];
      row[h] = (typeof v === 'boolean' || typeof v === 'number') ? v : cellToText_(v);
    });
    var cellState = flagCol === undefined ? { state: 'false', code: null } : parseCertCellState_(values[i][flagCol]);
    row._issue = cellState.state !== 'false';
    row._emailStatus = (cellState.state === 'sent' || cellState.state === 'downloaded') ? 'Sent' : 'Pending';
    row._sentDate = '';
    row._downloaded = cellState.state === 'downloaded';
    rows.push(row);
  }
  return rows;
}

/** Sets many rows' flag cell to True/False in one write - the
 *  new-style equivalent of setCertFlags_ (Participants.gs). Writing
 *  False over an already-sent or already-downloaded cell is allowed,
 *  the same documented known limitation as any other hand-edit (see
 *  this file's header comment). */
function setNewStyleFlags_(ss, cert, rowIndexes, value) {
  var sheet = newStyleSheet_(ss, cert);
  var map = getHeaderMap_(sheet);
  var col = findCol_(map, newStyleFlagColumn_(cert.id));
  if (col === undefined) return; // ensureNewStyleFlagColumn_ not run yet - nothing to write to
  var text = value ? 'True' : 'False';
  rowIndexes.forEach(function (r) {
    sheet.getRange(r, col + 1).setValue(text);
  });
}

/**
 * Finds the row on this type's own sheet whose mapped Email column
 * matches `email` and whose "crtfy_<id>" cell's code matches `code` -
 * the new-style equivalent of findParticipantByEmailCode_
 * (Participants.gs), returning the same { rowNum, row, map, sheet }
 * shape so buildFieldValueLookup_ (Fields.gs) works unchanged on
 * either kind. A code is only ever matched once the cell has actually
 * reached the "sent" or "downloaded" state (parseCertCellState_) - a
 * cell still at True or False has no code yet to match against.
 */
function findNewStyleRecipientByEmailCode_(ss, cert, email, code) {
  var sheet = newStyleSheet_(ss, cert);
  var map = getHeaderMap_(sheet);
  var emailCol = findCol_(map, cert.emailColumn);
  var flagCol = findCol_(map, newStyleFlagColumn_(cert.id));
  if (emailCol === undefined || flagCol === undefined) return null;
  var data = getAllDataRows_(sheet);
  var wantEmail = (email || '').toString().trim().toLowerCase();
  var wantCode = (code || '').toString().trim().toUpperCase();
  for (var i = 0; i < data.length; i++) {
    var rowEmail = (data[i][emailCol] || '').toString().trim().toLowerCase();
    if (!rowEmail || rowEmail !== wantEmail) continue;
    var cellState = parseCertCellState_(data[i][flagCol]);
    if ((cellState.state === 'sent' || cellState.state === 'downloaded') &&
        cellState.code && cellState.code.toUpperCase() === wantCode) {
      return { rowNum: i + 2, row: data[i], map: map, sheet: sheet };
    }
  }
  return null;
}

/** Every code already issued by this certificate type, uppercase, as
 *  a { CODE: true } set for generateUniqueCode_'s collision check -
 *  scoped to this type's own column only (new-style codes are per
 *  type, not shared globally - see this file's header comment). Call
 *  once per batch run, then reserve each newly generated code in the
 *  same set (used[code] = true) before generating the next, so two
 *  rows in one run can never collide even before either is written. */
function newStyleUsedCodes_(ss, cert) {
  var sheet = newStyleSheet_(ss, cert);
  var map = getHeaderMap_(sheet);
  var col = findCol_(map, newStyleFlagColumn_(cert.id));
  var used = {};
  if (col === undefined) return used;
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    sheet.getRange(2, col + 1, lastRow - 1, 1).getValues().forEach(function (r) {
      var st = parseCertCellState_(r[0]);
      if (st.code) used[st.code.toUpperCase()] = true;
    });
  }
  return used;
}

/**
 * Writes an already-generated code into one row's "crtfy_<id>" cell -
 * the True -> <code> ("sent") transition. Called only after that
 * row's email has actually been sent (see
 * certifySendNewStyleCertificateEmails_, Email.gs): the code itself
 * should be generated with generateUniqueCode_(used) *before* sending
 * (reserving it in `used` so a later row in the same run cannot pick
 * the same one), with this write happening only on a successful send
 * - if sending fails, nothing is written here and the cell is left at
 * True, so the row is safe to retry on the next run.
 */
function writeNewStyleCode_(ss, cert, rowNum, code) {
  var sheet = newStyleSheet_(ss, cert);
  var map = getHeaderMap_(sheet);
  var col = findCol_(map, newStyleFlagColumn_(cert.id));
  if (col === undefined) return;
  sheet.getRange(rowNum, col + 1).setValue(code);
}

/** Rewrites a row's "crtfy_<id>" cell from its code to "Downloaded -
 *  <code>" on first confirmed download - a no-op (returns false) if
 *  already downloaded or not yet sent, mirroring recordDownload_'s
 *  first-download-only behaviour (Issued.gs, old-style only). */
function markNewStyleDownloaded_(ss, cert, rowNum) {
  var sheet = newStyleSheet_(ss, cert);
  var map = getHeaderMap_(sheet);
  var col = findCol_(map, newStyleFlagColumn_(cert.id));
  if (col === undefined) return false;
  var state = parseCertCellState_(sheet.getRange(rowNum, col + 1).getValue());
  if (state.state !== 'sent') return false;
  sheet.getRange(rowNum, col + 1).setValue(certCellForDownloaded_(state.code));
  return true;
}
