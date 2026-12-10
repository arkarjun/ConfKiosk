/**
 * Responses.gs — checks and stores one anonymous submission.
 *
 * The browser checks answers too, but nothing from the browser is
 * trusted: every answer is checked again here against the Questions tab.
 * No email, name, code or IP address is stored.
 */

var MAX_SHORT_ = 300;
var MAX_LONG_ = 5000;

/**
 * Pure. payload = { answers: { QuestionId: value }, attended: [sectionTitle, ...] }.
 * Returns { values: { QuestionId: cellValue }, errors: [message] }.
 * Session sections not in `attended` are ignored completely, so their
 * Required flags don't apply and stray values are dropped.
 */
function validateSubmission_(questions, payload) {
  var answers = (payload && payload.answers && typeof payload.answers === 'object') ? payload.answers : {};
  var attendedList = (payload && Array.isArray(payload.attended)) ? payload.attended : [];
  var attended = {};
  attendedList.forEach(function (t) { attended[String(t)] = true; });

  var values = {};
  var errors = [];
  var answeredCount = 0;

  questions.forEach(function (q) {
    if (q.sectionType === 'Session' && !attended[q.section]) { values[q.id] = ''; return; }
    var raw = Object.prototype.hasOwnProperty.call(answers, q.id) ? answers[q.id] : '';
    var result = cleanAnswer_(q, raw);
    if (result.error) { errors.push('"' + q.text + '": ' + result.error); values[q.id] = ''; return; }
    if (result.value === '') {
      if (q.required) errors.push('"' + q.text + '" needs an answer.');
      values[q.id] = '';
      return;
    }
    answeredCount++;
    values[q.id] = result.value;
  });

  if (!errors.length && answeredCount === 0) errors.push('Please answer at least one question before sending.');
  return { values: values, errors: errors };
}

/** Pure: one raw answer → { value } (empty string = not answered) or { error }. */
function cleanAnswer_(q, raw) {
  var isEmpty = raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '') || (Array.isArray(raw) && raw.length === 0);
  if (isEmpty) return { value: '' };

  switch (q.type) {
    case 'rating5':
    case 'nps': {
      var n = Number(raw);
      var min = q.type === 'nps' ? 0 : 1;
      var max = q.type === 'nps' ? 10 : 5;
      if (!isFinite(n) || Math.floor(n) !== n || n < min || n > max) return { error: 'pick a number from ' + min + ' to ' + max + '.' };
      return { value: n };
    }
    case 'single': {
      var s = String(raw).trim();
      if (q.options.indexOf(s) === -1) return { error: 'that choice is not one of the options.' };
      return { value: s };
    }
    case 'multi': {
      var list = Array.isArray(raw) ? raw : [raw];
      var picked = [];
      for (var i = 0; i < list.length; i++) {
        var v = String(list[i]).trim();
        if (q.options.indexOf(v) === -1) return { error: 'one of the choices is not one of the options.' };
        if (picked.indexOf(v) === -1) picked.push(v);
      }
      // keep the organizer's option order, not the click order
      picked.sort(function (a, b) { return q.options.indexOf(a) - q.options.indexOf(b); });
      return { value: picked.join(' | ') };
    }
    case 'short':
    case 'long': {
      var t = String(raw).replace(/\r\n/g, '\n').trim();
      var cap = q.type === 'short' ? MAX_SHORT_ : MAX_LONG_;
      if (t.length > cap) t = t.slice(0, cap);
      return { value: t };
    }
  }
  return { error: 'unknown question type.' };
}

/**
 * Pure: works out the Responses header row after making sure every
 * active question has a column. Existing columns are never moved or
 * removed, so old responses stay readable when questions change.
 */
function mergeResponseHeaders_(existing, questionIds) {
  var headers = existing.length ? existing.slice() : ['Timestamp', 'ResponseId'];
  var have = {};
  headers.forEach(function (h) { have[String(h)] = true; });
  questionIds.forEach(function (id) { if (!have[id]) { headers.push(id); have[id] = true; } });
  return headers;
}

/** Pure: header row + values → the row to append. */
function buildResponseRow_(headers, values, timestamp, responseId) {
  return headers.map(function (h) {
    if (h === 'Timestamp') return timestamp;
    if (h === 'ResponseId') return responseId;
    return Object.prototype.hasOwnProperty.call(values, h) ? safeCell_(values[h]) : '';
  });
}

/** Appends one response under a script lock. Returns the ResponseId. */
function storeResponse_(ss, questions, values) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = ss.getSheetByName(SHEET_RESPONSES) || ensureSheet_(ss, SHEET_RESPONSES, ['Timestamp', 'ResponseId']);
    var lastCol = sheet.getLastColumn();
    var existing = lastCol > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
    while (existing.length && existing[existing.length - 1] === '') existing.pop();
    var headers = mergeResponseHeaders_(existing, questions.map(function (q) { return q.id; }));
    if (headers.length !== existing.length) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
    var responseId = Utilities.getUuid().replace(/-/g, '').slice(0, 8);
    sheet.appendRow(buildResponseRow_(headers, values, new Date(), responseId));
    return responseId;
  } finally {
    lock.releaseLock();
  }
}

if (typeof module !== 'undefined') {
  module.exports = {
    validateSubmission_: validateSubmission_, cleanAnswer_: cleanAnswer_,
    mergeResponseHeaders_: mergeResponseHeaders_, buildResponseRow_: buildResponseRow_,
    MAX_SHORT_: MAX_SHORT_, MAX_LONG_: MAX_LONG_
  };
}
