/**
 * Config.gs - the shared "Config" tab (columns: Key, Value, Notes).
 *
 * One tab, every module's settings. Kernel-level keys (EventName,
 * OrganiserName, ReplyToEmail, AdminDeploymentUrl) have no prefix;
 * every module-owned key starts with "<module>." (tickets.EventName,
 * certify.EventName, pulse.EventName, and so on), so one Config tab
 * never collides across modules. See docs/ARCHITECTURE.md.
 *
 * This file only moves raw key/value/notes rows in and out of the tab.
 * What a module's own keys mean lives in that module's own Config
 * helpers, built on getConfigMap_ and setConfigValues_ below.
 */

var SHEET_CONFIG = 'Config';

/** Kernel-level (unprefixed) keys, with starting value and a plain-language note. */
var KERNEL_CONFIG_KEYS_ = [
  ['EventName', 'My Event 2026', 'The event name. Used across every module and in {{EventName}} email tokens.'],
  ['OrganiserName', '', 'Shown as the sender name on confirmation/notification emails. Blank falls back to your Google account name.'],
  ['ReplyToEmail', '', 'Optional reply-to address for emails sent by any module.'],
  ['AdminDeploymentUrl', '', 'The URL of your admin deployment (see README "Deploy this" - you need two deployments, one public and one admin). Paste it here once that second deployment exists, so a denied visitor on the public deployment can be pointed at it.'],
  ['PublicDeploymentUrl', '', 'The URL of your public deployment (see README "Deploy this" - you need two deployments, one public and one admin). Paste it here once that second deployment exists, so the Check-in card on the landing page always points at the public deployment, even when viewed through the admin deployment.']
];

/** The whole Config tab as { key: value }. Values are returned exactly as
 *  the Sheet holds them (text, numbers, booleans, dates). */
function getConfigMap_(ss) {
  var sheet = getSheetOrThrow_(ss, SHEET_CONFIG);
  var values = sheet.getDataRange().getValues();
  var map = {};
  for (var i = 1; i < values.length; i++) {
    var key = values[i][0];
    if (key) map[key.toString().trim()] = values[i][1];
  }
  return map;
}

/** Write { key: value } pairs: update existing rows, append new ones (with a blank Notes cell). */
function setConfigValues_(ss, rows) {
  var sheet = getSheetOrThrow_(ss, SHEET_CONFIG);
  var values = sheet.getDataRange().getValues();
  var rowByKey = {};
  for (var i = 1; i < values.length; i++) {
    if (values[i][0]) rowByKey[values[i][0].toString().trim()] = i + 1;
  }
  Object.keys(rows).forEach(function (key) {
    var val = rows[key];
    if (rowByKey[key]) {
      sheet.getRange(rowByKey[key], 2).setValue(val);
    } else {
      sheet.appendRow([key, val, '']);
      rowByKey[key] = sheet.getLastRow();
    }
  });
}

/** Every key under a module's prefix, with the prefix stripped - e.g.
 *  moduleConfig_(getConfigMap_(ss), 'tickets.') returns { EventName: ... }
 *  from the raw { 'tickets.EventName': ... } map. Modules build their own
 *  typed config readers on top of this rather than touching the Sheet
 *  directly. */
function moduleConfig_(raw, prefix) {
  var out = {};
  Object.keys(raw).forEach(function (key) {
    if (key.indexOf(prefix) === 0) out[key.slice(prefix.length)] = raw[key];
  });
  return out;
}

/** Config keys every public (unauthenticated) page may see. A module adds
 *  to this only its own already-prefixed public keys - never the whole
 *  Config tab. */
var KERNEL_PUBLIC_CONFIG_KEYS_ = ['EventName'];

/**
 * One-time migration: before this version, EventName, the sender/
 * organiser name and the reply-to address were each stored as 3-4
 * separate per-module Config rows (tickets.EventName,
 * certify.EmailFromName, pulse.ReplyToEmail, and so on), with no
 * connection between them - changing one never changed the others.
 * From this version on, every module reads and writes these three
 * kernel-level rows directly instead (EventName, OrganiserName,
 * ReplyToEmail above). Called once from setupEverything(), before
 * seedKernelConfig_ seeds its placeholder defaults, so a kernel row
 * that is still genuinely missing or blank can be told apart from one
 * an organiser has already set through this version's shared field.
 * Checks Tickets, then Certify, then Pulse, in that order, and fills
 * the kernel row with the first non-blank legacy value found - but
 * only while that kernel row is still missing, blank, or (EventName
 * only) still exactly its own un-customised seed value, so this never
 * overwrites a value already set deliberately. The old per-module
 * rows are left exactly as they were, unused from now on - nothing is
 * deleted. See docs/ARCHITECTURE.md "Tab and Config-key prefixing".
 */
