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
