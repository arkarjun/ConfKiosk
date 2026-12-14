/**
 * PulseConfig.gs - Pulse's own settings, stored as "pulse.<Key>" rows in
 * the kernel's shared Config tab (see ../kernel/Config.gs's
 * moduleConfig_). Everything here works with a plain, unprefixed
 * { EventName: ..., FormTitle: ..., ... } object; the prefixing and
 * stripping happens only at the edges (pulseGetConfig_/
 * pulseSetConfigValue_), so the rest of Pulse's code (Mailer.gs,
 * Web.gs, Questions.gs) is unchanged from the standalone project.
 *
 * EventName, EmailFromName and ReplyToEmail are the one exception:
 * pulse.EventName/pulse.EmailFromName/pulse.ReplyToEmail still exist
 * below (PULSE_CONFIG_KEYS_) so a never-set-up Sheet still gets those
 * rows seeded, but pulseGetConfig_ no longer reads them back - it
 * reads the kernel's shared, unprefixed EventName/OrganiserName/
 * ReplyToEmail instead (see ../kernel/Config.gs's KERNEL_CONFIG_KEYS_),
 * the same three rows Certify's and Tickets' own admin pages now write
 * to directly. This replaces an earlier choice (each module keeping
 * its own copy, so one organiser's wording couldn't affect another's) -
 * see docs/ARCHITECTURE.md "Tab and Config-key prefixing". Pulse's own
 * admin page has no field for any of the three today, so this only
 * changes what they fall back to; nothing on screen changes.
 */

/** Every Config key Pulse understands, with its starting value and a plain-language note. */
var PULSE_CONFIG_KEYS_ = [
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
var PULSE_PUBLIC_CONFIG_KEYS_ = ['EventName', 'FormTitle', 'FormIntro', 'ThankYouMessage', 'FormVersion'];

/** Pure: a module-stripped raw map (from moduleConfig_(getConfigMap_(ss), 'pulse.'))
 *  -> an object with every key present, defaults filled in for whatever
 *  the Sheet does not yet have a row for. */
function pulseConfigFromRaw_(raw) {
  var config = {};
  PULSE_CONFIG_KEYS_.forEach(function (k) { config[k[0]] = k[1]; });
  Object.keys(raw).forEach(function (key) { config[key] = raw[key]; });
  return config;
}

function pulseGetConfig_(ss) {
  var raw = getConfigMap_(ss);
  var config = pulseConfigFromRaw_(moduleConfig_(raw, 'pulse.'));
  config.EventName = raw.EventName || config.EventName;
  config.EmailFromName = raw.OrganiserName || '';
  config.ReplyToEmail = raw.ReplyToEmail || '';
  return config;
}

function pulseSetConfigValue_(ss, key, value) {
  var row = {};
  row['pulse.' + key] = value;
  setConfigValues_(ss, row);
}

/** Pure: is the form accepting responses at `now`? Returns { open, reason }. */
function pulseFormOpenState_(config, now) {
  if (!parseBool_(config.FormOpen)) return { open: false, reason: 'closed' };
  var closeAt = config.CloseAt;
  if (closeAt !== '' && closeAt !== null && closeAt !== undefined) {
    var d = closeAt instanceof Date ? closeAt : new Date(closeAt);
    if (!isNaN(d.getTime()) && now.getTime() >= d.getTime()) return { open: false, reason: 'past CloseAt' };
  }
  return { open: true, reason: '' };
}

function pulsePublicConfig_(config) {
  var out = {};
  PULSE_PUBLIC_CONFIG_KEYS_.forEach(function (k) { out[k] = config[k] === undefined ? '' : String(config[k]); });
  return out;
}

if (typeof module !== 'undefined') {
  module.exports = {
    PULSE_CONFIG_KEYS_: PULSE_CONFIG_KEYS_, pulseConfigFromRaw_: pulseConfigFromRaw_,
    pulseFormOpenState_: pulseFormOpenState_, pulsePublicConfig_: pulsePublicConfig_
  };
}