function migrateSharedConfigKeys_(ss) {
  var raw = getConfigMap_(ss);
  var sources = ['tickets.', 'certify.', 'pulse.'];

  function firstNonBlank(suffixes) {
    for (var i = 0; i < sources.length; i++) {
      for (var j = 0; j < suffixes.length; j++) {
        var v = raw[sources[i] + suffixes[j]];
        if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
      }
    }
    return '';
  }

  var patch = {};

  var currentEventName = raw.EventName === undefined ? '' : String(raw.EventName).trim();
  if (!currentEventName || currentEventName === 'My Event 2026') {
    var eventName = firstNonBlank(['EventName']);
    if (eventName) patch.EventName = eventName;
  }

  var currentOrganiser = raw.OrganiserName === undefined ? '' : String(raw.OrganiserName).trim();
  if (!currentOrganiser) {
    var organiser = firstNonBlank(['SenderName', 'EmailFromName']);
    if (organiser) patch.OrganiserName = organiser;
  }

  var currentReplyTo = raw.ReplyToEmail === undefined ? '' : String(raw.ReplyToEmail).trim();
  if (!currentReplyTo) {
    var replyTo = firstNonBlank(['ReplyTo', 'ReplyToEmail']);
    if (replyTo) patch.ReplyToEmail = replyTo;
  }

  if (Object.keys(patch).length) setConfigValues_(ss, patch);
}

/** Deletes whole rows for the given Config keys (exact match on the Key
 *  column), if present. A key not found is silently skipped - safe to
 *  call with keys that were never written. Deletes from the bottom up
 *  so earlier row numbers stay valid as later ones are removed. */
function deleteConfigKeys_(ss, keys) {
  var sheet = getSheetOrThrow_(ss, SHEET_CONFIG);
  var values = sheet.getDataRange().getValues();
  var wanted = {};
  keys.forEach(function (k) { wanted[k] = true; });
  for (var i = values.length - 1; i >= 1; i--) {
    var key = values[i][0];
    if (key && wanted[key.toString().trim()]) sheet.deleteRow(i + 1);
  }
}

/**
 * One-time cleanup, paired with migrateSharedConfigKeys_ above and
 * always called straight after it, never before: once a legacy
 * per-module value has had its chance to be copied into the kernel's
 * shared EventName/OrganiserName/ReplyToEmail row, the row it came
 * from is genuinely dead - nothing in this project reads a
 * module-prefixed copy of these three any more (see
 * TicketsConfig.gs/PulseConfig.gs's own overlay onto the kernel row,
 * and CertTypes.gs's SETTINGS_KERNEL_KEYS_, which has never written
 * its own copy at all). Tickets and Pulse also no longer seed these
 * three keys on a fresh install (see TICKETS_CONFIG_KEYS_/
 * PULSE_CONFIG_KEYS_), so this only ever has anything to do on a Sheet
 * set up before this version. Deletes tickets.EventName/SenderName/
 * ReplyTo, certify.EventName/EmailFromName/ReplyToEmail and
 * pulse.EventName/EmailFromName/ReplyToEmail if present - Certify
 * stopped writing its own copies before this cleanup was added, but an
 * older Sheet set up before that change can still have them, so they
 * are covered here too. Touches only these nine specific keys, nothing
 * else in Config. Safe to run on every setupEverything() call: once
 * these rows are gone, every later run is a no-op here.
 */
function cleanupLegacySharedConfigKeys_(ss) {
  deleteConfigKeys_(ss, [
    'tickets.EventName', 'tickets.SenderName', 'tickets.ReplyTo',
    'certify.EventName', 'certify.EmailFromName', 'certify.ReplyToEmail',
    'pulse.EventName', 'pulse.EmailFromName', 'pulse.ReplyToEmail'
  ]);
}

/**
 * Pure: replaces {{Placeholder}} tokens with vars[Placeholder]. A
 * placeholder is any text between the braces except another brace, so a
 * column called "Team Name" works as {{Team Name}} (Certify's own
 * templating needed this; Pulse's simpler {{Name}}-style tokens still
 * match the same way, since word characters contain no braces). Matches
 * exact key first, then case-insensitively. Unknown placeholders are
 * left as-is, so a typo is visible rather than silently dropped.
 */
function fillTemplate_(text, vars) {
  var tpl = (text === null || text === undefined ? '' : text.toString());
  vars = vars || {};
  var lower = {};
  Object.keys(vars).forEach(function (k) { lower[k.toLowerCase()] = vars[k]; });
  return tpl.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, function (m, key) {
    if (Object.prototype.hasOwnProperty.call(vars, key)) return vars[key];
    var lk = key.toLowerCase();
    return Object.prototype.hasOwnProperty.call(lower, lk) ? lower[lk] : m;
  });
}

/** Pure: TRUE/true/"yes"/1 -> true. */
function parseBool_(v) {
  if (v === true) return true;
  if (v === false || v === null || v === undefined) return false;
  var s = v.toString().trim().toLowerCase();
  return s === 'true' || s === 'yes' || s === 'y' || s === '1';
}

if (typeof module !== 'undefined') {
  module.exports = { moduleConfig_: moduleConfig_, fillTemplate_: fillTemplate_, parseBool_: parseBool_ };
}
