/**
 * Reads the Questions tab and exposes field definitions to the client,
 * plus server-side validation — the client's checks are a convenience,
 * this is the check that actually matters. Add or change a question by
 * editing this tab; no code change needed.
 */

function getQuestions_() {
  var rows = getTab_(TABS.QUESTIONS).getDataRange().getValues();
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
function getFormFields() {
  return getQuestions_().map(function (q) {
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
function validateAnswer_(question, value) {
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
function validateAnswers_(answers) {
  var errors = [];
  getQuestions_().forEach(function (q) {
    var err = validateAnswer_(q, answers[q.QuestionId]);
    if (err) errors.push(err);
  });
  return errors;
}
