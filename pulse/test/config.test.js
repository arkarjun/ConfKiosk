const assert = require('assert');
require('./load.js');

module.exports = function run() {
  // fillTemplate_
  assert.strictEqual(fillTemplate_('Hi {{Name}}, {{ EventName }}!', { Name: 'Asha', EventName: 'SotM' }), 'Hi Asha, SotM!');
  assert.strictEqual(fillTemplate_('Link: {{FormLnk}}', { FormLink: 'x' }), 'Link: {{FormLnk}}', 'unknown tokens stay visible');
  assert.strictEqual(fillTemplate_(null, {}), '');
  assert.strictEqual(fillTemplate_('{{A}}{{A}}', { A: 1 }), '11');

  // parseBool_
  [true, 'TRUE', 'true', 'Yes', 'y', '1', 1].forEach((v) => assert.strictEqual(parseBool_(v), true, 'parseBool_ ' + v));
  [false, 'FALSE', '', null, undefined, 'no', 0].forEach((v) => assert.strictEqual(parseBool_(v), false, 'parseBool_ ' + v));

  // configFromRows_: defaults filled, sheet values win
  const cfg = configFromRows_([['EventName', 'SotM Kerala'], ['', 'ignored'], ['Custom', 5]]);
  assert.strictEqual(cfg.EventName, 'SotM Kerala');
  assert.strictEqual(cfg.FormTitle, 'Tell us how it went');
  assert.strictEqual(cfg.Custom, 5);

  // formOpenState_
  const now = new Date('2026-10-10T10:00:00Z');
  assert.deepStrictEqual(formOpenState_({ FormOpen: true, CloseAt: '' }, now), { open: true, reason: '' });
  assert.strictEqual(formOpenState_({ FormOpen: 'FALSE', CloseAt: '' }, now).open, false);
  assert.strictEqual(formOpenState_({ FormOpen: true, CloseAt: new Date('2026-10-10T09:59:00Z') }, now).open, false);
  assert.strictEqual(formOpenState_({ FormOpen: true, CloseAt: new Date('2026-10-11T00:00:00Z') }, now).open, true);
  assert.strictEqual(formOpenState_({ FormOpen: true, CloseAt: 'not a date' }, now).open, true, 'bad CloseAt is ignored');

  // publicConfig_ exposes only the whitelisted keys
  const pub = publicConfig_(Object.assign(configFromRows_([]), { ExternalSheetId: 'secret', ReplyToEmail: 'a@b.c' }));
  assert.deepStrictEqual(Object.keys(pub).sort(), ['EventName', 'FormIntro', 'FormTitle', 'FormVersion', 'ThankYouMessage']);

  // every config key has a note
  CONFIG_KEYS_.forEach((k) => assert.ok(k[2] && k[2].length > 5, 'note missing for ' + k[0]));

  console.log('  config.test.js: ok');
};
