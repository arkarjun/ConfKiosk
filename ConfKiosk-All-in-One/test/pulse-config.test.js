/**
 * Tests for src/pulse/PulseConfig.gs. fillTemplate_ and parseBool_ are
 * the kernel's own (see config.test.js) and are not re-tested here.
 */
const assert = require('assert');
require('./pulse-load.js');

module.exports = function run() {
  // pulseConfigFromRaw_: defaults filled, Sheet values (already
  // prefix-stripped by moduleConfig_) win
  const cfg = pulseConfigFromRaw_({ EventName: 'SotM Kerala', Custom: 5 });
  assert.strictEqual(cfg.EventName, 'SotM Kerala');
  assert.strictEqual(cfg.FormTitle, 'Tell us how it went');
  assert.strictEqual(cfg.Custom, 5);
  // EventName/EmailFromName/ReplyToEmail have no Pulse-level default any
  // more (see PulseConfig.gs's own comment) - pulseGetConfig_ always
  // overlays the kernel's shared row instead, so pulseConfigFromRaw_
  // alone correctly leaves EventName unset when nothing was passed in.
  assert.strictEqual(pulseConfigFromRaw_({}).EventName, undefined);

  // pulseFormOpenState_
  const now = new Date('2026-10-10T10:00:00Z');
  assert.deepStrictEqual(pulseFormOpenState_({ FormOpen: true, CloseAt: '' }, now), { open: true, reason: '' });
  assert.strictEqual(pulseFormOpenState_({ FormOpen: 'FALSE', CloseAt: '' }, now).open, false);
  assert.strictEqual(pulseFormOpenState_({ FormOpen: true, CloseAt: new Date('2026-10-10T09:59:00Z') }, now).open, false);
  assert.strictEqual(pulseFormOpenState_({ FormOpen: true, CloseAt: new Date('2026-10-11T00:00:00Z') }, now).open, true);
  assert.strictEqual(pulseFormOpenState_({ FormOpen: true, CloseAt: 'not a date' }, now).open, true, 'bad CloseAt is ignored');

  // pulsePublicConfig_ exposes only the whitelisted keys
  const pub = pulsePublicConfig_(Object.assign(pulseConfigFromRaw_({}), { ExternalSheetId: 'secret', ReplyToEmail: 'a@b.c' }));
  assert.deepStrictEqual(Object.keys(pub).sort(), ['EventName', 'FormIntro', 'FormTitle', 'FormVersion', 'ThankYouMessage']);

  // every config key has a note
  PULSE_CONFIG_KEYS_.forEach((k) => assert.ok(k[2] && k[2].length > 5, 'note missing for ' + k[0]));

  console.log('  pulse-config.test.js: ok');
};
