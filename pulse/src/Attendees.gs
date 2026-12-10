/**
 * Attendees.gs — the one seam between Pulse and wherever the attendee
 * list lives. Only used to email the feedback link; never linked to
 * responses.
 *
 *   AttendeeSource = local     → this Sheet's Attendees tab (Email, Name, …)
 *   AttendeeSource = external  → another Sheet, read-only, e.g. Tickets'
 *                                Registrations, using the column names in Config
 *
 * Nothing outside this file knows which source is active. Pulse never
 * writes to an external Sheet.
 */

var LOCAL_EMAIL_COL_ = 'Email';
var LOCAL_NAME_COL_ = 'Name';
var EMAIL_RE_ = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Reads the active source. Returns { label, headers, rows, emailCol, nameCol }. */
function readAttendeeSource_(ss, config) {
  var mode = (config.AttendeeSource || 'local').toString().trim().toLowerCase();
  if (mode === 'external') {
    var id = (config.ExternalSheetId || '').toString().trim();
    var tab = (config.ExternalTab || '').toString().trim();
    if (!id) throw new Error('AttendeeSource is "external" but ExternalSheetId is empty in Config.');
    var ext;
    try { ext = SpreadsheetApp.openById(id); }
    catch (err) { throw new Error('Could not open the external Sheet. Check ExternalSheetId and that the script owner can open it.'); }
    var sheet = ext.getSheetByName(tab);
    if (!sheet) throw new Error('The external Sheet has no tab named "' + tab + '". Check ExternalTab in Config.');
    var t = readTable_(sheet);
    return {
      label: 'External sheet "' + ext.getName() + '", tab "' + tab + '"',
      headers: t.headers, rows: t.rows,
      emailCol: (config.EmailColumn || 'Email').toString().trim(),
      nameCol: (config.NameColumn || '').toString().trim()
    };
  }
  if (mode !== 'local') throw new Error('AttendeeSource in Config must be "local" or "external".');
  var local = getSheetOrThrow_(ss, SHEET_ATTENDEES);
  var lt = readTable_(local);
  return { label: 'Attendees tab in this Sheet', headers: lt.headers, rows: lt.rows, emailCol: LOCAL_EMAIL_COL_, nameCol: LOCAL_NAME_COL_ };
}

function readTable_(sheet) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 1 || lastCol < 1) return { headers: [], rows: [] };
  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  return { headers: values[0].map(String), rows: values.slice(1) };
}

/** The attendee list after filtering, for sending. */
function getAttendees_(ss, config) {
  var src = readAttendeeSource_(ss, config);
  var r = filterAttendees_(src.headers, src.rows, {
    emailCol: src.emailCol, nameCol: src.nameCol,
    filterCol: config.FilterColumn, filterValue: config.FilterValue
  });
  if (r.error) throw new Error(r.error + ' (' + src.label + ')');
  r.label = src.label;
  return r;
}

function cellText_(v) {
  if (v === true) return 'true';
  if (v === false) return 'false';
  return (v === null || v === undefined) ? '' : v.toString().trim();
}

/**
 * Pure: table → { attendees: [{email, name}], counts: {rows, invalid, filteredOut, duplicates} }
 * or { error } when a named column is missing.
 */
function filterAttendees_(headers, rows, opts) {
  var map = headerMapFromRow_(headers);
  var emailCol = (opts.emailCol || '').toString().trim();
  var nameCol = (opts.nameCol || '').toString().trim();
  var filterCol = (opts.filterCol || '').toString().trim();
  var filterValue = cellText_(opts.filterValue).toLowerCase();

  if (!(emailCol in map)) return { error: 'No column named "' + emailCol + '" found.' };
  if (filterCol && !(filterCol in map)) return { error: 'FilterColumn "' + filterCol + '" not found.' };

  var counts = { rows: 0, invalid: 0, filteredOut: 0, duplicates: 0 };
  var seen = {};
  var attendees = [];
  rows.forEach(function (row) {
    var email = cellText_(row[map[emailCol]]).toLowerCase();
    var blank = row.every(function (c) { return cellText_(c) === ''; });
    if (blank) return;
    counts.rows++;
    if (!EMAIL_RE_.test(email)) { counts.invalid++; return; }
    if (filterCol && cellText_(row[map[filterCol]]).toLowerCase() !== filterValue) { counts.filteredOut++; return; }
    if (seen[email]) { counts.duplicates++; return; }
    seen[email] = true;
    attendees.push({ email: email, name: (nameCol && nameCol in map) ? cellText_(row[map[nameCol]]) : '' });
  });
  return { attendees: attendees, counts: counts };
}

