const assert = require('assert');
require('./pulse-load.js');

const toObjs = (rows) => rows.map((r) => Object.fromEntries(QUESTION_HEADERS_.map((h, i) => [h, r[i]])));
const row = (o) => Object.assign({ QuestionId: '', Section: '', SectionType: '', Speaker: '', SpeakerEmail: '', Type: '', Text: '', Options: '', Required: '', Order: '', Active: '' }, o);

module.exports = function run() {
  // Starter set is valid
  const starter = normalizeQuestions_(toObjs(STARTER_QUESTIONS_));
  assert.deepStrictEqual(starter.errors, [], 'starter questions should have no errors');
  assert.strictEqual(starter.questions.length, STARTER_QUESTIONS_.length);
  const sections = sectionsFromQuestions_(starter.questions);
  assert.deepStrictEqual(sections.map((s) => s.title), ['About the event', 'Venue and logistics', 'Keynote: Example talk title', 'Workshop: Example workshop', 'Before you go']);
  assert.deepStrictEqual(sections.map((s) => s.type), ['General', 'General', 'Session', 'Session', 'General']);
  assert.strictEqual(sections[2].speaker, 'Speaker name');
  assert.ok(!('speakerEmail' in sections[2].questions[0]), 'public sections must not carry SpeakerEmail');

  // Ordering: by Order, then sheet order; blank Order goes last
  const ord = normalizeQuestions_([
    row({ QuestionId: 'c', Text: 'C', Type: 'short' }),
    row({ QuestionId: 'b', Text: 'B', Type: 'short', Order: 20 }),
    row({ QuestionId: 'a', Text: 'A', Type: 'short', Order: 10 }),
    row({ QuestionId: 'd', Text: 'D', Type: 'short', Order: 20 })
  ]);
  assert.deepStrictEqual(ord.questions.map((q) => q.id), ['a', 'b', 'd', 'c']);

  // Inactive and blank rows are skipped silently; Active blank = active
  const act = normalizeQuestions_([row({}), row({ QuestionId: 'x', Text: 'X', Type: 'short', Active: false }), row({ QuestionId: 'y', Text: 'Y', Type: 'short' })]);
  assert.deepStrictEqual(act.questions.map((q) => q.id), ['y']);
  assert.deepStrictEqual(act.errors, []);

  // Problems are reported and the row is left out, not fatal
  const bad = normalizeQuestions_([
    row({ QuestionId: 'ok', Text: 'Fine', Type: 'rating5' }),
    row({ QuestionId: 'ok', Text: 'Dup', Type: 'rating5' }),
    row({ QuestionId: 'has space', Text: 'T', Type: 'short' }),
    row({ QuestionId: 'Timestamp', Text: 'T', Type: 'short' }),
    row({ QuestionId: 'nt', Text: 'T', Type: 'stars' }),
    row({ QuestionId: 'one', Text: 'T', Type: 'single', Options: 'Only' }),
    row({ QuestionId: '', Text: 'No id', Type: 'short' }),
    row({ QuestionId: 'notext', Text: '', Type: 'short' })
  ]);
  assert.deepStrictEqual(bad.questions.map((q) => q.id), ['ok']);
  assert.strictEqual(bad.errors.length, 7, bad.errors.join('\n'));

  // Options parsing, type case-insensitive, SectionType conflict uses first
  const mix = normalizeQuestions_([
    row({ QuestionId: 'm', Section: 'S', SectionType: 'Session', Text: 'Pick', Type: 'MULTI', Options: ' a | b |  | c ' }),
    row({ QuestionId: 'n', Section: 'S', SectionType: 'General', Text: 'More', Type: 'short' })
  ]);
  assert.deepStrictEqual(mix.questions[0].options, ['a', 'b', 'c']);
  assert.strictEqual(mix.questions[0].type, 'multi');
  assert.strictEqual(mix.questions[1].sectionType, 'Session');
  assert.strictEqual(mix.errors.length, 1);

  // Missing section → General
  const gen = normalizeQuestions_([row({ QuestionId: 'g', Text: 'G', Type: 'short' })]);
  assert.strictEqual(gen.questions[0].section, 'General');
  assert.strictEqual(gen.questions[0].sectionType, 'General');

  console.log('  questions.test.js: ok');
};
