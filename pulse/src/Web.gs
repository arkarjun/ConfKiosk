/**
 * Web.gs — the web app entry point and every function the pages call
 * through google.script.run.
 *
 *   <form deployment URL>               → the public feedback form
 *   <admin deployment URL>?page=admin   → the admin page (Admins tab only)
 *
 * Public functions start with form*, admin-only ones with admin*. Every
 * admin* function checks the Admins tab itself, so it doesn't matter
 * which deployment it's called through.
 */

var MAX_PAYLOAD_CHARS_ = 100000;

function doGet(e) {
  var page = (e && e.parameter && e.parameter.page) || '';
  var ss;
  try {
    ss = getPulseSs_();
  } catch (err) {
    return simplePage_('Pulse', err.message);
  }

  if (page === 'admin') {
    var email = getActiveEmail_();
    if (!isAdmin_(ss, email)) {
      return simplePage_('Pulse admin',
        (email ? 'The account ' + email + ' is not in the Admins tab.' : 'Could not tell which Google account you are signed in with.') +
        ' Open the admin link (the deployment that needs a Google sign-in) with an account listed in the Admins tab.');
    }
    return HtmlService.createTemplateFromFile('ui/Admin').evaluate()
      .setTitle('Pulse admin')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }

  var config = getConfig_(ss);
  return HtmlService.createTemplateFromFile('ui/Form').evaluate()
    .setTitle(String(config.FormTitle || 'Feedback'))
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function simplePage_(title, message) {
  var html = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font:16px/1.5 system-ui,sans-serif;max-width:560px;margin:48px auto;padding:0 16px;color:#222}</style></head>' +
    '<body><h1 style="font-size:20px">' + escapeHtml_(title) + '</h1><p>' + escapeHtml_(message) + '</p></body></html>';
  return HtmlService.createHtmlOutput(html).setTitle(title).addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function escapeHtml_(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

// ===================== Public form =====================

function formLoad() {
  var ss = getPulseSs_();
  var config = getConfig_(ss);
  var state = formOpenState_(config, new Date());
  var q = loadQuestions_(ss);
  if (state.open && q.questions.length === 0) state = { open: false, reason: 'no questions' };
  return {
    config: publicConfig_(config),
    open: state.open,
    sections: state.open ? sectionsFromQuestions_(q.questions) : [],
    formKey: 'pulse:' + ScriptApp.getScriptId() + ':' + String(config.FormVersion || '1')
  };
}

function formSubmit(payload) {
  var size = 0;
  try { size = JSON.stringify(payload || {}).length; } catch (err) { size = Infinity; }
  if (size > MAX_PAYLOAD_CHARS_) return { ok: false, errors: ['That response is too large to save.'] };

  var ss = getPulseSs_();
  var config = getConfig_(ss);
  if (!formOpenState_(config, new Date()).open) return { ok: false, closed: true, errors: ['This form is closed and is no longer accepting responses.'] };

  var questions = loadQuestions_(ss).questions;
  var result = validateSubmission_(questions, payload);
  if (result.errors.length) return { ok: false, errors: result.errors };

  var id = storeResponse_(ss, questions, result.values);
  log_(ss, 'form', 'response', 'ResponseId ' + id);
  return { ok: true, message: String(config.ThankYouMessage || 'Thank you!') };
}

// ===================== Admin page =====================

function adminLoad() {
  var ss = getPulseSs_();
  var me = requireAdmin_(ss);
  var config = getConfig_(ss);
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
    openState: formOpenState_(config, new Date()),
    attendeeSource: String(config.AttendeeSource || 'local'),
    filter: config.FilterColumn ? (config.FilterColumn + ' = ' + config.FilterValue) : '',
    externalDefaults: { tab: String(config.ExternalTab || ''), emailCol: String(config.EmailColumn || 'Email'), nameCol: String(config.NameColumn || '') },
    questionCount: q.questions.length,
    generalSections: sections.filter(function (s) { return s.type === 'General'; }).length,
    sessionSections: sections.filter(function (s) { return s.type === 'Session'; }).length,
    questionErrors: q.errors,
    responseCount: responses ? Math.max(0, responses.getLastRow() - 1) : 0,
    batchSize: Math.max(1, parseInt(config.SendBatchSize, 10) || 50),
    send: sendStatus_(ss, config)
  };
}

function adminSetFormOpen(open) {
  var ss = getPulseSs_();
  var me = requireAdmin_(ss);
  setConfigValue_(ss, 'FormOpen', !!open);
  log_(ss, me, open ? 'form opened' : 'form closed', '');
  return adminLoad();
}

function adminImportAttendees(sourceId, tab, emailCol, nameCol) {
  var ss = getPulseSs_();
  var me = requireAdmin_(ss);
  var config = getConfig_(ss);
  var counts = importAttendees_(ss, config, sourceId, tab, emailCol, nameCol);
  log_(ss, me, 'import attendees', 'from ' + counts.sourceLabel + ': ' + counts.added + ' added, ' + counts.alreadyThere + ' already there, ' + counts.invalid + ' invalid');
  return counts;
}

function adminSendTest() {
  var ss = getPulseSs_();
  var me = requireAdmin_(ss);
  return sendTest_(ss, getConfig_(ss), me);
}

function adminSendBatch() {
  var ss = getPulseSs_();
  var me = requireAdmin_(ss);
  return sendBatch_(ss, getConfig_(ss), me);
}
