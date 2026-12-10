/**
 * Auth.gs — who may use the admin page.
 *
 * Same rules as the other ConfKiosk modules: the signed-in Google
 * account must be listed in the Admins tab, and the Sheet's owner is
 * always an admin so nobody can lock themselves out.
 *
 * Apps Script limit: with "Execute as: Me", Session.getActiveUser()
 * only reliably returns the visitor's email for the script owner and
 * for accounts in the same Google Workspace domain. See docs/DESIGN.md.
 */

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
  try {
    var owner = DriveApp.getFileById(ss.getId()).getOwner();
    if (owner) {
      var o = owner.getEmail().toLowerCase();
      if (list.indexOf(o) === -1) list.push(o);
    }
  } catch (err) { /* shared drive files have no single owner; Admins tab still applies */ }
  return list;
}

function isAdmin_(ss, email) {
  email = (email || '').toLowerCase();
  return !!email && getAdminEmails_(ss).indexOf(email) !== -1;
}

function requireAdmin_(ss) {
  var email = getActiveEmail_();
  if (!isAdmin_(ss, email)) {
    throw new Error('Not authorized. Open the admin link while signed in to an account listed in the Admins tab.');
  }
  return email;
}
