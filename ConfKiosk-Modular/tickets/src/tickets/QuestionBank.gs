/**
 * QuestionBank.gs - reads the Tickets_Questions tab and exposes field
 * definitions to the client, plus server-side validation - the
 * client's checks are a convenience, this is the check that actually
 * matters. Add or change a question by editing this tab; no code
 * change needed.
 *
 * Note: Pulse's own Questions.gs is a different feature (post-event
 * feedback questions) with its own tab and its own idea of "a
 * question" - see that file's own comment for the same flag the other
 * way round.
 */

function ticketsGetQuestions_(ss) {
  var rows = getSheetOrThrow_(ss, SHEET_TICKETS_QUESTIONS).getDataRange().getValues();
  var headers = rows[0];
  var questions = [];
  for (var i = 1; i < rows.length; i++) {
    if (!rows[i][0]) continue;
    var q = {};
    headers.forEach(function (h, idx) { q[h] = rows[i][idx]; });
    q.Required = String(q.Required).toUpperCase() === 'TRUE' || q.Required === true;
    questions.push(q);
  }
  questions.sort(function (a, b) { return (a.Order || 0) - (b.Order || 0); });
  return questions;
}

/** Exposed to the client so Register.html can render the form. */
function ticketsGetFormFields() {
  var ss = getKernelSs_();
  return ticketsGetQuestions_(ss).map(function (q) {
    return {
      id: q.QuestionId,
      label: q.Label,
      type: q.Type,
      required: q.Required,
      rule: q.ValidationRule,
      options: q.Options ? String(q.Options).split('|') : []
    };
  });
}

/** Validates a single answer against its question's rule. Returns null if valid, or an error string. */
function ticketsValidateAnswer_(question, value) {
  var v = (value === undefined || value === null) ? '' : String(value).trim();

  if (question.Required && !v) {
    return question.Label + ' is required.';
  }
  if (!v) return null;

  var rule = question.ValidationRule || '';
  if (rule === 'email') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return question.Label + ' must be a valid email.';
  } else if (rule.indexOf('digits:') === 0) {
    var len = Number(rule.split(':')[1]);
    var re = new RegExp('^\\d{' + len + '}$');
    if (!re.test(v)) return question.Label + ' must be exactly ' + len + ' digits.';
  } else if (rule === 'numeric') {
    if (!/^\d+$/.test(v)) return question.Label + ' must be numeric.';
  } else if (rule === 'url') {
    if (!/^https?:\/\/\S+$/.test(v)) return question.Label + ' must be a valid link.';
  }
  return null;
}

/** Validates a full answers map against all questions. Returns an array of error strings (empty = valid). */
function ticketsValidateAnswers_(ss, answers) {
  var errors = [];
  ticketsGetQuestions_(ss).forEach(function (q) {
    var err = ticketsValidateAnswer_(q, answers[q.QuestionId]);
    if (err) errors.push(err);
  });
  return errors;
}

/**
 * Admin CRUD for Tickets_Questions, added 2026-12-17 so an admin can
 * manage registration questions from the admin page instead of editing
 * the sheet tab directly. Modelled loosely on Google Forms: add,
 * edit, reorder (up/down) and delete a question; QuestionId itself is
 * immutable once created, since it is the literal Registrations column
 * name and renaming it once people have registered would silently
 * start a new, empty column (see Setup.gs's own ReadMe note on this).
 */

var TICKETS_QUESTION_TYPES_ = ['text', 'email', 'tel', 'dropdown', 'textarea'];

/**
 * Pure: null if a QuestionId is safe to use as a Registrations column,
 * else an error string explaining why. Runs the same reserved-name
 * check ticketsSetup_ runs at full-setup time (see Setup.gs), so a bad
 * QuestionId is caught here, the moment it is typed, rather than only
 * failing later at the next setup run.
 */
function ticketsValidateQuestionId_(qid) {
  if (!qid || !/^[A-Za-z0-9_\-]+$/.test(qid)) {
    return 'QuestionId may only use letters, numbers, _ and -, and cannot be blank.';
  }
  if (RESERVED_HEADERS_.indexOf(qid) !== -1) {
    return 'QuestionId "' + qid + '" is one of Registrations\' own reserved column names (' + RESERVED_HEADERS_.join(', ') + ').';
  }
  if (qid.indexOf('crtfy_') === 0) {
    return 'QuestionId "' + qid + '" collides with the "crtfy_..." pattern Certify uses for its own certificate flag columns.';
  }
  if (qid.indexOf('CheckedIn: ') === 0 || qid.indexOf('CheckedInAt: ') === 0) {
    return 'QuestionId "' + qid + '" collides with the "CheckedIn: ..."/"CheckedInAt: ..." pattern used for the per-day check-in columns.';
  }
  return null;
}

