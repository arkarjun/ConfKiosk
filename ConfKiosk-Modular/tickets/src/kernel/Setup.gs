/**
 * Setup.gs - setupEverything(), the single entry point that provisions
 * the one combined Sheet and then hands off to each present module's
 * own setup. Run once from the Apps Script editor's function dropdown;
 * safe to run again (never overwrites an organiser's data).
 *
 * A module plugs into setup by defining a top-level function named
 * "<module>Setup_" taking the Spreadsheet, e.g. ticketsSetup_(ss). The
 * kernel calls it only if it exists, so this file needs no change as
 * modules are ported in one at a time - see docs/ARCHITECTURE.md.
 *
 * Also in this file: resetConfKiosk_(), a developer-only helper that
 * wipes every tab and module-created Drive file, then calls
 * setupEverything() again, for a clean test start without deleting or
 * duplicating the Sheet itself. Not for organiser use - see its own
 * comment below. Run it via runResetConfKiosk(), its plain wrapper -
 * the Apps Script editor's function dropdown hides any function whose
 * name ends in an underscore, so resetConfKiosk_ itself never appears
 * there, however correctly it has been pushed.
 */

var PROP_SHEET_ID = 'CONFKIOSK_SHEET_ID';

var MODULE_SETUP_FNS_ = ['talksSetup_', 'ticketsSetup_', 'certifySetup_', 'pulseSetup_'];

function getKernelSs_() {
  var id = PropertiesService.getScriptProperties().getProperty(PROP_SHEET_ID);
  if (!id) {
    throw new Error('ConfKiosk is not set up yet. Open the Apps Script editor, pick setupEverything from the function dropdown, and run it.');
  }
  return SpreadsheetApp.openById(id);
}

/** Ensures the four tabs every module shares exist, with the right headers. Never touches existing data. */
function ensureSharedTabs_(ss) {
  ensureSheet_(ss, 'ReadMe', null);
  ensureSheet_(ss, SHEET_CONFIG, ['Key', 'Value', 'Notes']);
  ensureSheet_(ss, SHEET_ADMINS, ['Email', 'Role']);
  ensureSheet_(ss, SHEET_LOG, ['Timestamp', 'Module', 'Actor', 'Action', 'Detail']);
}

/** Adds any kernel-level Config keys that are missing. Existing values are left alone. */
function seedKernelConfig_(ss) {
  var sheet = getSheetOrThrow_(ss, SHEET_CONFIG);
  var have = {};
  getAllDataRows_(sheet).forEach(function (row) { have[(row[0] || '').toString().trim()] = true; });
  var missing = KERNEL_CONFIG_KEYS_.filter(function (k) { return !have[k[0]]; });
  if (missing.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, missing.length, 3).setValues(missing);
  }
  sheet.setColumnWidth(1, 160);
  sheet.setColumnWidth(2, 320);
  sheet.setColumnWidth(3, 480);
}

