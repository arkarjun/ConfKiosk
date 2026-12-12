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
  ['AdminDeploymentUrl', '', 'The URL of your admin deployment (see README "Deploy this" - you need two deployments, one public and one admin). Paste it here once that second deployment exists, so a denied visitor on the public deployment can be pointed at it.']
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
