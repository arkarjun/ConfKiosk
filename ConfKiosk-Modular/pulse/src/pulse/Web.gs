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

// ===================== Questions (admin) =====================
//
// Admin CRUD for the Pulse_Questions tab, added 2026-12-17 so an admin
// can manage feedback questions from the admin page instead of editing
// the sheet tab directly. Modelled loosely on Google Forms: add, edit,
// reorder (up/down), deactivate/reactivate and delete a question.
// QuestionId itself is immutable once created, since it is the literal
// Responses column name and renaming it once responses arrive would
// silently start a new, empty column (see Setup.gs's own ReadMe note).
// Unlike Tickets, Pulse already has a first-class Active flag (a
// question can be hidden from the live form without losing its past
// answers), so deactivate/reactivate is offered as a separate, softer
// action from outright delete.

/** Admin action: every question row, in sheet order, raw - including inactive rows and anything loadQuestions_ would reject, so the admin can actually see and fix a broken row. */
function pulseAdminListQuestions() {
  var ss = getKernelSs_();
  requireAdmin_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_QUESTIONS);
  return allRowsByHeader_(sheet, 'QuestionId').map(function (entry) {
    var row = entry.row;
    return {
      questionId: row.QuestionId,
      section: row.Section || '',
      sectionType: (String(row.SectionType || '').trim().toLowerCase() === 'session') ? 'Session' : 'General',
      speaker: row.Speaker || '',
      speakerEmail: row.SpeakerEmail || '',
      type: row.Type || '',
      text: row.Text || '',
      options: row.Options || '',
      required: parseBool_(row.Required),
      order: Number(row.Order) || 0,
      active: row.Active === '' || row.Active === undefined || row.Active === null ? true : parseBool_(row.Active)
    };
  });
}

/** Pure: a payload's Type/Text/Options, validated the same way normalizeQuestions_ validates a live row - returns an error string, or null if the payload is fine to save. */
function pulseValidateQuestionPayload_(payload) {
  var type = String((payload && payload.type) || '').trim().toLowerCase();
  if (!QUESTION_TYPES_[type]) {
    return 'Unknown question type "' + ((payload && payload.type) || '') + '". Use one of: ' + Object.keys(QUESTION_TYPES_).join(', ') + '.';
  }
  var text = String((payload && payload.text) || '').trim();
  if (!text) return 'Question text is required.';
  if (type === 'single' || type === 'multi') {
    if (splitOptions_(payload && payload.options).length < 2) {
      return 'A "' + type + '" question needs at least two options separated by |.';
    }
  }
  return null;
}

/** Admin action: adds a new question to the end of the list. */
function pulseAdminAddQuestion(payload) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  var qid = String((payload && payload.questionId) || '').trim();
  if (!qid || !/^[A-Za-z0-9_\-]+$/.test(qid)) {
    return { ok: false, error: 'QuestionId may only use letters, numbers, _ and -, and cannot be blank.' };
  }
  if (RESERVED_IDS_.indexOf(qid.toLowerCase()) !== -1) {
    return { ok: false, error: 'QuestionId "' + qid + '" is reserved.' };
  }

  var sheet = getSheetOrThrow_(ss, SHEET_QUESTIONS);
  var existing = allRowsByHeader_(sheet, 'QuestionId');
  if (existing.some(function (e) { return String(e.row.QuestionId).toLowerCase() === qid.toLowerCase(); })) {
    return { ok: false, error: 'A question with QuestionId "' + qid + '" already exists.' };
  }

  var badPayload = pulseValidateQuestionPayload_(payload);
  if (badPayload) return { ok: false, error: badPayload };

  var sectionType = (payload && String(payload.sectionType || '').trim().toLowerCase() === 'session') ? 'Session' : 'General';
  var maxOrder = existing.reduce(function (m, e) { var n = Number(e.row.Order); return isNaN(n) ? m : Math.max(m, n); }, 0);
  appendRowByHeader_(sheet, {
    QuestionId: qid,
    Section: String((payload && payload.section) || '').trim() || 'General',
    SectionType: sectionType,
    Speaker: sectionType === 'Session' ? String((payload && payload.speaker) || '').trim() : '',
    SpeakerEmail: sectionType === 'Session' ? String((payload && payload.speakerEmail) || '').trim() : '',
    Type: String((payload && payload.type) || '').trim().toLowerCase(),
    Text: String((payload && payload.text) || '').trim(),
    Options: String((payload && payload.options) || '').trim(),
    Required: !!(payload && payload.required),
    Order: maxOrder + 10,
    Active: true
  }, 'QuestionId');
  log_(ss, 'pulse', email, 'question_added', qid);
  return { ok: true };
}