function setupEverything() {
  requireOwner_();

  var props = PropertiesService.getScriptProperties();
  var ss = null;
  var id = props.getProperty(PROP_SHEET_ID);
  if (id) {
    try { ss = SpreadsheetApp.openById(id); } catch (err) { ss = null; }
  }
  var created = false;
  if (!ss) {
    ss = SpreadsheetApp.create('ConfKiosk - ' + new Date().toISOString().slice(0, 10));
    props.setProperty(PROP_SHEET_ID, ss.getId());
    created = true;
  }

  ensureSharedTabs_(ss);
  migrateSharedConfigKeys_(ss);
  cleanupLegacySharedConfigKeys_(ss);
  seedKernelConfig_(ss);

  var admins = ss.getSheetByName(SHEET_ADMINS);
  if (admins.getLastRow() < 2) {
    var me = Session.getEffectiveUser().getEmail();
    if (me) admins.appendRow([me, 'owner']);
  }

  // Hand off to each present module's own setup, in a fixed order so a
  // later module can rely on an earlier one's tabs already existing
  // (e.g. Talks -> Tickets' speaker-coupon handoff).
  var globalScope = this;
  MODULE_SETUP_FNS_.forEach(function (fnName) {
    var fn = globalScope[fnName];
    if (typeof fn === 'function') fn(ss);
  });

  writeReadMe_(ss);

  // A new spreadsheet starts with an empty "Sheet1"; remove it.
  var stray = ss.getSheetByName('Sheet1');
  if (stray && stray.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(stray);
  ss.setActiveSheet(ss.getSheetByName('ReadMe'));
  ss.moveActiveSheet(1);

  // No confirmation email on first setup any more - MailApp has a
  // shared daily quota with the emails that actually matter (ticket
  // confirmations, certificates, Pulse requests), and every "next
  // steps" point below is already covered by the ReadMe tab this same
  // run writes and by each project's own README.md. The Sheet URL is
  // still easy to find without an email: Logger.log below (visible in
  // the Apps Script editor's execution transcript right after running
  // this), the Log tab's own row, or the landing page's Sheet-link
  // card once a deployment exists.
  var url = ss.getUrl();

  log_(ss, 'kernel', Session.getEffectiveUser().getEmail(), created ? 'setup (new sheet)' : 'setup (re-run)', url);
  Logger.log('ConfKiosk Sheet: ' + url);
  return url;
}

/**
 * resetConfKiosk_() - a developer-only helper to aid testing. NOT for
 * organiser use, and not reachable from any web page.
 *
 * Deletes every tab in the existing Sheet (Config, Admins, Log, ReadMe
 * and every module's own tabs, with all their data) and any Drive
 * files or folders this project created on an admin's behalf (the
 * Tickets payment-QR uploads folder, Certify's certificate_templates
 * folder), then re-runs setupEverything() so what is left is exactly
 * what a brand-new install looks like.
 *
 * The advantage over deleting the Sheet (or the whole Apps Script
 * project) and starting over by hand: the Spreadsheet's file ID, URL
 * and sharing settings never change, so nothing needs re-pointing - no
 * script property to update, no redeploy, no re-sharing with testers.
 * Only the tabs and their data are wiped.
 *
 * Also wipes Tickets' CheckinStaff tab, so every check-in staff
 * email+PIN pair is gone after a reset - re-add staff from the admin
 * page afterwards if check-in is wanted again. (Before 2026-12-15 the
 * check-in PIN lived in a separate Script Property and survived a
 * reset; from that date it is ordinary Sheet data like everything
 * else here, so it is wiped along with it.)
 *
 * Owner-only (requireOwner_, the same gate setupEverything uses), and
 * irreversible beyond the Sheet's own version history (File > Version
 * history, in the Sheet itself). Never call it from any module's
 * code - run it by hand via runResetConfKiosk() below, since the
 * Apps Script editor's function dropdown does not list a function
 * whose name ends in an underscore.
 */
function resetConfKiosk_() {
  requireOwner_();
  var ss = getKernelSs_();

  // Best-effort Drive clean-up, done before the Config tab (and
  // whatever remembers these folder IDs) is deleted below. A Drive
  // hiccup here should never block the rest of the reset.
  try {
    var configMap = getConfigMap_(ss);
    var uploadsFolderId = configMap['tickets.DriveUploadsFolderId'];
    if (uploadsFolderId) DriveApp.getFolderById(uploadsFolderId).setTrashed(true);
  } catch (err) {
    // Folder already gone, or not reachable from this account - fine.
  }
  try {
    var parents = DriveApp.getFileById(ss.getId()).getParents();
    var parentFolder = parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
    var templateFolders = parentFolder.getFoldersByName('certificate_templates');
    while (templateFolders.hasNext()) templateFolders.next().setTrashed(true);
  } catch (err) {
    // Same - best-effort only.
  }

  // A Spreadsheet can never have zero sheets, so hold a throwaway
  // placeholder tab open while every real tab is deleted, then let
  // setupEverything() rebuild everything from scratch. Reuse one left
  // behind by an earlier run that threw partway through setupEverything()
  // below, rather than always inserting a fresh one - insertSheet()
  // throws on a duplicate sheet name, which otherwise made every run
  // after a failed one fail immediately on this very line, before even
  // reaching whatever actually went wrong the first time, and meant the
  // admin had to delete the stray tab by hand in the Sheet before a
  // retry could get anywhere (2026-12-17).
  var placeholder = ss.getSheetByName('__reset_placeholder__') || ss.insertSheet('__reset_placeholder__');
  ss.getSheets().forEach(function (sheet) {
    if (sheet.getSheetId() !== placeholder.getSheetId()) ss.deleteSheet(sheet);
  });

  setupEverything();

  // setupEverything() only ever removes a stray, empty "Sheet1"; our
  // placeholder has a different name, so drop it explicitly.
  var stray = ss.getSheetByName('__reset_placeholder__');
  if (stray) ss.deleteSheet(stray);

  log_(ss, 'kernel', Session.getEffectiveUser().getEmail(), 'reset',
    'resetConfKiosk_ ran - every tab and module-created Drive file rebuilt from scratch');
}

/**
 * runResetConfKiosk() - plain-named wrapper around resetConfKiosk_(),
 * with no other job than to be selectable from the Apps Script
 * editor's "select function to run" dropdown.
 *
 * The Apps Script platform hides any function whose name ends in an
 * underscore from google.script.run (documented), and the editor's
 * manual run dropdown does the same (not documented by Google, but
 * consistently observed - every underscore-suffixed function in this
 * project is absent from that dropdown, this one included until this
 * wrapper was added). That is a naming-convention side effect, not a
 * push or caching problem: the function is present and correct either
 * way, the dropdown simply will not list it.
 *
 * Select and run THIS function from the dropdown to reset the test
 * Sheet; it does nothing but call resetConfKiosk_(), so the owner
 * check, Drive clean-up and rebuild all happen exactly as documented
 * above.
 */
function runResetConfKiosk() {
  resetConfKiosk_();
}
