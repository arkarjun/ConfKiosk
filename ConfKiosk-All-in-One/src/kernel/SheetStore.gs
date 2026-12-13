/**
 * SheetStore.gs - low-level Sheet helpers shared by the kernel and every
 * module. Nothing here knows which Spreadsheet it is talking to; every
 * function takes the Spreadsheet (`ss`) as a parameter. Resolving which
 * Spreadsheet that is is the kernel's one job - see Setup.gs's
 * getKernelSs_() - and there is exactly one Spreadsheet for the whole
 * combined project (unlike Certify's old bound/standalone split, which
 * this kernel replaces: see docs/ARCHITECTURE.md).
 *
 * This file deliberately holds only what Certify's and Pulse's own
 * SheetStore.gs already agreed on almost function-for-function - ported
 * here once so modules stop defining their own copies.
 */

function getSheetOrThrow_(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    throw new Error('Missing sheet tab: "' + name + '". Run setupEverything again, or see the setup guide.');
  }
  return sheet;
}

/** Creates the tab with these headers if it does not exist. Never touches an existing tab's data. */
function ensureSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (headers && headers.length && sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * Adds any header from `headers` that this sheet does not already have,
 * as a new column appended at the end - never reorders or removes an
 * existing column, so other code's hardcoded column indices stay valid.
 * Safe to call every time setup runs, even on a sheet that predates
 * these columns (an already-live Sheet from before a schema addition).
 * ensureSheet_ alone only writes headers to a brand-new, empty sheet;
 * this is what lets a schema grow on a Sheet organisers are already using.
 */
function ensureColumns_(sheet, headers) {
  var map = getHeaderMap_(sheet);
  var lastCol = sheet.getLastColumn();
  headers.forEach(function (h) {
    if (!(h in map)) {
      lastCol += 1;
      sheet.getRange(1, lastCol).setValue(h).setFontWeight('bold');
      map[h] = lastCol - 1;
    }
  });
}

/**
 * The row to write a new record to, found by scanning a key column
 * (column A by default - every sheet here keys its rows by an ID
 * there) for the last row that genuinely has a value, rather than
 * trusting sheet.appendRow()'s own getLastRow(). Sheets can report a
 * getLastRow() far past the real data once a data validation rule (or
 * other formatting) has ever been applied to a large, otherwise-empty
 * range below it - exactly what every *Setup_'s own validation pass
 * does (rows 2-500, so the sheet is self-documenting even before an
 * organiser fills it in). Without this, appendRow() silently writes
 * new rows hundreds of rows below the visible data, which looks
 * indistinguishable from "nothing was saved" (found 2026-12-12, after
 * Arjun reported ticket types and registrations not appearing - they
 * were there, just far down the sheet).
 */
function nextDataRow_(sheet, keyCol) {
  keyCol = keyCol || 1;
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 2;
  var values = sheet.getRange(2, keyCol, lastRow - 1, 1).getValues();
  for (var i = values.length - 1; i >= 0; i--) {
    if (values[i][0] !== '' && values[i][0] !== null) return i + 3;
  }
  return 2;
}

/** Writes one new row via nextDataRow_ instead of sheet.appendRow() - see that function's comment for why. Use this for any sheet a *Setup_ also applies a broad (e.g. rows 2-500) data validation range to. */
function appendRowSafely_(sheet, rowValues, keyCol) {
  var row = nextDataRow_(sheet, keyCol);
  sheet.getRange(row, 1, 1, rowValues.length).setValues([rowValues]);
}

/**
 * Finds the first data row whose `keyHeader` column equals `keyValue` -
 * the key column is itself looked up by header text, not assumed to be
 * column A, so this still works even if an organiser has dragged that
 * column elsewhere by hand. Returns { rowNumber (1-based), row (a
 * plain object keyed by header text) } or null if no row matches.
 * Pair with setRowByHeader_ to update the row it finds.
 */
function findRowByHeader_(sheet, keyHeader, keyValue) {
  var map = getHeaderMap_(sheet);
  if (!(keyHeader in map)) return null;
  var col = map[keyHeader];
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][col] === keyValue) {
      return { rowNumber: i + 1, row: headerMapRowToObject_(rows[i], map) };
    }
  }
  return null;
}

/**
 * Every data row as { rowNumber, row } pairs (see findRowByHeader_),
 * skipping any row blank in `keyHeader` - a validation-only row that
 * has never held real data (see nextDataRow_'s own comment for why
 * those exist). Falls back to column A if `keyHeader` is not one of
 * this sheet's current headers.
 */
