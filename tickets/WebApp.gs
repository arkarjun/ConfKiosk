/**
 * Web App entry point. Routes by ?page= query string — never pathInfo
 * (/exec/register style paths), since pathInfo routing is a documented
 * trigger for an unwanted Google sign-in prompt on anonymous visitors.
 *
 * This one script backs TWO deployments (Deploy > Manage deployments):
 *  - Public — access "Anyone". Share only this URL for registration.
 *    ?page=admin/?page=checkin still resolve here but always deny,
 *    since an anonymous deployment never has a real signed-in visitor
 *    for Session.getActiveUser() to return.
 *  - Admin — access "Anyone with a Google account". This is the
 *    "admin link" for ?page=admin and ?page=checkin, still restricted
 *    to Admins-tab emails. Paste its URL into Config!AdminDeploymentUrl
 *    so the public deployment's denial page can point organizers at it.
 * Both deployments run the exact same code; only the access setting
 * differs. See README.md "Deploy this".
 *
 * Identity is always Session.getActiveUser() — the real signed-in
 * visitor — never Session.getEffectiveUser(), which returns the
 * *deploying* account regardless of who's actually visiting and would
 * make every admin check pass for anyone with the URL.
 */
function doGet(e) {
  try {
    var page = ((e && e.parameter && e.parameter.page) || 'register').toLowerCase();

    if (page === 'admin') {
      var email = Session.getActiveUser().getEmail();
      if (!isAdmin(email)) return deniedPage_();
      return renderTemplate_('AdminPage', { adminEmail: email });
    }

    if (page === 'checkin') {
      // Gated like admin, not left open: an ungated scanner would let anyone
      // probe which codes are valid or mark attendees checked in. This is
      // manual entry by short code; camera-based scanning is a follow-up.
      var checkinEmail = Session.getActiveUser().getEmail();
      if (!isAdmin(checkinEmail)) return deniedPage_();
      return renderTemplate_('CheckInPage', { adminEmail: checkinEmail });
    }

    return renderTemplate_('Register', {});
  } catch (err) {
    // Most likely cause: setupEverything() hasn't been run yet.
    return HtmlService.createHtmlOutput('<p>' + err.message + '</p>');
  }
}

/**
 * Shown instead of the admin/check-in pages when the visitor isn't a
 * recognized admin. On the public deployment this is everyone, by
 * design — see the doGet comment above.
 */
function deniedPage_() {
  var adminUrl = getConfig().AdminDeploymentUrl;
  var msg = '<p>You are not authorised to view this page.</p>';
  if (adminUrl) {
    msg += '<p>Organizers: use the admin link instead — <a href="' + escapeHtml_(adminUrl) + '">' + escapeHtml_(adminUrl) + '</a></p>';
  }
  return HtmlService.createHtmlOutput(msg);
}

function renderTemplate_(fileName, data) {
  var template = HtmlService.createTemplateFromFile(fileName);
  Object.keys(data || {}).forEach(function (key) { template[key] = data[key]; });
  return template.evaluate()
    .setTitle(getConfig().EventName || 'Registration')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Used by HtmlService templates to include shared CSS/partials. */
function includeFile(fileName) {
  return HtmlService.createHtmlOutputFromFile(fileName).getContent();
}
