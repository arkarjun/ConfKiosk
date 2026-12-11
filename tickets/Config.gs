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

/**
 * Resolves and verifies the actual signed-in caller against Admins, for
 * any function that performs an admin/staff action. Throws if they
 * aren't one. Always derives identity itself via Session.getActiveUser()
 * rather than trusting an email passed in as a parameter — a client-
 * supplied value can be changed in browser JS (devtools, an extension),
 * so it can't be trusted for authorization or for the audit log's actor
 * field. Returns the verified email so callers can use it for logging.
 */
function requireAdmin_() {
  var email = Session.getActiveUser().getEmail();
  if (!isAdmin(email)) throw new Error('Not authorised.');
  return email;
}

function logEvent(actor, action, detail) {
  getTab_(TABS.LOG).appendRow([new Date(), actor, action, detail]);
}
