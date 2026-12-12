require('./load.js');

module.exports = function () {
  // headerMapFromRow_
  const headers = headerMapFromRow_(['Email', ' Name ', '', 'Email']);
  if (headers.Email !== 0) throw new Error('headerMapFromRow_: expected Email at index 0, got ' + headers.Email);
  if (headers.Name !== 1) throw new Error('headerMapFromRow_: expected trimmed Name at index 1, got ' + headers.Name);
  if (Object.keys(headers).length !== 2) throw new Error('headerMapFromRow_: blank/duplicate header should not add a key, got ' + JSON.stringify(headers));

  // rowsAsObjects_
  const objs = rowsAsObjects_(['Email', 'Name'], [['a@x.com', 'A'], ['b@x.com', 'B']]);
  if (objs.length !== 2 || objs[0].Email !== 'a@x.com' || objs[1].Name !== 'B') {
    throw new Error('rowsAsObjects_: unexpected result ' + JSON.stringify(objs));
  }

  // cellToText_ (non-Date paths only - Date path needs Utilities/Session, out of scope here)
  if (cellToText_(null) !== '') throw new Error('cellToText_: null should be empty string');
  if (cellToText_(undefined) !== '') throw new Error('cellToText_: undefined should be empty string');
  if (cellToText_(42) !== '42') throw new Error('cellToText_: number should stringify');
  if (cellToText_('hi') !== 'hi') throw new Error('cellToText_: string should pass through');

  // safeCell_ - the formula-injection guard every public-form write must go through
  if (safeCell_('=SUM(A1)') !== "'=SUM(A1)") throw new Error('safeCell_: should guard a leading =');
  if (safeCell_('+1') !== "'+1") throw new Error('safeCell_: should guard a leading +');
  if (safeCell_('-1') !== "'-1") throw new Error('safeCell_: should guard a leading -');
  if (safeCell_('@mention') !== "'@mention") throw new Error('safeCell_: should guard a leading @');
  if (safeCell_('plain text') !== 'plain text') throw new Error('safeCell_: should pass plain text through unchanged');
  if (safeCell_(42) !== 42) throw new Error('safeCell_: should pass non-strings through unchanged');

  // escapeHtml_
  if (escapeHtml_('<b>&"\'') !== '&lt;b&gt;&amp;&quot;&#39;') throw new Error('escapeHtml_: did not escape all five characters');
  if (escapeHtml_(null) !== '') throw new Error('escapeHtml_: null should be empty string');
};