function allRowsByHeader_(sheet, keyHeader) {
  var map = getHeaderMap_(sheet);
  var keyCol = (keyHeader in map) ? map[keyHeader] : 0;
  var rows = sheet.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][keyCol] === '' || rows[i][keyCol] === null) continue;
    out.push({ rowNumber: i + 1, row: headerMapRowToObject_(rows[i], map) });
  }
  return out;
}

/** One raw row array -> a plain object keyed by header text, via a map from getHeaderMap_. */
function headerMapRowToObject_(rowValues, map) {
  var obj = {};
  Object.keys(map).forEach(function (h) { obj[h] = rowValues[map[h]]; });
  return obj;
}

/**
 * Writes `values` (a plain object of header text -> value) into row
 * `rowNumber` (1-based), each one positioned by looking up its header
 * - never by a hardcoded column number - so it is correct regardless
 * of what order this sheet's columns are actually in, including an
 * order an organiser has rearranged by hand. A header in `values`
 * this sheet does not have is silently skipped (call ensureColumns_
 * first if a column must exist before writing to it).
 */
function setRowByHeader_(sheet, rowNumber, values) {
  var map = getHeaderMap_(sheet);
  Object.keys(values).forEach(function (h) {
    if (h in map) sheet.getRange(rowNumber, map[h] + 1).setValue(values[h]);
  });
}

/**
 * Appends one new row, addressed by header name rather than column
 * position: `values` is a plain object of header text -> value, and
 * `keyHeader` names the header this sheet uses to find "the last real
 * row" (passed through to nextDataRow_, resolved to whatever column
 * it actually lives in, not assumed to be column A). A header this
 * sheet has that `values` did not mention is left blank for this row;
 * a header in `values` this sheet does not have is silently skipped
 * (call ensureColumns_ first if a column must exist before writing to
 * it). This is what lets a new registration - or anything else
 * row-shaped - be written without caring what order the sheet's
 * columns are actually in.
 */
function appendRowByHeader_(sheet, values, keyHeader) {
  var map = getHeaderMap_(sheet);
  var width = sheet.getLastColumn();
  var keyCol = (keyHeader in map) ? map[keyHeader] + 1 : 1; // nextDataRow_ takes a 1-based column
  var row = new Array(width).fill('');
  Object.keys(values).forEach(function (h) {
    if (h in map) row[map[h]] = values[h];
  });
  var targetRow = nextDataRow_(sheet, keyCol);
  sheet.getRange(targetRow, 1, 1, width).setValues([row]);
}

/** { headerText: zeroBasedColumnIndex } for row 1. */
function getHeaderMap_(sheet) {
  var lastCol = sheet.getLastColumn();
  if (lastCol < 1) return {};
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  return headerMapFromRow_(headers);
}

function headerMapFromRow_(headers) {
  var map = {};
  for (var i = 0; i < headers.length; i++) {
    var h = (headers[i] === null || headers[i] === undefined) ? '' : headers[i].toString().trim();
    if (h && !(h in map)) map[h] = i;
  }
  return map;
}

/** All rows below the header, as arrays. */
function getAllDataRows_(sheet) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];
  return sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
}

/** Rows below the header as objects keyed by header text. */
function rowsAsObjects_(headers, rows) {
  var map = headerMapFromRow_(headers);
  var keys = Object.keys(map);
  return rows.map(function (row) {
    var obj = {};
    keys.forEach(function (k) { obj[k] = row[map[k]]; });
    return obj;
  });
}

/** Cell value -> text. Dates become "12 November 2026" in the script's
 *  time zone; empty cells become an empty string. Used for email
 *  placeholders and for anything sent to the browser (a Date object
 *  cannot be returned through google.script.run). */
function cellToText_(v) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'd MMMM yyyy');
  }
  return v.toString();
}

/**
 * Anything written from a public page must never be read as a formula.
 * Sheets treats strings starting with = + - @ as formulas; a leading
 * apostrophe makes them plain text. Every module must route public-form
 * text through this before writing it to a Sheet.
 */
function safeCell_(value) {
  if (typeof value !== 'string') return value;
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}

function escapeHtml_(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

if (typeof module !== 'undefined') {
  module.exports = {
    headerMapFromRow_: headerMapFromRow_,
    rowsAsObjects_: rowsAsObjects_,
    cellToText_: cellToText_,
    safeCell_: safeCell_,
    escapeHtml_: escapeHtml_
  };
}
