/**
 * Web.gs - the one doGet dispatcher for the whole combined project,
 * routing by ?module= and ?page= query strings - never pathInfo
 * (/exec/register-style paths), since pathInfo routing is a documented
 * trigger for an unwanted Google sign-in prompt on anonymous visitors
 * (the reason every pre-existing module already avoided it).
 *
 * A module plugs into routing by defining a top-level function named
 * "<module>DoGet_" taking (e, ss) and returning either an HtmlOutput, or
 * null/undefined to say "I do not handle this page" (the kernel then
 * shows a not-found page rather than guessing). The kernel calls it
 * only if it exists, so this file needs no change as modules are
 * ported in one at a time - see docs/ARCHITECTURE.md.
 *
 * This one script backs TWO deployments (Deploy > Manage deployments),
 * following the pattern Tickets' auth fix established project-wide:
 *  - Public - Execute as Me, access "Anyone". Every participant-facing
 *    page (registration, feedback, certificate download, check-in).
 *  - Admin - Execute as "User accessing the web app", access "Anyone
 *    with a Google account". Every admin/staff page, gated by
 *    requireAdmin_() inside each module's own handler.
 * Both deployments run the exact same code; only the deployment's
 * "Execute as" and access settings differ.
 *
 * Identity, wherever a module needs it, is always
 * Session.getActiveUser() - never Session.getEffectiveUser(), which
 * returns the *deploying* account regardless of who is really visiting
 * and would make every admin/owner check pass for anyone with the URL.
 */

var MODULE_DOGET_FNS_ = { talks: 'talksDoGet_', tickets: 'ticketsDoGet_', certify: 'certifyDoGet_', pulse: 'pulseDoGet_' };

function doGet(e) {
  var params = (e && e.parameter) || {};
  var moduleName = (params.module || '').toLowerCase();

  var ss;
  try {
    ss = getKernelSs_();
  } catch (err) {
    return simplePage_('ConfKiosk', err.message);
  }

  if (!moduleName) {
    return landingPage_(ss);
  }

  var fnName = MODULE_DOGET_FNS_[moduleName];
  var fn = fnName ? this[fnName] : null;
  if (typeof fn !== 'function') {
    return simplePage_('ConfKiosk', 'Module "' + escapeHtml_(moduleName) + '" is not part of this build yet.');
  }

  var result = fn(e, ss);
  if (!result) {
    return simplePage_('ConfKiosk', 'Unknown page for module "' + escapeHtml_(moduleName) + '".');
  }
  return result;
}

/**
 * Shown when no ?module= is given. One card per module actually present
 * in this build (their *DoGet_ function exists), plus a card linking
 * straight to the underlying Sheet, in the project's shared design
 * (see src/kernel/ui/Styles.html) - so the kernel is useful for testing
 * on its own before every module is ported in, and reads as the same
 * "home" every module's own nav bar links back to.
 */
