/**
 * Web.gs - Pulse's two kernel seams: pulseDoGet_(e, ss) for routing, and
 * every function the Form/Admin pages call through google.script.run,
 * each prefixed "pulse" so it cannot collide with another module's
 * public entry point (see ../../docs/ARCHITECTURE.md "Tab and
 * Config-key prefixing", which applies to function names too).
 *
 *   ?module=pulse                  -> the public feedback form
 *   ?module=pulse&page=admin       -> the admin page (Admins tab only)
 *
 * Unlike Certify, Pulse decides admin vs form by the explicit
 * ?page=admin query string, not by whether the visitor happens to be an
 * admin - a visitor on ?page=admin who isn't listed in Admins sees a
 * denial message rather than silently falling back to the form, which
 * is Pulse's own existing design and is kept unchanged here.
 */

var PULSE_MAX_PAYLOAD_CHARS_ = 100000;

function pulseDoGet_(e, ss) {
  var page = (e && e.parameter && e.parameter.page) || '';

  if (page === 'admin') {
    var email = getActiveEmail_();
    if (!isEmailAdmin_(ss, email)) {
      return simplePage_('Pulse admin',
        (email ? 'The account ' + email + ' is not in the Admins tab.' : 'Could not tell which Google account you are signed in with.') +
        ' Open the admin link (the deployment that needs a Google sign-in) with an account listed in the Admins tab.');
    }
    return HtmlService.createTemplateFromFile('pulse/ui/Admin').evaluate()
      .setTitle('Pulse admin')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }

  var config = pulseGetConfig_(ss);
  return HtmlService.createTemplateFromFile('pulse/ui/Form').evaluate()
    .setTitle(String(config.FormTitle || 'Feedback'))
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ===================== Public form =====================

function pulseFormLoad() {
  var ss = getKernelSs_();
  var config = pulseGetConfig_(ss);
  var state = pulseFormOpenState_(config, new Date());
  var q = loadQuestions_(ss);
  if (state.open && q.questions.length === 0) state = { open: false, reason: 'no questions' };
  return {
    config: pulsePublicConfig_(config),
    open: state.open,
    sections: state.open ? sectionsFromQuestions_(q.questions) : [],
    formKey: 'pulse:' + ScriptApp.getScriptId() + ':' + String(config.FormVersion || '1')
  };
}

function pulseFormSubmit(payload) {
  var size = 0;
  try { size = JSON.stringify(payload || {}).length; } catch (err) { size = Infinity; }
  if (size > PULSE_MAX_PAYLOAD_CHARS_) return { ok: false, errors: ['That response is too large to save.'] };

  var ss = getKernelSs_();
  var config = pulseGetConfig_(ss);
  if (!pulseFormOpenState_(config, new Date()).open) return { ok: false, closed: true, errors: ['This form is closed and is no longer accepting responses.'] };

  var questions = loadQuestions_(ss).questions;
  var result = validateSubmission_(questions, payload);
  if (result.errors.length) return { ok: false, errors: result.errors };

  var id = storeResponse_(ss, questions, result.values);
  log_(ss, 'pulse', 'form', 'response', 'ResponseId ' + id);
  return { ok: true, message: String(config.ThankYouMessage || 'Thank you!') };
}

// ===================== Admin page =====================

function pulseAdminLoad() {
  var ss = getKernelSs_();
  var me = requireAdmin_(ss);
  var config = pulseGetConfig_(ss);
  var q = loadQuestions_(ss);
  var sections = sectionsFromQuestions_(q.questions);
  var responses = ss.getSheetByName(SHEET_RESPONSES);
  var closeAt = config.CloseAt instanceof Date
    ? Utilities.formatDate(config.CloseAt, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm')
    : String(config.CloseAt || '');
  return {
    me: me,
    sheetUrl: ss.getUrl(),
    eventName: String(config.EventName || ''),
    formUrl: String(config.FormUrl || ''),
    thisUrl: ScriptApp.getService().getUrl() || '',
    formOpen: parseBool_(config.FormOpen),
    closeAt: closeAt,
    openState: pulseFormOpenState_(config, new Date()),
    attendeeSource: String(config.AttendeeSource || 'local'),
    filter: config.FilterColumn ? (config.FilterColumn + ' = ' + config.FilterValue) : '',
    externalDefaults: { tab: String(config.ExternalTab || ''), emailCol: String(config.EmailColumn || 'Email'), nameCol: String(config.NameColumn || '') },
    questionCount: q.questions.length,
    generalSections: sections.filter(function (s) { return s.type === 'General'; }).length,
    sessionSections: sections.filter(function (s) { return s.type === 'Session'; }).length,
    questionErrors: q.errors,
    responseCount: responses ? Math.max(0, responses.getLastRow() - 1) : 0,
    batchSize: Math.max(1, parseInt(config.SendBatchSize, 10) || 50),
    send: pulseSendStatus_(ss, config)
  };
}

function pulseAdminSetFormOpen(open) {
  var ss = getKernelSs_();
  var me = requireAdmin_(ss);
  pulseSetConfigValue_(ss, 'FormOpen', !!open);
  log_(ss, 'pulse', me, open ? 'form opened' : 'form closed', '');
  return pulseAdminLoad();
}

function pulseAdminImportAttendees(sourceId, tab, emailCol, nameCol) {
  var ss = getKernelSs_();
  var me = requireAdmin_(ss);
  var config = pulseGetConfig_(ss);
  var counts = importAttendees_(ss, config, sourceId, tab, emailCol, nameCol);
  log_(ss, 'pulse', me, 'import attendees', 'from ' + counts.sourceLabel + ': ' + counts.added + ' added, ' + counts.alreadyThere + ' already there, ' + counts.invalid + ' invalid');
  return counts;
}

function pulseAdminSendTest() {
  var ss = getKernelSs_();
  var me = requireAdmin_(ss);
  return pulseSendTest_(ss, pulseGetConfig_(ss), me);
}

function pulseAdminSendBatch() {
  var ss = getKernelSs_();
  var me = requireAdmin_(ss);
  return pulseSendBatch_(ss, pulseGetConfig_(ss), me);
}
