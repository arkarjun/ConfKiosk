/**
 * Tests for src/tickets/TicketsConfig.gs's pure check-in date helpers:
 * ticketsNormalizeCheckinDates_ and ticketsParseCheckinDatesJson_. No
 * Apps Script needed - see that file's own comment on why these two
 * are pure while ticketsGetEventDates_ itself is not.
 */
const assert = require('assert');
const T = require('../src/tickets/TicketsConfig.gs');

module.exports = function run() {
  // ---- ticketsNormalizeCheckinDates_ ----
  assert.deepStrictEqual(T.ticketsNormalizeCheckinDates_(['2026-12-14', '2026-12-13']), ['2026-12-13', '2026-12-14']);
  // duplicates removed
  assert.deepStrictEqual(T.ticketsNormalizeCheckinDates_(['2026-12-13', '2026-12-13']), ['2026-12-13']);
  // junk/blank/malformed/impossible dates dropped, not thrown on
  assert.deepStrictEqual(
    T.ticketsNormalizeCheckinDates_(['2026-12-13', '', null, undefined, 'not-a-date', '2026-02-30', '13/12/2026']),
    ['2026-12-13']
  );
  // non-array input never throws
  assert.deepStrictEqual(T.ticketsNormalizeCheckinDates_(null), []);
  assert.deepStrictEqual(T.ticketsNormalizeCheckinDates_('2026-12-13'), []);
  assert.deepStrictEqual(T.ticketsNormalizeCheckinDates_(undefined), []);

  // ---- ticketsParseCheckinDatesJson_ ----
  assert.deepStrictEqual(T.ticketsParseCheckinDatesJson_('["2026-12-14","2026-12-13"]'), ['2026-12-13', '2026-12-14']);
  assert.deepStrictEqual(T.ticketsParseCheckinDatesJson_('[]'), []);
  assert.deepStrictEqual(T.ticketsParseCheckinDatesJson_(''), []);
  assert.deepStrictEqual(T.ticketsParseCheckinDatesJson_(undefined), []);
  // broken JSON falls back to [] rather than throwing
  assert.deepStrictEqual(T.ticketsParseCheckinDatesJson_('{oops'), []);
  // already-parsed array (not a JSON string) still works
  assert.deepStrictEqual(T.ticketsParseCheckinDatesJson_(['2026-12-13']), ['2026-12-13']);
};
