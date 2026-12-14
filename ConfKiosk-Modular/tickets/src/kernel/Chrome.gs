/**
 * Chrome.gs - the shared nav bar and footer every module page includes,
 * so navigating between modules, and the "whose build is this" footer,
 * are written once here rather than copied into every module's own
 * Web.gs. Pairs with src/kernel/ui/Styles.html (the shared stylesheet) -
 * a module's own template includes both near the top of its <head> and
 * calls kernelNavBar_()/kernelFooter_() from a scriptlet just inside
 * <body> and just before </body>.
 *
 * Deliberately returns HTML strings rather than being a template file
 * itself: every module page already evaluates its own
 * HtmlService.createTemplateFromFile(...).evaluate(), and a scriptlet
 * there (<?!= kernelNavBar_('tickets') ?>) can call any top-level
 * function directly - no template property plumbing needed, and no
 * module needs to pass its own Sheet in, since getKernelSs_() always
 * resolves to the one combined Sheet.
 */

/**
 * currentModule is the bare module key ('tickets', 'certify', 'pulse',
 * 'talks') so it can be left off the right-hand link list, or '' for a
 * kernel-level page that is not itself a module (there are none today,
 * but a future one would just pass '').
 */
function kernelNavBar_(currentModule) {
  var ss = getKernelSs_();
  var base = ScriptApp.getService().getUrl() || '';
  var email = getActiveEmail_();
  var admin = !!(email && isEmailAdmin_(ss, email));
  // Same convention landingPage_ uses: every module that splits admin
  // from public pages does so with ?page=admin, and a module that
  // ignores ?page= (Certify) just ignores the extra parameter too.
  var suffix = admin ? '&page=admin' : '';
  var eventName = (getConfigMap_(ss).EventName || 'ConfKiosk').toString();
  var present = Object.keys(MODULE_DOGET_FNS_).filter(function (m) {
    return typeof this[MODULE_DOGET_FNS_[m]] === 'function';
  }, this);
  // Always lists every present module, including the current one - a
  // constant, three-(then four-)item bar rather than one that shrinks
  // by one link depending which page you're on - with the current
  // module's own link marked active (see kernel/ui/Styles.html's
  // .kernel-nav-right a.active) instead of being left out.
  var links = present
    .map(function (m) {
      var cls = (m === currentModule) ? ' class="active"' : '';
      return '<a target="_top" href="' + base + '?module=' + m + suffix + '"' + cls + '>' + escapeHtml_(m) + '</a>';
    })
    .join('');
  var who = email ? escapeHtml_(email) : 'not signed in';
  return '<nav class="kernel-nav">' +
    '<a class="kernel-nav-home" target="_top" href="' + base + '">' + escapeHtml_(eventName) + '</a>' +
    '<div class="kernel-nav-right">' + links + '<span class="kernel-nav-user">' + who + '</span></div>' +
    '</nav>';
}

/** The repo this build comes from - one place to change if it ever moves. */
var KERNEL_REPO_URL_ = 'https://github.com/arkarjun/ConfKiosk';

function kernelFooter_() {
  return '<footer class="kernel-footer">Powered by <a target="_top" href="' + KERNEL_REPO_URL_ + '">ConfKiosk</a>'
    + ' ❤️ Proudly <a target="_top" href="' + KERNEL_REPO_URL_ + '">Open Source</a></footer>';
}

/** One short, plain-language line per module, for the landing page's
 *  cards. A module with no entry here (Talks, today) still gets a card,
 *  just without a tailored blurb. */
var KERNEL_MODULE_BLURBS_ = {
  tickets: 'Registration, coupons and check-in.',
  certify: 'Certificates: design, generate and send.',
  pulse: 'Session and event feedback.',
  talks: 'Call for speakers and the schedule.'
};

if (typeof module !== 'undefined') {
  module.exports = { kernelNavBar_: kernelNavBar_, kernelFooter_: kernelFooter_ };
}
