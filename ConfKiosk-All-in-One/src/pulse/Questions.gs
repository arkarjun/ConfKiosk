/**
 * Questions.gs - the form is built entirely from the Questions tab.
 *
 * One row per question. General and session questions live side by
 * side; Section groups them and SectionType says whether a section is a
 * General one (always shown) or a Session one (attendees tick "I attended
 * this session" to answer it).
 *
 * Note: Tickets' own QuestionBank.gs (registration-form questions for
 * ticket buyers) is a different feature with its own tab and its own
 * idea of "a question" - if a name here ever collides with something
 * Tickets defines once Tickets is ported in (Task 6 in the project
 * doc), that is the file to check first.
 */

var QUESTION_HEADERS_ = ['QuestionId', 'Section', 'SectionType', 'Speaker', 'SpeakerEmail', 'Type', 'Text', 'Options', 'Required', 'Order', 'Active'];

var QUESTION_TYPES_ = {
  rating5: 'Rating 1 to 5',
  nps: 'Score 0 to 10',
  single: 'Pick one (from Options)',
  multi: 'Pick any (from Options)',
  short: 'Short text',
  long: 'Long text'
};

var RESERVED_IDS_ = ['timestamp', 'responseid'];

function loadQuestions_(ss) {
  var sheet = getSheetOrThrow_(ss, SHEET_QUESTIONS);
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 1 || lastCol < 1) return { questions: [], errors: ['The Questions tab is empty.'] };
  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  return normalizeQuestions_(rowsAsObjects_(values[0], values.slice(1)));
}

function splitOptions_(v) {
  return (v === null || v === undefined ? '' : v.toString())
    .split('|')
    .map(function (s) { return s.trim(); })
    .filter(function (s) { return s !== ''; });
}

/**
 * Pure: Questions rows (as objects keyed by header) -> active, ordered,
 * validated questions plus a list of problems for the admin page.
 * Rows with a problem are left off the form rather than breaking it.
 */
function normalizeQuestions_(rows) {
  var errors = [];
  var seen = {};
  var sectionTypes = {};
  var out = [];

  rows.forEach(function (r, i) {
    var rowNum = i + 2; // sheet row number, for messages
    var id = (r.QuestionId === undefined || r.QuestionId === null ? '' : r.QuestionId).toString().trim();
    var text = (r.Text === undefined || r.Text === null ? '' : r.Text).toString().trim();
    if (!id && !text) return; // blank row
    if (r.Active !== undefined && r.Active !== '' && !parseBool_(r.Active)) return;

    if (!id) { errors.push('Row ' + rowNum + ': QuestionId is empty.'); return; }
    if (!/^[A-Za-z0-9_\-]+$/.test(id)) { errors.push('Row ' + rowNum + ': QuestionId "' + id + '" may only use letters, numbers, _ and -.'); return; }
    if (RESERVED_IDS_.indexOf(id.toLowerCase()) !== -1) { errors.push('Row ' + rowNum + ': QuestionId "' + id + '" is reserved.'); return; }
    if (seen[id.toLowerCase()]) { errors.push('Row ' + rowNum + ': QuestionId "' + id + '" is used more than once.'); return; }
    if (!text) { errors.push('Row ' + rowNum + ' (' + id + '): Text is empty.'); return; }

    var type = (r.Type || '').toString().trim().toLowerCase();
    if (!QUESTION_TYPES_[type]) { errors.push('Row ' + rowNum + ' (' + id + '): unknown Type "' + r.Type + '". Use one of: ' + Object.keys(QUESTION_TYPES_).join(', ') + '.'); return; }

    var options = splitOptions_(r.Options);
    if ((type === 'single' || type === 'multi') && options.length < 2) {
      errors.push('Row ' + rowNum + ' (' + id + '): a "' + type + '" question needs at least two Options separated by |.'); return;
    }

    var section = (r.Section || '').toString().trim() || 'General';
    var st = (r.SectionType || '').toString().trim().toLowerCase() === 'session' ? 'Session' : 'General';
    if (sectionTypes[section] && sectionTypes[section] !== st) {
      errors.push('Row ' + rowNum + ' (' + id + '): section "' + section + '" is marked both General and Session; using ' + sectionTypes[section] + '.');
      st = sectionTypes[section];
    }
    sectionTypes[section] = st;

    var orderNum = Number(r.Order);
    seen[id.toLowerCase()] = true;
    out.push({
      id: id,
      section: section,
      sectionType: st,
      speaker: (r.Speaker || '').toString().trim(),
      speakerEmail: (r.SpeakerEmail || '').toString().trim(),
      type: type,
      text: text,
      options: (type === 'single' || type === 'multi') ? options : [],
      required: parseBool_(r.Required),
      order: (r.Order === '' || r.Order === undefined || r.Order === null || isNaN(orderNum)) ? Infinity : orderNum,
      sheetIndex: i
    });
  });

  out.sort(function (a, b) {
    if (a.order !== b.order) return a.order < b.order ? -1 : 1;
    return a.sheetIndex - b.sheetIndex;
  });
  return { questions: out, errors: errors };
}

/**
 * Pure: ordered questions -> sections in first-appearance order, with only
 * the fields the public form needs (no SpeakerEmail).
 */
function sectionsFromQuestions_(questions) {
  var sections = [];
  var byName = {};
  questions.forEach(function (q) {
    var s = byName[q.section];
    if (!s) {
      s = { key: 's' + (sections.length + 1), title: q.section, type: q.sectionType, speaker: '', questions: [] };
      byName[q.section] = s;
      sections.push(s);
    }
    if (!s.speaker && q.speaker) s.speaker = q.speaker;
    s.questions.push({ id: q.id, type: q.type, text: q.text, options: q.options, required: q.required });
  });
  return sections;
}

if (typeof module !== 'undefined') {
  module.exports = {
    QUESTION_HEADERS_: QUESTION_HEADERS_, QUESTION_TYPES_: QUESTION_TYPES_,
    normalizeQuestions_: normalizeQuestions_, sectionsFromQuestions_: sectionsFromQuestions_, splitOptions_: splitOptions_
  };
}
