/**
 * Log.gs — append-only audit trail in the Log tab.
 * Columns: Timestamp, Actor, Action, Detail.
 * Submissions are never logged with their content.
 */

function log_(ss, actor, action, detail) {
  try {
    var sheet = ss.getSheetByName(SHEET_LOG) || ensureSheet_(ss, SHEET_LOG, ['Timestamp', 'Actor', 'Action', 'Detail']);
    sheet.appendRow([new Date(), safeCell_(actor || ''), safeCell_(action || ''), safeCell_(detail || '')]);
  } catch (err) {
    console.error('Could not write to Log: ' + err.message);
  }
}