/** Admin action: every question row, in sheet order, for the admin page's editor (ticketsGetFormFields above is the public, Order-sorted, form-rendering view - this is the raw editing view). */
function ticketsAdminListQuestions() {
  var ss = getKernelSs_();
  requireAdmin_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_TICKETS_QUESTIONS);
  return allRowsByHeader_(sheet, 'QuestionId').map(function (entry) {
    var row = entry.row;
    return {
      questionId: row.QuestionId,
      label: row.Label,
      type: row.Type,
      required: String(row.Required).toUpperCase() === 'TRUE' || row.Required === true,
      validationRule: row.ValidationRule || '',
      options: row.Options || '',
      order: Number(row.Order) || 0
    };
  });
}

/** Admin action: adds a new question to the end of the list. */
function ticketsAdminAddQuestion(payload) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  var qid = String((payload && payload.questionId) || '').trim();
  var badId = ticketsValidateQuestionId_(qid);
  if (badId) return { ok: false, error: badId };

  var sheet = getSheetOrThrow_(ss, SHEET_TICKETS_QUESTIONS);
  var existing = allRowsByHeader_(sheet, 'QuestionId');
  if (existing.some(function (e) { return e.row.QuestionId === qid; })) {
    return { ok: false, error: 'A question with QuestionId "' + qid + '" already exists.' };
  }

  var label = String((payload && payload.label) || '').trim();
  if (!label) return { ok: false, error: 'Label is required.' };
  var type = String((payload && payload.type) || 'text').trim();
  if (TICKETS_QUESTION_TYPES_.indexOf(type) === -1) {
    return { ok: false, error: 'Unknown question type "' + type + '".' };
  }
  var options = String((payload && payload.options) || '').trim();
  if (type === 'dropdown' && ticketsOptionCount_(options) < 2) {
    return { ok: false, error: 'A dropdown question needs at least two options separated by |.' };
  }

  var maxOrder = existing.reduce(function (m, e) { var n = Number(e.row.Order); return isNaN(n) ? m : Math.max(m, n); }, 0);
  appendRowByHeader_(sheet, {
    QuestionId: qid, Label: label, Type: type, Required: !!(payload && payload.required),
    ValidationRule: String((payload && payload.validationRule) || ''), Options: options, Order: maxOrder + 10
  }, 'QuestionId');
  log_(ss, 'tickets', email, 'question_added', qid);
  return { ok: true };
}

/** Admin action: edits an existing question's Label/Type/Required/ValidationRule/Options. QuestionId is not editable here - see this file's header comment on why. */
function ticketsAdminUpdateQuestion(questionId, payload) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_TICKETS_QUESTIONS);
  var found = findRowByHeader_(sheet, 'QuestionId', questionId);
  if (!found) return { ok: false, error: 'Question not found.' };

  var label = String((payload && payload.label) || '').trim();
  if (!label) return { ok: false, error: 'Label is required.' };
  var type = String((payload && payload.type) || 'text').trim();
  if (TICKETS_QUESTION_TYPES_.indexOf(type) === -1) {
    return { ok: false, error: 'Unknown question type "' + type + '".' };
  }
  var options = String((payload && payload.options) || '').trim();
  if (type === 'dropdown' && ticketsOptionCount_(options) < 2) {
    return { ok: false, error: 'A dropdown question needs at least two options separated by |.' };
  }

  setRowByHeader_(sheet, found.rowNumber, {
    Label: label, Type: type, Required: !!(payload && payload.required),
    ValidationRule: String((payload && payload.validationRule) || ''), Options: options
  });
  log_(ss, 'tickets', email, 'question_updated', questionId);
  return { ok: true };
}

/**
 * Admin action: removes a question entirely. Safe at any time - the
 * Registrations column it already built (if any) is never removed by
 * ensureColumns_ (see Setup.gs), so past answers already collected
 * under it are untouched; new registrants simply stop being asked.
 */
function ticketsAdminDeleteQuestion(questionId) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_TICKETS_QUESTIONS);
  var found = findRowByHeader_(sheet, 'QuestionId', questionId);
  if (!found) return { ok: false, error: 'Question not found.' };
  sheet.deleteRow(found.rowNumber);
  log_(ss, 'tickets', email, 'question_deleted', questionId);
  return { ok: true };
}

/** Admin action: moves one question up or down, by swapping its Order with the adjacent question's. A no-op, successfully, if already at that end. */
function ticketsAdminMoveQuestion(questionId, direction) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  var sheet = getSheetOrThrow_(ss, SHEET_TICKETS_QUESTIONS);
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
  log_(ss, 'tickets', email, 'question_reordered', questionId + ' <-> ' + b.row.QuestionId);
  return { ok: true };
}

/** Pure: how many non-blank | separated options a string holds. */
function ticketsOptionCount_(options) {
  return String(options || '').split('|').map(function (s) { return s.trim(); }).filter(function (s) { return s; }).length;
}

if (typeof module !== 'undefined') {
  module.exports = { ticketsValidateAnswer_: ticketsValidateAnswer_ };
}
