const assert = require('assert');
const fs = require('fs');
const path = require('path');
require('./load.js');

const norm = (v) => (v === true ? 'TRUE' : v === false ? 'FALSE' : String(v));

module.exports = function run() {
  const dir = path.join(__dirname, '..', 'templates');
  const q = parseCsv(fs.readFileSync(path.join(dir, 'starter_questions.csv'), 'utf8'));
  assert.deepStrictEqual(q, [QUESTION_HEADERS_].concat(STARTER_QUESTIONS_).map((r) => r.map(norm)),
    'templates/starter_questions.csv is out of date: run npm run templates');
  const c = parseCsv(fs.readFileSync(path.join(dir, 'starter_config.csv'), 'utf8'));
  assert.deepStrictEqual(c, [['Key', 'Value', 'Notes']].concat(CONFIG_KEYS_).map((r) => r.map(norm)),
    'templates/starter_config.csv is out of date: run npm run templates');
  console.log('  templates.test.js: ok');
};
