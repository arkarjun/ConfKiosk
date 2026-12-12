require('./load.js');

module.exports = function () {
  // moduleConfig_: strips a module's prefix and leaves other modules' keys out
  const raw = { 'EventName': 'Fest', 'tickets.EventName': 'Fest Tickets', 'tickets.SenderName': 'Fest Team', 'certify.EventName': 'Fest Certs' };
  const tix = moduleConfig_(raw, 'tickets.');
  if (Object.keys(tix).length !== 2) throw new Error('moduleConfig_: expected exactly 2 tickets.* keys, got ' + JSON.stringify(tix));
  if (tix.EventName !== 'Fest Tickets') throw new Error('moduleConfig_: prefix not stripped correctly');
  if (tix.SenderName !== 'Fest Team') throw new Error('moduleConfig_: second key missing');
  if (tix['certify.EventName']) throw new Error('moduleConfig_: leaked another module\'s key');

  // fillTemplate_: substitutes known tokens, leaves unknown ones visible
  const out = fillTemplate_('Hi {{Name}}, welcome to {{EventName}}. Unknown: {{Oops}}', { Name: 'Priya', EventName: 'Fest' });
  if (out !== 'Hi Priya, welcome to Fest. Unknown: {{Oops}}') throw new Error('fillTemplate_: unexpected output: ' + out);
  if (fillTemplate_(null, {}) !== '') throw new Error('fillTemplate_: null text should be empty string');

  // fillTemplate_: a placeholder with a space in it (a column header like
  // "Team Name") works too - this is the behaviour ported in from
  // Certify's own fillTemplate_ when the kernel's copy absorbed it.
  const out2 = fillTemplate_('Team: {{Team Name}}', { 'Team Name': 'Rocket' });
  if (out2 !== 'Team: Rocket') throw new Error('fillTemplate_: space-containing placeholder failed: ' + out2);

  // fillTemplate_: case-insensitive fallback
  const out3 = fillTemplate_('Hi {{name}}', { Name: 'Priya' });
  if (out3 !== 'Hi Priya') throw new Error('fillTemplate_: case-insensitive fallback failed: ' + out3);

  // parseBool_
  const truthy = [true, 'TRUE', 'true', 'Yes', 'y', '1'];
  const falsy = [false, null, undefined, 'FALSE', 'no', '0', 'anything else'];
  truthy.forEach((v) => { if (parseBool_(v) !== true) throw new Error('parseBool_: expected true for ' + JSON.stringify(v)); });
  falsy.forEach((v) => { if (parseBool_(v) !== false) throw new Error('parseBool_: expected false for ' + JSON.stringify(v)); });
};
