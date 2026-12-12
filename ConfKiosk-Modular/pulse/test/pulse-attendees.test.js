const assert = require('assert');
require('./pulse-load.js');

module.exports = function run() {
  const headers = ['Reg ID', 'Full Name', 'Email Address', 'CheckedIn'];
  const rows = [
    ['1', 'Asha', 'Asha@Example.org ', true],
    ['2', 'Ben', 'ben@example.org', false],
    ['3', 'Asha again', 'asha@example.org', true],
    ['4', 'No email', '', true],
    ['5', 'Bad', 'not-an-email', true],
    ['', '', '', ''],
    ['6', '', 'cara@example.org', 'TRUE']
  ];

  // No filter
  let r = filterAttendees_(headers, rows, { emailCol: 'Email Address', nameCol: 'Full Name' });
  assert.deepStrictEqual(r.attendees, [
    { email: 'asha@example.org', name: 'Asha' },
    { email: 'ben@example.org', name: 'Ben' },
    { email: 'cara@example.org', name: '' }
  ]);
  assert.deepStrictEqual(r.counts, { rows: 6, invalid: 2, filteredOut: 0, duplicates: 1 });

  // Filter on a checkbox column; TRUE matches boolean true and the text "TRUE"
  r = filterAttendees_(headers, rows, { emailCol: 'Email Address', nameCol: 'Full Name', filterCol: 'CheckedIn', filterValue: 'TRUE' });
  assert.deepStrictEqual(r.attendees.map((a) => a.email), ['asha@example.org', 'cara@example.org']);
  assert.strictEqual(r.counts.filteredOut, 1);

  // Missing columns → clear error
  assert.ok(filterAttendees_(headers, rows, { emailCol: 'Email' }).error.includes('"Email"'));
  assert.ok(filterAttendees_(headers, rows, { emailCol: 'Email Address', filterCol: 'Paid' }).error.includes('Paid'));
  // Missing name column is fine: names just blank
  assert.strictEqual(filterAttendees_(headers, rows, { emailCol: 'Email Address', nameCol: 'Nope' }).attendees[0].name, '');

  // Import plan: only Email, Name and the filter column are copied; existing emails skipped
  const plan = planImport_(['Email', 'Name'], [['ben@example.org', 'Ben']], headers, rows,
    { emailCol: 'Email Address', nameCol: 'Full Name', filterCol: 'CheckedIn' });
  assert.deepStrictEqual(plan.headers, ['Email', 'Name', 'CheckedIn']);
  assert.deepStrictEqual(plan.newRows, [
    ['asha@example.org', 'Asha', true],
    ['cara@example.org', '', 'TRUE']
  ]);
  assert.deepStrictEqual(plan.counts, { added: 2, alreadyThere: 2, invalid: 1 });

  // Empty local tab gets default headers; no filter column when none set
  const p2 = planImport_([], [], headers, rows, { emailCol: 'Email Address', nameCol: '' });
  assert.deepStrictEqual(p2.headers, ['Email', 'Name']);
  assert.strictEqual(p2.newRows[0][1], '');

  // Import errors
  assert.ok(planImport_([], [], headers, rows, { emailCol: 'Mail' }).error);
  assert.ok(planImport_([], [], headers, rows, { emailCol: 'Email Address', nameCol: 'Nom' }).error);

  console.log('  attendees.test.js: ok');
};
