/**
 * Setup.gs — run setupPulse() once from the script editor.
 *
 * Creates the Pulse Sheet (or reuses the one already recorded in Script
 * Properties), adds any missing tabs, seeds starter Config, Admins and
 * Questions, and regenerates the ReadMe tab. Safe to run again: it
 * never overwrites rows the organizer has already filled in.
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

function setupPulse() {
  var props = PropertiesService.getScriptProperties();
  var ss = null;
  var id = props.getProperty(PROP_SHEET_ID);
  if (id) {
    try { ss = SpreadsheetApp.openById(id); } catch (err) { ss = null; }
  }
  var created = false;
  if (!ss) {
    ss = SpreadsheetApp.create('Pulse - Event feedback');
    props.setProperty(PROP_SHEET_ID, ss.getId());
    created = true;
  }

  var readme = ensureSheet_(ss, SHEET_README, null);
  var config = ensureSheet_(ss, SHEET_CONFIG, ['Key', 'Value', 'Notes']);
  var admins = ensureSheet_(ss, SHEET_ADMINS, ['Email']);
  var questions = ensureSheet_(ss, SHEET_QUESTIONS, QUESTION_HEADERS_);
  ensureSheet_(ss, SHEET_RESPONSES, ['Timestamp', 'ResponseId']);
  ensureSheet_(ss, SHEET_ATTENDEES, [LOCAL_EMAIL_COL_, LOCAL_NAME_COL_]);
  ensureSheet_(ss, SHEET_OUTBOX, OUTBOX_HEADERS_);
  ensureSheet_(ss, SHEET_LOG, ['Timestamp', 'Actor', 'Action', 'Detail']);

  seedConfig_(config);
  if (admins.getLastRow() < 2) {
    var me = Session.getEffectiveUser().getEmail();
    if (me) admins.appendRow([me]);
  }
  if (questions.getLastRow() < 2) {
    questions.getRange(2, 1, STARTER_QUESTIONS_.length, QUESTION_HEADERS_.length).setValues(STARTER_QUESTIONS_);
  }
  addQuestionDropdowns_(questions);
  writeReadMe_(readme);

  // A new spreadsheet starts with an empty "Sheet1"; remove it.
  var stray = ss.getSheetByName('Sheet1');
  if (stray && stray.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(stray);
  ss.setActiveSheet(readme);
  ss.moveActiveSheet(1);

  log_(ss, Session.getEffectiveUser().getEmail(), created ? 'setup (new sheet)' : 'setup (re-run)', ss.getUrl());
  Logger.log('Pulse Sheet: ' + ss.getUrl());
  return ss.getUrl();
}

/**
 * Starts over with a brand-new Sheet (for a new event, or after copying
 * someone else's Pulse project). The old Sheet is not deleted or
 * changed; Pulse just stops using it.
 */
function setupPulseNewSheet() {
  PropertiesService.getScriptProperties().deleteProperty(PROP_SHEET_ID);
  return setupPulse();
}

/** Adds any Config keys that are missing. Existing values are left alone. */
function seedConfig_(sheet) {
  var values = sheet.getDataRange().getValues();
  var have = {};
  for (var i = 1; i < values.length; i++) have[(values[i][0] || '').toString().trim()] = true;
  var missing = CONFIG_KEYS_.filter(function (k) { return !have[k[0]]; });
  if (missing.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, missing.length, 3).setValues(missing);
  }
  sheet.setColumnWidth(1, 160);
  sheet.setColumnWidth(2, 320);
  sheet.setColumnWidth(3, 480);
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

function writeReadMe_(sheet) {
  var rows = [
    ['Pulse: event feedback', '', 'This Sheet is managed by the Pulse script. Responses are anonymous: no name, email or code is stored with them.'],
    ['', '', ''],
    ['Tab', 'Column / key', 'What it is'],
    ['ReadMe', '', 'This page. Rewritten each time setupPulse runs, so don\'t keep notes here.'],
    ['Config', 'Key / Value / Notes', 'Settings. Change the Value column only. Each key is explained below.']
  ];
  CONFIG_KEYS_.forEach(function (k) { rows.push(['Config', k[0], k[2]]); });
  rows = rows.concat([
    ['Admins', 'Email', 'Google accounts that may open the admin page. The Sheet owner always can.'],
    ['Questions', '', 'The whole form. One row per question. Change, add or remove rows freely.'],
    ['Questions', 'QuestionId', 'Short unique key (letters, numbers, _ or -). It becomes the column name in Responses, so don\'t rename it once responses arrive.'],
    ['Questions', 'Section', 'Questions with the same Section appear together, in the order of their first appearance.'],
    ['Questions', 'SectionType', 'General = always shown. Session = shown after the attendee ticks "I attended this session".'],
    ['Questions', 'Speaker', 'Session sections only, optional. Shown under the section title.'],
    ['Questions', 'SpeakerEmail', 'Optional. Not used yet; kept for sending results to speakers later.'],
    ['Questions', 'Type', 'rating5 (1 to 5), nps (0 to 10), single (pick one), multi (pick any), short (one line), long (paragraph).'],
    ['Questions', 'Text', 'The question as attendees see it.'],
    ['Questions', 'Options', 'single and multi only: choices separated by |, for example  Yes | Maybe | No'],
    ['Questions', 'Required', 'TRUE = must be answered. In a Session section, only if the attendee says they attended.'],
    ['Questions', 'Order', 'Numbers that sort the whole form. Leave gaps (10, 20, 30) so you can insert later.'],
    ['Questions', 'Active', 'FALSE hides a question without deleting it or its past answers. Blank counts as TRUE.'],
    ['Responses', 'Timestamp, ResponseId, one column per QuestionId', 'One row per submission. Skipped session sections are blank. Columns are added automatically when you add questions and are never removed.'],
    ['Attendees', 'Email, Name (+ filter column)', 'Used only when AttendeeSource is "local": the people who get the feedback email. Paste rows here or use Import on the admin page.'],
    ['Outbox', 'Email, SentAt, Status', 'Who has been sent the feedback link, so a send can resume without emailing anyone twice. Not linked to Responses.'],
    ['Log', 'Timestamp, Actor, Action, Detail', 'What Pulse did and who did it. Append-only; don\'t edit.']
  ]);
  sheet.clear();
  sheet.getRange(1, 1, rows.length, 3).setValues(rows);
  sheet.getRange(1, 1).setFontWeight('bold').setFontSize(14);
  sheet.getRange(3, 1, 1, 3).setFontWeight('bold');
  sheet.setColumnWidth(1, 120);
  sheet.setColumnWidth(2, 260);
  sheet.setColumnWidth(3, 620);
  sheet.getRange(1, 3, rows.length, 1).setWrap(true);
}

if (typeof module !== 'undefined') {
  module.exports = { STARTER_QUESTIONS_: STARTER_QUESTIONS_ };
}