/** Admin action: edits an existing question's fields. QuestionId is not editable here - see this section's header comment on why. */
function pulseAdminUpdateQuestion(questionId, payload) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_QUESTIONS);
  var found = findRowByHeader_(sheet, 'QuestionId', questionId);
  if (!found) return { ok: false, error: 'Question not found.' };

  var badPayload = pulseValidateQuestionPayload_(payload);
  if (badPayload) return { ok: false, error: badPayload };

  var sectionType = (payload && String(payload.sectionType || '').trim().toLowerCase() === 'session') ? 'Session' : 'General';
  setRowByHeader_(sheet, found.rowNumber, {
    Section: String((payload && payload.section) || '').trim() || 'General',
    SectionType: sectionType,
    Speaker: sectionType === 'Session' ? String((payload && payload.speaker) || '').trim() : '',
    SpeakerEmail: sectionType === 'Session' ? String((payload && payload.speakerEmail) || '').trim() : '',
    Type: String((payload && payload.type) || '').trim().toLowerCase(),
    Text: String((payload && payload.text) || '').trim(),
    Options: String((payload && payload.options) || '').trim(),
    Required: !!(payload && payload.required)
  });
  log_(ss, 'pulse', email, 'question_updated', questionId);
  return { ok: true };
}

/** Admin action: hides or shows a question on the live form without touching its past answers - Pulse's own existing Active flag (see Questions.gs), just exposed here as a button. */
function pulseAdminSetQuestionActive(questionId, active) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_QUESTIONS);
  var found = findRowByHeader_(sheet, 'QuestionId', questionId);
  if (!found) return { ok: false, error: 'Question not found.' };
  setRowByHeader_(sheet, found.rowNumber, { Active: !!active });
  log_(ss, 'pulse', email, active ? 'question_activated' : 'question_deactivated', questionId);
  return { ok: true };
}

/**
 * Admin action: removes a question entirely (stronger than deactivating
 * above). Safe at any time - the Responses column it already built (if
 * any) is never removed (see Setup.gs's ReadMe note: "added
 * automatically... and never removed"), so past answers already
 * collected under it are untouched.
 */
function pulseAdminDeleteQuestion(questionId) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_QUESTIONS);
  var found = findRowByHeader_(sheet, 'QuestionId', questionId);
  if (!found) return { ok: false, error: 'Question not found.' };
  sheet.deleteRow(found.rowNumber);
  log_(ss, 'pulse', email, 'question_deleted', questionId);
  return { ok: true };
}

/** Admin action: moves one question up or down, by swapping its Order with the adjacent question's. A no-op, successfully, if already at that end. */
function pulseAdminMoveQuestion(questionId, direction) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_QUESTIONS);
  var rows = allRowsByHeader_(sheet, 'QuestionId').sort(function (a, b) {
    return (Number(a.row.Order) || 0) - (Number(b.row.Order) || 0);
  });
  var idx = -1;
  for (var i = 0; i < rows.length; i++) { if (rows[i].row.QuestionId === questionId) { idx = i; break; } }
  if (idx === -1) return { ok: false, error: 'Question not found.' };
  var swapWith = direction === 'up' ? idx - 1 : idx + 1;
  if (swapWith < 0 || swapWith >= rows.length) return { ok: true };
  var a = rows[idx], b = rows[swapWith];
  var orderA = Number(a.row.Order) || 0, orderB = Number(b.row.Order) || 0;
  setRowByHeader_(sheet, a.rowNumber, { Order: orderB });
  setRowByHeader_(sheet, b.rowNumber, { Order: orderA });
  log_(ss, 'pulse', email, 'question_reordered', questionId + ' <-> ' + b.row.QuestionId);
  return { ok: true };
}
