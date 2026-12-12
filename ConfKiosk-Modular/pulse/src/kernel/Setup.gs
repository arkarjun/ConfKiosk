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

  var url = ss.getUrl();
  if (created) {
    MailApp.sendEmail({
      to: Session.getEffectiveUser().getEmail(),
      subject: 'ConfKiosk: your event sheet is ready',
      body: 'Your ConfKiosk sheet has been created:\n' + url + '\n\n' +
        'Next steps:\n' +
        '1. Open it - start with the ReadMe tab, then fill in Config and each module\'s own tabs for your event.\n' +
        '2. Add your own email (already there) and any co-organisers to the Admins tab.\n' +
        '3. Back in the Apps Script editor, create TWO deployments (Deploy > New deployment, twice):\n' +
        '   - Public: Execute as Me, Who has access: Anyone. This is your participant-facing link.\n' +
        '   - Admin: Execute as the user accessing the web app, Who has access: Anyone with a Google\n' +
        '     account. Each admin additionally needs Sheet edit access, since the code now runs as them.\n' +
        '   Paste the admin deployment\'s URL into the Config tab\'s AdminDeploymentUrl row.\n' +
        '4. If you plan to use check-in, set a check-in PIN (setCheckinPin_ from the editor, or the\n' +
        '   admin page once built) - check-in staff enter this PIN instead of signing in to Google.\n'
    });
  }

  log_(ss, 'kernel', Session.getEffectiveUser().getEmail(), created ? 'setup (new sheet)' : 'setup (re-run)', url);
  Logger.log('ConfKiosk Sheet: ' + url);
  return url;
}
