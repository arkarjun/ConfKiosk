/**
 * This is a standalone Apps Script project — it has no container Sheet
 * of its own. The spreadsheet it operates on is whichever one
 * setupEverything() created, identified by an ID stored in this
 * project's Script Properties. Every other file reads/writes through
 * getTab_() below, so there is exactly one place that knows how the
 * sheet is found — nothing else calls SpreadsheetApp.getActive*().
 */

var TABS = {
  README: 'ReadMe',
  CONFIG: 'Config',
  TICKET_TYPES: 'TicketTypes',
  QUESTIONS: 'Questions',
  COUPONS: 'Coupons',
  REGISTRATIONS: 'Registrations',
  LOG: 'Log',
  ADMINS: 'Admins',
  DASHBOARD: 'Dashboard'
};

var SHEET_ID_PROPERTY = 'CONF_REGISTER_SHEET_ID';

function getSheetId_() {
  var id = PropertiesService.getScriptProperties().getProperty(SHEET_ID_PROPERTY);
  if (!id) {
    throw new Error('No spreadsheet is set up yet. Open this project in the Apps Script editor, select setupEverything from the function dropdown, and run it. See README.md.');
  }
  return id;
}

function getSpreadsheet_() {
  return SpreadsheetApp.openById(getSheetId_());
}

function getTab_(tabName) {
  var sheet = getSpreadsheet_().getSheetByName(tabName);
  if (!sheet) {
    throw new Error('Missing tab: ' + tabName + '. Re-run setupEverything(), or check the tab was not renamed or deleted.');
  }
  return sheet;
}

function getConfig() {
  var rows = getTab_(TABS.CONFIG).getDataRange().getValues();
  var config = {};
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0]) config[rows[i][0]] = rows[i][1];
  }
  return config;
}

function isAdmin(email) {
  if (!email) return false;
  var rows = getTab_(TABS.ADMINS).getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).toLowerCase() === email.toLowerCase()) return true;
  }
  return false;
}

function logEvent(actor, action, detail) {
  getTab_(TABS.LOG).appendRow([new Date(), actor, action, detail]);
}
