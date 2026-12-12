const assert = require('assert');
require('./pulse-load.js');

const toObjs = (rows) => rows.map((r) => Object.fromEntries(QUESTION_HEADERS_.map((h, i) => [h, r[i]])));

module.exports = function run() {
  const qs = normalizeQuestions_(toObjs(STARTER_QUESTIONS_)).questions;

  // Required general question missing
  let r = validateSubmission_(qs, { answers: { ev_liked: 'Great' }, attended: [] });
  assert.ok(r.errors.some((e) => e.includes('Overall')), 'ev_overall is required');

  // Minimal valid: required general only, no sessions attended → session required not enforced
  r = validateSubmission_(qs, { answers: { ev_overall: 4 }, attended: [] });
  assert.deepStrictEqual(r.errors, []);
  assert.strictEqual(r.values.ev_overall, 4);
  assert.strictEqual(r.values.s1_rating, '');

  // Answers for a session not attended are dropped
  r = validateSubmission_(qs, { answers: { ev_overall: 4, s1_rating: 5, s1_comment: 'sneaky' }, attended: [] });
  assert.strictEqual(r.values.s1_rating, '');
  assert.strictEqual(r.values.s1_comment, '');

  // Attended session → its required question applies
  r = validateSubmission_(qs, { answers: { ev_overall: 4 }, attended: ['Keynote: Example talk title'] });
  assert.ok(r.errors.some((e) => e.includes('rate this session')));
  r = validateSubmission_(qs, { answers: { ev_overall: 4, s1_rating: '5' }, attended: ['Keynote: Example talk title'] });
  assert.deepStrictEqual(r.errors, []);
  assert.strictEqual(r.values.s1_rating, 5);

  // Ranges
  const q = (type, options) => ({ id: 'x', type, text: 'X', options: options || [], required: false, section: 'G', sectionType: 'General' });
  assert.ok(cleanAnswer_(q('rating5'), 0).error);
  assert.ok(cleanAnswer_(q('rating5'), 6).error);
  assert.ok(cleanAnswer_(q('rating5'), 3.5).error);
  assert.ok(cleanAnswer_(q('rating5'), 'abc').error);
  assert.strictEqual(cleanAnswer_(q('nps'), 0).value, 0);
  assert.strictEqual(cleanAnswer_(q('nps'), '10').value, 10);
  assert.ok(cleanAnswer_(q('nps'), 11).error);

  // Choices
  assert.strictEqual(cleanAnswer_(q('single', ['Yes', 'No']), ' Yes ').value, 'Yes');
  assert.ok(cleanAnswer_(q('single', ['Yes', 'No']), 'Maybe').error);
  assert.strictEqual(cleanAnswer_(q('multi', ['a', 'b', 'c']), ['c', 'a', 'a']).value, 'a | c', 'organizer order, de-duplicated');
  assert.ok(cleanAnswer_(q('multi', ['a', 'b']), ['a', 'z']).error);
  assert.strictEqual(cleanAnswer_(q('multi', ['a', 'b']), []).value, '');

  // Text caps
  assert.strictEqual(cleanAnswer_(q('short'), 'x'.repeat(1000)).value.length, MAX_SHORT_);
  assert.strictEqual(cleanAnswer_(q('long'), 'y'.repeat(9000)).value.length, MAX_LONG_);
  assert.strictEqual(cleanAnswer_(q('long'), '  a\r\nb  ').value, 'a\nb');

  // Nothing answered at all
  const opt = [q('short')];
  assert.ok(validateSubmission_(opt, { answers: {}, attended: [] }).errors[0].includes('at least one'));
  // Junk payloads don't throw
  assert.ok(validateSubmission_(opt, null).errors.length === 1);
  assert.ok(validateSubmission_(opt, { answers: 'nope', attended: 'nope' }).errors.length === 1);
  // Unknown question ids are ignored
  r = validateSubmission_(opt, { answers: { x: 'hi', evil: 'drop me' } });
  assert.deepStrictEqual(Object.keys(r.values), ['x']);

  // Header merge never moves or removes columns
  assert.deepStrictEqual(mergeResponseHeaders_([], ['a', 'b']), ['Timestamp', 'ResponseId', 'a', 'b']);
  assert.deepStrictEqual(mergeResponseHeaders_(['Timestamp', 'ResponseId', 'old', 'b'], ['a', 'b']), ['Timestamp', 'ResponseId', 'old', 'b', 'a']);

  // Row building + formula injection guard
  const ts = new Date(0);
  const rowOut = buildResponseRow_(['Timestamp', 'ResponseId', 'old', 'a', 'b'], { a: '=IMPORTXML("http://x")', b: 3 }, ts, 'abc');
  assert.deepStrictEqual(rowOut, [ts, 'abc', '', "'=IMPORTXML(\"http://x\")", 3]);
  ['+1', '-1', '@x'].forEach((v) => assert.strictEqual(safeCell_(v), "'" + v));
  assert.strictEqual(safeCell_('fine'), 'fine');
  assert.strictEqual(safeCell_(5), 5);

  console.log('  responses.test.js: ok');
};
