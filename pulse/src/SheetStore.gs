/**
 * SheetStore.gs — low-level Sheet helpers and the one place that knows
 * which Spreadsheet is Pulse's own.
 *
 * Pulse is a standalone script: setupPulse() creates the Sheet and
 * stores its ID in Script Properties under PULSE_SHEET_ID. Everything
 * else gets the Spreadsheet through getPulseSs_().
 */

var PROP_SHEET_ID = 'PULSE_SHEET_ID';

var SHEET_README = 'ReadMe';
var SHEET_CONFIG = 'Config';
var SHEET_ADMINS = 'Admins';
var SHEET_QUESTIONS = 'Questions';
var SHEET_RESPONSES = 'Responses';
var SHEET_ATTENDEES = 'Attendees';
var SHEET_OUTBOX = 'Outbox';
var SHEET_LOG = 'Log';

function getPulseSs_() {
  var id = PropertiesService.getScriptProperties().getProperty(PROP_SHEET_ID);
  if (!id) {
    throw new Error('Pulse is not set up yet. Open the script editor and run setupPulse once.');
  }
  return SpreadsheetApp.openById(id);
}

function getSheetOrThrow_(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    throw new Error('Missing sheet tab "' + name + '". Run setupPulse again to recreate it.');
  }
  return sheet;
}

/** Creates the tab with these headers if it doesn't exist. Never touches an existing tab's data. */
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

/**
 * Anything written from a public form must never be read as a formula.
 * Sheets treats strings starting with = + - @ as formulas; a leading
 * apostrophe makes them plain text.
 */
function safeCell_(value) {
  if (typeof value !== 'string') return value;
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}

if (typeof module !== 'undefined') {
  module.exports = { headerMapFromRow_: headerMapFromRow_, rowsAsObjects_: rowsAsObjects_, safeCell_: safeCell_ };
}
