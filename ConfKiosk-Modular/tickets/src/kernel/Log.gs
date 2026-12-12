/**
 * Log.gs - the shared, append-only "Log" tab.
 * Columns: Timestamp, Module, Actor, Action, Detail.
 *
 * This is the one schema change from every module's original, separate
 * Log tab (which had no Module column, since each had its own tab) -
 * now that one tab covers every module, Module says which one a row
 * belongs to. "kernel" is used for setup/admin-identity events that are
 * not specific to one module.
 *
 * As in every module today: form/public submissions are logged by
 * count and action only, never by content, and a module never logs
 * another module's data.
 */

var SHEET_LOG = 'Log';

function log_(ss, moduleName, actor, action, detail) {
  try {
    var sheet = ss.getSheetByName(SHEET_LOG) || ensureSheet_(ss, SHEET_LOG, ['Timestamp', 'Module', 'Actor', 'Action', 'Detail']);
    sheet.appendRow([new Date(), safeCell_(moduleName || 'kernel'), safeCell_(actor || ''), safeCell_(action || ''), safeCell_(detail || '')]);
  } catch (err) {
    console.error('Could not write to Log: ' + err.message);
  }
}
