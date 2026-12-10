#!/usr/bin/env node
/**
 * Writes templates/starter_questions.csv and templates/starter_config.csv
 * from the starter data in src/Setup.gs and src/Config.gs, so the CSVs
 * never drift from what setupPulse() seeds. Run: npm run templates
 */
const fs = require('fs');
const path = require('path');
require('../test/load.js');

const esc = (v) => {
  const s = v === true ? 'TRUE' : v === false ? 'FALSE' : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const toCsv = (rows) => rows.map((r) => r.map(esc).join(',')).join('\n') + '\n';

const out = path.join(__dirname, '..', 'templates');
fs.writeFileSync(path.join(out, 'starter_questions.csv'), toCsv([QUESTION_HEADERS_].concat(STARTER_QUESTIONS_)));
fs.writeFileSync(path.join(out, 'starter_config.csv'), toCsv([['Key', 'Value', 'Notes']].concat(CONFIG_KEYS_)));
console.log('templates written');
