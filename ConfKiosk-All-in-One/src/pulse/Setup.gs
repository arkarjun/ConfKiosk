/**
 * Setup.gs - pulseSetup_(ss), called by the kernel's setupEverything()
 * (see ../kernel/Setup.gs), and pulseReadmeRows_(), called by the
 * kernel's writeReadMe_ (see ../kernel/ReadMe.gs). Safe to run again:
 * never overwrites a row an organiser has already filled in.
 *
 * Pulse's own Config/Admins/Log tabs, and its own ReadMe-writing and
 * owner-only setup gate, are gone - the kernel owns all of that now
 * (see ../../docs/ARCHITECTURE.md).
 */

/** Starter questions: a few general sections and two example sessions. Mirrors templates/starter_questions.csv. */
var STARTER_QUESTIONS_ = [
  // QuestionId, Section, SectionType, Speaker, SpeakerEmail, Type, Text, Options, Required, Order, Active
  ['ev_overall', 'About the event', 'General', '', '', 'rating5', 'Overall, how would you rate the event?', '', true, 10, true],
  ['ev_recommend', 'About the event', 'General', '', '', 'nps', 'How likely are you to recommend this event to a friend or colleague?', '', false, 20, true],
  ['ev_liked', 'About the event', 'General', '', '', 'long', 'What did you like most?', '', false, 30, true],
  ['ev_improve', 'About the event', 'General', '', '', 'long', 'What should we do differently next time?', '', false, 40, true],
  ['ev_heard', 'About the event', 'General', '', '', 'single', 'How did you hear about the event?', 'Friend or colleague | Social media | Mailing list | Other', false, 50, true],
  ['ev_venue', 'Venue and logistics', 'General', '', '', 'rating5', 'How was the venue?', '', false, 60, true],
  ['ev_food', 'Venue and logistics', 'General', '', '', 'rating5', 'How was the food?', '', false, 70, true],
  ['s1_rating', 'Keynote: Example talk title', 'Session', 'Speaker name', '', 'rating5', 'How would you rate this session?', '', true, 100, true],
  ['s1_comment', 'Keynote: Example talk title', 'Session', 'Speaker name', '', 'long', 'Anything you would like to tell the speaker?', '', false, 110, true],
  ['s2_rating', 'Workshop: Example workshop', 'Session', 'Facilitator name', '', 'rating5', 'How would you rate this workshop?', '', true, 200, true],
  ['s2_use', 'Workshop: Example workshop', 'Session', 'Facilitator name', '', 'single', 'Will you use what you learned?', 'Yes | Maybe | No', false, 210, true],
  ['s2_comment', 'Workshop: Example workshop', 'Session', 'Facilitator name', '', 'long', 'What would have made it more useful?', '', false, 220, true],
  ['ev_topics', 'Before you go', 'General', '', '', 'multi', 'Which topics would you like to see next time?', 'Hands-on workshops | Case studies | Panel discussions | Lightning talks', false, 900, true],
  ['ev_other', 'Before you go', 'General', '', '', 'long', 'Anything else you would like to tell us?', '', false, 910, true]
];

function pulseSetup_(ss) {
  ensureSheet_(ss, SHEET_QUESTIONS, QUESTION_HEADERS_);
  ensureSheet_(ss, SHEET_RESPONSES, ['Timestamp', 'ResponseId']);
  ensureSheet_(ss, SHEET_ATTENDEES, [LOCAL_EMAIL_COL_, LOCAL_NAME_COL_]);
  var outbox = ensureSheet_(ss, SHEET_OUTBOX, OUTBOX_HEADERS_);

  seedPulseConfig_(ss);

  var questions = ss.getSheetByName(SHEET_QUESTIONS);
  if (questions.getLastRow() < 2) {
    questions.getRange(2, 1, STARTER_QUESTIONS_.length, QUESTION_HEADERS_.length).setValues(STARTER_QUESTIONS_);
  }
  addQuestionDropdowns_(questions);

  applyModuleTabColors_(ss, 'pulse', [SHEET_QUESTIONS, SHEET_RESPONSES, SHEET_ATTENDEES, SHEET_OUTBOX]);
}

