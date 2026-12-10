/**
 * Loads the pure parts of src/*.gs into Node's global scope, the way
 * Apps Script shares one global scope across files. Only functions that
 * don't touch Apps Script services are exported and tested.
 */
const path = require('path');
['SheetStore', 'Config', 'Questions', 'Responses', 'Attendees', 'Mailer', 'Setup'].forEach((f) => {
  Object.assign(global, require(path.join(__dirname, '..', 'src', f + '.gs')));
});

/** Tiny CSV parser (quotes, commas and newlines inside quotes). */
global.parseCsv = function (text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
};