/**
 * Pure: plans a one-time copy from another table into the local Attendees
 * tab. Copies only Email, Name and (if set) the filter column — never
 * every column, so other personal data in the source isn't duplicated.
 * Emails already in the local tab are skipped.
 */
function planImport_(localHeaders, localRows, srcHeaders, srcRows, opts) {
  var srcMap = headerMapFromRow_(srcHeaders);
  var emailCol = (opts.emailCol || '').toString().trim();
  var nameCol = (opts.nameCol || '').toString().trim();
  var filterCol = (opts.filterCol || '').toString().trim();
  if (!(emailCol in srcMap)) return { error: 'The source has no column named "' + emailCol + '".' };
  if (nameCol && !(nameCol in srcMap)) return { error: 'The source has no column named "' + nameCol + '".' };
  var copyFilter = !!filterCol && (filterCol in srcMap) && filterCol !== LOCAL_EMAIL_COL_ && filterCol !== LOCAL_NAME_COL_;

  var headers = localHeaders.slice();
  while (headers.length && headers[headers.length - 1] === '') headers.pop(); // trailing blanks only, so columns stay aligned
  if (headers.length === 0) headers = [LOCAL_EMAIL_COL_, LOCAL_NAME_COL_];
  [LOCAL_EMAIL_COL_, LOCAL_NAME_COL_].concat(copyFilter ? [filterCol] : []).forEach(function (h) {
    if (headers.indexOf(h) === -1) headers.push(h);
  });
  var localMap = headerMapFromRow_(localHeaders);
  var existing = {};
  if (LOCAL_EMAIL_COL_ in localMap) {
    localRows.forEach(function (r) { existing[cellText_(r[localMap[LOCAL_EMAIL_COL_]]).toLowerCase()] = true; });
  }

  var newRows = [];
  var counts = { added: 0, alreadyThere: 0, invalid: 0 };
  srcRows.forEach(function (r) {
    var email = cellText_(r[srcMap[emailCol]]).toLowerCase();
    if (email === '') return;
    if (!EMAIL_RE_.test(email)) { counts.invalid++; return; }
    if (existing[email]) { counts.alreadyThere++; return; }
    existing[email] = true;
    var row = headers.map(function () { return ''; });
    row[headers.indexOf(LOCAL_EMAIL_COL_)] = email;
    if (nameCol) row[headers.indexOf(LOCAL_NAME_COL_)] = cellText_(r[srcMap[nameCol]]);
    if (copyFilter) row[headers.indexOf(filterCol)] = r[srcMap[filterCol]];
    newRows.push(row);
    counts.added++;
  });
  return { headers: headers, newRows: newRows, counts: counts };
}

/** Copies attendees from another Sheet into the local Attendees tab. */
function importAttendees_(ss, config, sourceId, tab, emailCol, nameCol) {
  var src;
  try { src = SpreadsheetApp.openById(String(sourceId).trim()); }
  catch (err) { throw new Error('Could not open that Sheet. Check the ID and that your account can open it.'); }
  var srcSheet = src.getSheetByName(String(tab).trim());
  if (!srcSheet) throw new Error('That Sheet has no tab named "' + tab + '".');
  var s = readTable_(srcSheet);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var local = ensureSheet_(ss, SHEET_ATTENDEES, [LOCAL_EMAIL_COL_, LOCAL_NAME_COL_]);
    var l = readTable_(local);
    var plan = planImport_(l.headers, l.rows, s.headers, s.rows, { emailCol: emailCol, nameCol: nameCol, filterCol: config.FilterColumn });
    if (plan.error) throw new Error(plan.error);
    local.getRange(1, 1, 1, plan.headers.length).setValues([plan.headers]).setFontWeight('bold');
    if (plan.newRows.length) {
      var start = Math.max(local.getLastRow(), 1) + 1;
      local.getRange(start, 1, plan.newRows.length, plan.headers.length).setValues(plan.newRows.map(function (r) { return r.map(safeCell_); }));
    }
    plan.counts.sourceLabel = '"' + src.getName() + '", tab "' + tab + '"';
    return plan.counts;
  } finally {
    lock.releaseLock();
  }
}

if (typeof module !== 'undefined') {
  module.exports = { filterAttendees_: filterAttendees_, planImport_: planImport_, EMAIL_RE_: EMAIL_RE_ };
}
