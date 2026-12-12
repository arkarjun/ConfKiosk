/**
 * Auth.gs - admin authorisation, check-in authorisation, and the
 * owner-only guard for setup functions. One shared Admins tab (columns:
 * Email, Role) covers every module - there is no per-module admin list.
 *
 * Apps Script platform limit (see docs/ARCHITECTURE.md "Admin identity"):
 * with a deployment set to "Execute as: Me", Session.getActiveUser()
 * only reliably returns the real visitor's email for the script owner
 * and for visitors on the owner's own Google Workspace domain - everyone
 * else gets an empty string. The fix decided for this project is at the
 * deployment layer, not here: the Admin deployment is configured with
 * "Execute as: User accessing the web app" (see README "Deploy this"),
 * so getActiveUser() resolves correctly for any Google account. Each
 * admin then needs Sheet edit access themselves, since the code runs as
 * them. requireAdmin_() below is unaffected by which deployment setting
 * is used - it only ever trusts Session.getActiveUser(), never
 * Session.getEffectiveUser(), which would always return the deploying
 * account regardless of who is really visiting.
 */

var SHEET_ADMINS = 'Admins';

function getActiveEmail_() {
  try {
    return (Session.getActiveUser().getEmail() || '').toLowerCase();
  } catch (err) {
    return '';
  }
}

function getAdminEmails_(ss) {
  var list = [];
  var sheet = ss.getSheetByName(SHEET_ADMINS);
  if (sheet) {
    getAllDataRows_(sheet).forEach(function (row) {
      var v = (row[0] || '').toString().trim().toLowerCase();
      if (v && list.indexOf(v) === -1) list.push(v);
    });
  }
  // Safety net: never lock everyone out if the Admins tab is empty or
  // missing a co-organiser - the Sheet's owner is always an implicit
  // admin.
  try {
    var owner = DriveApp.getFileById(ss.getId()).getOwner();
    if (owner) {
      var o = owner.getEmail().toLowerCase();
      if (list.indexOf(o) === -1) list.push(o);
    }
  } catch (err) { /* a shared-drive file has no single owner; the Admins tab still applies */ }
  return list;
}

function isEmailAdmin_(ss, email) {
  email = (email || '').toLowerCase();
  return !!email && getAdminEmails_(ss).indexOf(email) !== -1;
}

/**
 * For any function that performs an admin/staff action. Throws if the
 * real signed-in caller is not an admin. Always derives identity itself
 * - never trusts an email passed in as a parameter, which can be changed
 * in browser JS (devtools, an extension) and so cannot be trusted for
 * authorisation or for the audit log's actor field. Returns the
 * verified email so callers can use it for logging.
 */
function requireAdmin_(ss) {
  var email = getActiveEmail_();
  if (!isEmailAdmin_(ss, email)) {
    throw new Error('Not authorised. Open this page using the Admin link while signed in to an approved Google account, and make sure that account is listed in the Admins tab (and, for this deployment, has edit access to the Sheet itself).');
  }
  return email;
}

/**
 * Owner-only guard for setup/reset functions (setupEverything and any
 * per-module setup entry point). Fixes the "setup functions are public"
 * issue flagged for Pulse and Certify: every top-level function whose
 * name does not end in "_" can be called by anyone through
 * google.script.run, on any deployment, whatever page they are on - so
 * without this guard, a setup/reset function is callable anonymously
 * from the public deployment.
 *
 * Deliberately does NOT use Session.getEffectiveUser() to find "the
 * owner": that always returns the deploying account, even for an
 * anonymous visitor, which would make the check pass for anyone on the
 * public deployment - exactly the bug this project fixed in Tickets.
 * Instead: Session.getActiveUser() resolves to the deploying account
 * ONLY when the caller genuinely is that account (running the function
 * from the Apps Script editor, or an authorised, non-anonymous call) -
 * for any other caller it is either empty or a different email. So
 * "the real caller is the deploying account" is exactly
 * getActiveUser() === getEffectiveUser(), with both non-empty. This
 * works even before the Sheet exists (first run), unlike checking Drive
 * ownership of a Sheet that is not created yet.
 */
function requireOwner_() {
  var active = getActiveEmail_();
  var effective = (Session.getEffectiveUser().getEmail() || '').toLowerCase();
  if (!active || !effective || active !== effective) {
    throw new Error('Only the project owner can run this, from the Apps Script editor (Run > ' +
      'pick the function from the dropdown). It cannot be called from a web page.');
  }
  return active;
}

/**
 * Check-in-only authorisation: a Script Properties PIN instead of a
 * Google sign-in, so check-in desk volunteers do not need a Google
 * account at all. Deliberately NOT a Config-tab value: the Config tab
 * is visible to anyone with edit access to the Sheet, which is a wider
 * group than "people who should know the check-in PIN". Set with
 * setCheckinPin_ (owner-only, run from the editor) or from the kernel's
 * admin panel once built.
 *
 * Trade-off, recorded here deliberately (see docs/ARCHITECTURE.md): the
 * audit Log records "PIN used", not which specific volunteer checked
 * someone in. Admin pages never accept this PIN as a substitute for
 * requireAdmin_() - only the check-in action does.
 */
var PROP_CHECKIN_PIN = 'KERNEL_CHECKIN_PIN';

function requireCheckinPin_(suppliedPin) {
  var real = PropertiesService.getScriptProperties().getProperty(PROP_CHECKIN_PIN);
  if (!real) {
    throw new Error('Check-in has not been set up yet: no PIN is configured. Ask an organiser to set one from the admin page.');
  }
  if (String(suppliedPin || '').trim() !== real) {
    throw new Error('Incorrect check-in PIN.');
  }
  return true;
}

/** Owner-only: set or change the check-in PIN. Callable from the editor
 *  (first setup) or from an authenticated admin action - NOT exposed to
 *  the public check-in page itself. */
function setCheckinPin_(pin) {
  requireOwner_();
  pin = String(pin || '').trim();
  if (!pin) throw new Error('Give a non-empty PIN.');
  PropertiesService.getScriptProperties().setProperty(PROP_CHECKIN_PIN, pin);
  return true;
}

if (typeof module !== 'undefined') {
  module.exports = {
    getActiveEmail_: getActiveEmail_,
    isEmailAdmin_: isEmailAdmin_,
    requireAdmin_: requireAdmin_,
    requireOwner_: requireOwner_,
    requireCheckinPin_: requireCheckinPin_,
    setCheckinPin_: setCheckinPin_
  };
}
