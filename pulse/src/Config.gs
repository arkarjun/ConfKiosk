/**
 * Config.gs — organizer-editable settings, stored in the Config tab
 * (columns: Key, Value, Notes). Nothing event-specific is hardcoded.
 */

/** Every Config key Pulse understands, with its starting value and a plain-language note. */
var CONFIG_KEYS_ = [
  ['EventName', 'My Event 2026', 'Event name. Shown on the form; use {{EventName}} in email text.'],
  ['FormTitle', 'Tell us how it went', 'Heading at the top of the feedback form.'],
  ['FormIntro', 'It takes about 3 minutes. Your answers are anonymous: we do not record your name or email.', 'Text under the heading.'],
  ['FormOpen', true, 'TRUE to accept responses, FALSE to show a "closed" message. Also switchable from the admin page.'],
  ['CloseAt', '', 'Optional. A date and time after which the form closes by itself. Leave blank for no automatic close.'],
  ['ThankYouMessage', 'Thank you! Your feedback helps us make the next one better.', 'Shown after someone submits.'],
  ['FormVersion', 1, 'Change this number to reset the "already submitted" check in browsers (for example, when reusing Pulse for a new event).'],
  ['AttendeeSource', 'local', '"local" = the Attendees tab in this Sheet. "external" = read another Sheet directly (for example, Tickets\' Registrations).'],
  ['ExternalSheetId', '', 'external only: the ID of the other Sheet (the long part of its URL between /d/ and /edit).'],
  ['ExternalTab', 'Registrations', 'external only: the tab to read in that Sheet.'],
  ['EmailColumn', 'Email', 'external only: header of the email column in that tab. (The local Attendees tab always uses "Email".)'],
  ['NameColumn', 'Name', 'external only: header of the name column, for {{Name}}. Optional. (The local tab always uses "Name".)'],
  ['FilterColumn', '', 'Optional, both sources: only email people whose row has FilterValue in this column (for example CheckedIn).'],
  ['FilterValue', 'TRUE', 'The value FilterColumn must have. Not case-sensitive.'],
  ['EmailSubject', 'Your feedback on {{EventName}}', 'Subject of the feedback email. Tokens: {{Name}}, {{EventName}}, {{FormLink}}.'],
  ['EmailBody', 'Hi {{Name}},\n\nThank you for coming to {{EventName}}. We would love to hear what worked and what didn\'t. The form takes about 3 minutes and is anonymous:\n\n{{FormLink}}\n\nThank you!', 'Body of the feedback email (plain text). Same tokens as the subject.'],
  ['EmailFromName', '', 'Sender name shown in the inbox. Blank = your Google account name.'],
  ['ReplyToEmail', '', 'Optional reply-to address.'],
  ['FormUrl', '', 'The public form web app URL (the "Anyone" deployment). Used as {{FormLink}}. Required before sending emails.'],
  ['SendBatchSize', 50, 'Most emails sent per click of "Send to remaining", to stay inside Gmail\'s daily limit.']
];

/** Config keys the public form is allowed to see. Nothing else leaves the server unauthenticated. */
var PUBLIC_CONFIG_KEYS_ = ['EventName', 'FormTitle', 'FormIntro', 'ThankYouMessage', 'FormVersion'];

function getConfig_(ss) {
  var sheet = getSheetOrThrow_(ss, SHEET_CONFIG);
  var values = sheet.getDataRange().getValues();
  return configFromRows_(values.slice(1));
}

/** Pure: Key/Value rows → object, with defaults filled in for missing keys. */
function configFromRows_(rows) {
  var config = {};
  CONFIG_KEYS_.forEach(function (k) { config[k[0]] = k[1]; });
  rows.forEach(function (row) {
    var key = (row[0] || '').toString().trim();
    if (key) config[key] = row[1];
  });
  return config;
}

function setConfigValue_(ss, key, value) {
  var sheet = getSheetOrThrow_(ss, SHEET_CONFIG);
  var values = sheet.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if ((values[i][0] || '').toString().trim() === key) {
      sheet.getRange(i + 1, 2).setValue(value);
      return;
    }
  }
  sheet.appendRow([key, value, '']);
}

/** Pure: replaces {{Token}} with vars.Token. Unknown tokens are left as they are, so typos are visible. */
function fillTemplate_(text, vars) {
  return (text === null || text === undefined ? '' : text.toString()).replace(/\{\{\s*(\w+)\s*\}\}/g, function (m, key) {
    return Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : m;
  });
}

/** Pure: TRUE/true/"yes"/1 → true. */
function parseBool_(v) {
  if (v === true) return true;
  if (v === false || v === null || v === undefined) return false;
  var s = v.toString().trim().toLowerCase();
  return s === 'true' || s === 'yes' || s === 'y' || s === '1';
}

/** Pure: is the form accepting responses at `now`? Returns { open, reason }. */
function formOpenState_(config, now) {
  if (!parseBool_(config.FormOpen)) return { open: false, reason: 'closed' };
  var closeAt = config.CloseAt;
  if (closeAt !== '' && closeAt !== null && closeAt !== undefined) {
    var d = closeAt instanceof Date ? closeAt : new Date(closeAt);
    if (!isNaN(d.getTime()) && now.getTime() >= d.getTime()) return { open: false, reason: 'past CloseAt' };
  }
  return { open: true, reason: '' };
}

function publicConfig_(config) {
  var out = {};
  PUBLIC_CONFIG_KEYS_.forEach(function (k) { out[k] = config[k] === undefined ? '' : String(config[k]); });
  return out;
}

if (typeof module !== 'undefined') {
  module.exports = {
    CONFIG_KEYS_: CONFIG_KEYS_, configFromRows_: configFromRows_, fillTemplate_: fillTemplate_,
    parseBool_: parseBool_, formOpenState_: formOpenState_, publicConfig_: publicConfig_
  };
}