/** Adds any pulse.* Config keys that are missing. Existing values are left alone. */
function seedPulseConfig_(ss) {
  var raw = getConfigMap_(ss);
  var rows = {};
  PULSE_CONFIG_KEYS_.forEach(function (k) {
    if (raw['pulse.' + k[0]] === undefined) rows['pulse.' + k[0]] = k[1];
  });
  if (Object.keys(rows).length) setConfigValues_(ss, rows);
}

function addQuestionDropdowns_(sheet) {
  var rows = 500;
  var col = function (name) { return QUESTION_HEADERS_.indexOf(name) + 1; };
  var list = function (vals) { return SpreadsheetApp.newDataValidation().requireValueInList(vals, true).setAllowInvalid(true).build(); }; // warn, don't block; the script checks again
  sheet.getRange(2, col('SectionType'), rows, 1).setDataValidation(list(['General', 'Session']));
  sheet.getRange(2, col('Type'), rows, 1).setDataValidation(list(Object.keys(QUESTION_TYPES_)));
  sheet.getRange(2, col('Required'), rows, 1).setDataValidation(list(['TRUE', 'FALSE']));
  sheet.getRange(2, col('Active'), rows, 1).setDataValidation(list(['TRUE', 'FALSE']));
}

function pulseReadmeRows_() {
  var rows = [];
  PULSE_CONFIG_KEYS_.forEach(function (k) { rows.push(['Config', 'pulse.' + k[0], k[2]]); });
  rows = rows.concat([
    ['Pulse_Questions', '', 'The whole feedback form. One row per question. Change, add or remove rows freely.'],
    ['Pulse_Questions', 'QuestionId', 'Short unique key (letters, numbers, _ or -). It becomes the column name in Responses, so do not rename it once responses arrive.'],
    ['Pulse_Questions', 'Section', 'Questions with the same Section appear together, in the order of their first appearance.'],
    ['Pulse_Questions', 'SectionType', 'General = always shown. Session = shown after the attendee ticks "I attended this session".'],
    ['Pulse_Questions', 'Speaker', 'Session sections only, optional. Shown under the section title.'],
    ['Pulse_Questions', 'SpeakerEmail', 'Optional. Not used yet; kept for sending results to speakers later.'],
    ['Pulse_Questions', 'Type', 'rating5 (1 to 5), nps (0 to 10), single (pick one), multi (pick any), short (one line), long (paragraph).'],
    ['Pulse_Questions', 'Text', 'The question as attendees see it.'],
    ['Pulse_Questions', 'Options', 'single and multi only: choices separated by |, for example  Yes | Maybe | No'],
    ['Pulse_Questions', 'Required', 'TRUE = must be answered. In a Session section, only if the attendee says they attended.'],
    ['Pulse_Questions', 'Order', 'Numbers that sort the whole form. Leave gaps (10, 20, 30) so you can insert later.'],
    ['Pulse_Questions', 'Active', 'FALSE hides a question without deleting it or its past answers. Blank counts as TRUE.'],
    ['Responses', 'Timestamp, ResponseId, one column per QuestionId', 'One row per submission. Skipped session sections are blank. Columns are added automatically when you add questions and are never removed.'],
    ['Attendees', 'Email, Name (+ filter column)', 'Used only when pulse.AttendeeSource is "local": the people who get the feedback email. Paste rows here or use Import on the admin page.'],
    ['Outbox', 'Email, SentAt, Status', 'Who has been sent the feedback link, so a send can resume without emailing anyone twice. Not linked to Responses.']
  ]);
  return rows;
}

if (typeof module !== 'undefined') {
  module.exports = { STARTER_QUESTIONS_: STARTER_QUESTIONS_ };
}