function landingPage_(ss) {
  var base = ScriptApp.getService().getUrl() || '';
  // The Check-in card below is always public, so it must always point at
  // the Public deployment's own URL, never whichever deployment happens to
  // be serving this request - base (ScriptApp.getService().getUrl()) is
  // request-dependent and unreliable across deployments, so an admin
  // viewing this page through the Admin deployment would otherwise get a
  // Check-in link that also required Google sign-in, defeating the
  // email+PIN model entirely. publicBase falls back to base until
  // PublicDeploymentUrl (Config, see kernel/Config.gs) is filled in, so
  // this is harmless before that happens.
  var publicBase = (getConfigMap_(ss).PublicDeploymentUrl || base).toString().trim().replace(/\/$/, '');
  var email = getActiveEmail_();
  var admin = !!(email && isEmailAdmin_(ss, email));
  // Every module that splits admin from public pages does so with
  // ?page=admin (see tickets/Web.gs, pulse/Web.gs); Certify ignores
  // ?page= entirely and always shows its admin page to an admin
  // regardless, so appending this is harmless there too. Without this,
  // an admin clicking a bare module link from here landed on that
  // module's public-facing form instead of its admin page - found
  // during real testing on 2026-12-12, see claude/combined-build-plan.md.
  var suffix = admin ? '&page=admin' : '';
  var eventName = (getConfigMap_(ss).EventName || 'ConfKiosk').toString();
  var present = Object.keys(MODULE_DOGET_FNS_).filter(function (m) {
    return typeof this[MODULE_DOGET_FNS_[m]] === 'function';
  }, this);
  var cards = present.map(function (m) {
    var desc = KERNEL_MODULE_BLURBS_[m];
    return '<a class="kernel-landing-card" target="_top" href="' + base + '?module=' + m + suffix + '">' +
      '<p class="name">' + escapeHtml_(m) + '</p>' +
      (desc ? '<p class="desc">' + escapeHtml_(desc) + '</p>' : '') +
      '</a>';
  }).join('');
  // A direct, always-public "Check-in" card - desk volunteers are not
  // Google-authenticated admins, so this is never gated behind
  // &page=admin like the module cards above; it logs in with its own
  // email+PIN pair instead (see tickets/CheckinStaff.gs). Only shown
  // if Tickets is actually present on this Sheet.
  if (present.indexOf('tickets') !== -1) {
    cards += '<a class="kernel-landing-card" target="_top" href="' + publicBase + '?module=tickets&page=checkin">' +
      '<p class="name">Check-in</p><p class="desc">Scan or type a check-in code at the door.</p></a>';
  }
  // The Sheet-link card is admin-only: a public visitor landing on
  // this page has no reason to expect, or be shown, a direct link to
  // the underlying Google Sheet - flagged as a known exposure during
  // the multi-day check-in build (2026-12-13) and fixed here
  // (2026-12-15) rather than left as a caveat.
  if (admin) {
    var sheetUrl = '';
    try { sheetUrl = ss.getUrl(); } catch (err) { /* Sheet not reachable - card just omitted below */ }
    if (sheetUrl) {
      cards += '<a class="kernel-landing-card" target="_blank" rel="noopener" href="' + escapeHtml_(sheetUrl) + '">' +
        '<p class="name">Sheet</p><p class="desc">Open the underlying Google Sheet directly.</p></a>';
    }
  }
  var who = email ? 'Signed in as ' + escapeHtml_(email) + (admin ? ' (admin)' : '') : 'Not signed in';
  var body = '<main style="padding-top:36px;">' +
    '<h1>' + escapeHtml_(eventName) + '</h1>' +
    '<p class="note" style="margin:0 0 22px;">' + who + '</p>' +
    '<div class="kernel-landing-grid">' +
    (cards || '<p class="note">None yet - modules are ported in one at a time.</p>') +
    '</div>' +
    '</main>' + kernelFooter_();
  var html = '<!DOCTYPE html><html><head><meta charset="utf-8">' + includeFile_('kernel/ui/Styles') +
    '</head><body>' + body + '</body></html>';
  return HtmlService.createHtmlOutput(html).setTitle(eventName).addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function simplePage_(title, message, extraHtml) {
  var html = '<!DOCTYPE html><html><head><meta charset="utf-8">' + includeFile_('kernel/ui/Styles') +
    '</head><body><main style="padding-top:40px;">' +
    '<h1>' + escapeHtml_(title) + '</h1>' +
    (message ? '<p class="card">' + escapeHtml_(message) + '</p>' : '') +
    (extraHtml || '') +
    '</main>' + kernelFooter_() + '</body></html>';
  return HtmlService.createHtmlOutput(html).setTitle(title).addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Renders an HTML file from src/ui (or a module's own ui/ folder, once
 *  Apps Script flattens it at push time) with the given template
 *  variables. Only ever called from server-side template scriptlets
 *  (<?!= ... ?>), never exposed to google.script.run - hence the
 *  trailing underscore, tightening a gap flagged in Tickets' own known
 *  issues (an un-underscored includeFile was technically callable by
 *  anyone, harmlessly, but against the project's own naming rule). */
function includeFile_(fileName) {
  return HtmlService.createHtmlOutputFromFile(fileName).getContent();
}

function renderTemplate_(fileName, data, title) {
  var template = HtmlService.createTemplateFromFile(fileName);
  Object.keys(data || {}).forEach(function (key) { template[key] = data[key]; });
  return template.evaluate()
    .setTitle(title || 'ConfKiosk')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
