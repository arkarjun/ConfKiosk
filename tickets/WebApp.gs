/**
 * Web App entry point. Routes by ?page= query string — never pathInfo
 * (/exec/register style paths), since pathInfo routing is a documented
 * trigger for an unwanted Google sign-in prompt on anonymous visitors.
 *
 * Only ?page=admin and ?page=checkin require a Google account (the
 * organizing team). The public registration form never does.
 */
function doGet(e) {
  try {
    var page = ((e && e.parameter && e.parameter.page) || 'register').toLowerCase();

    if (page === 'admin') {
      var email = Session.getEffectiveUser().getEmail();
      if (!isAdmin(email)) {
        return HtmlService.createHtmlOutput('<p>You are not authorised to view this page.</p>');
      }
      return renderTemplate_('AdminPage', { adminEmail: email });
    }

    if (page === 'checkin') {
      // Gated like admin, not left open: an ungated scanner would let anyone
      // probe which codes are valid or mark attendees checked in. This is
      // manual entry by short code; camera-based scanning is a follow-up.
      var checkinEmail = Session.getEffectiveUser().getEmail();
      if (!isAdmin(checkinEmail)) {
        return HtmlService.createHtmlOutput('<p>You are not authorised to use check-in.</p>');
      }
      return renderTemplate_('CheckInPage', { adminEmail: checkinEmail });
    }

    return renderTemplate_('Register', {});
  } catch (err) {
    // Most likely cause: setupEverything() hasn't been run yet.
    return HtmlService.createHtmlOutput('<p>' + err.message + '</p>');
  }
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
