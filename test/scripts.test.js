// apps-script/edits.gs and apps-script/allocations.gs, run unchanged against the fake sheet.
const { ok, same, throws, area, finish } = require('./check');
const { FakeSheet } = require('./fake-sheet');
const ROW8 = { date: '2026-02-03', desc: 'Shop one', type: 'Spend', source: 'Account A', dest: 'Category A', amount: 250.25 };
const edit = (s, change, expect, row) => s.run('editRow_', row || 8, Object.assign({}, ROW8, expect), Object.assign({}, ROW8, change));

(async () => {
  await area('Script: editing a row', () => {
    let s = new FakeSheet(); const before = JSON.stringify(s.log.rows);
    edit(s, { amount: 260.129, dest: 'Category B', date: '2026-02-04' });
    same(s.log.rows[7], ['02/04/26', 'Shop one', 'Spend', 'Account A', 'Category B', 260.13], 'the row takes the new values, to the cent, and a text date stays MM/DD/YY');
    s.log.rows[7] = JSON.parse(before)[7]; same(JSON.stringify(s.log.rows), before, 'no other row changes');

    s = new FakeSheet(); s.log.rows[7][0] = new Date('2026-02-03T00:00:00Z'); edit(s, { date: '2026-02-09' });
    ok(s.log.rows[7][0] instanceof Date && s.log.rows[7][0].toISOString().startsWith('2026-02-09'), 'a real date cell stays a real date');
    s = new FakeSheet(); s.log.rows[7][1] = 'Shop  one '; edit(s, { amount: 1 }); same(s.log.rows[7][5], 1, 'extra spaces in the sheet do not count as a change');
  });

  await area('Script: refusing an unsafe edit', () => {
    const refuse = (name, re, go, prep) => { const s = new FakeSheet(); if (prep) prep(s); const b = JSON.stringify(s.log.rows); throws(() => go(s), re, name); same(JSON.stringify(s.log.rows), b, name + ': the log is untouched'); };
    refuse('a row that changed since the last sync', /changed in the sheet/, s => edit(s, { amount: 1 }), s => { s.log.rows[7][5] = 999; });
    refuse('a row number that now holds another entry', /changed in the sheet/, s => edit(s, { amount: 1 }, {}, 9));
    refuse('the header row', /outside/, s => edit(s, {}, {}, 1));
    refuse('a row past the end', /outside/, s => edit(s, {}, {}, 99));
    refuse('a row with a formula', /formula/, s => edit(s, { amount: 1 }), s => { s.log.rows[7][5] = '=250'; });
    refuse('a pair that is not allowed', /not a valid pair/, s => edit(s, { source: 'Payable A' }));
    refuse('an unknown type', /not a type/, s => edit(s, { type: 'Nothing' }));
    refuse('a zero amount', /positive/, s => edit(s, { amount: 0 }));
    refuse('a negative amount', /positive/, s => edit(s, { amount: -5 }));
    refuse('an empty description', /Description/, s => edit(s, { desc: '  ' }));
    refuse('no log tab in the Config tab', /sheet tab 1/, s => edit(s, { amount: 1 }), s => { s.config = s.config.filter(r => r[0] !== 'sheet tab 1'); });
    const s = new FakeSheet(); s.pairs.Spend['Account A'] = ['Category B']; edit(s, { amount: 7 }); same(s.log.rows[7][5], 7, 'a row may keep a pair that is no longer listed');
  });

  await area('Script: allocations', () => {
    const s = new FakeSheet(), slots = [[{ name: 'Allocation A', amount: 1200, on: true }, { name: 'Allocation B', amount: 50, on: false }], [], [], [{ name: 'Allocation C', amount: 5, on: true }]];
    const out = s.run('setAllocs_', slots);
    same(s.summary.rows, [['Allocation A, Allocation B', '=1200+(50*0)'], ['', ''], ['', ''], ['Allocation C', '=5']], 'names and formulas are written per slot, an excluded amount as (N*0)');
    same(out.map(x => x.value), [1200, '', '', 5], 'the slots read back with their values');
    const b = JSON.stringify(s.summary.rows), no = (name, sl, re) => { throws(() => s.run('setAllocs_', sl), re, name); same(JSON.stringify(s.summary.rows), b, name + ': nothing is written'); };
    no('too few slots', [[]], /Expected 4/);
    no('a formula in a name', [[{ name: 'A+B', amount: 1, on: true }], [], [], []], /name/);
    no('a formula as an amount', [[{ name: 'Allocation A', amount: '=A1', on: true }], [], [], []], /amount/);
    s.config = s.config.filter(r => r[0] !== 'allocation range'); no('no range in the Config tab', slots, /allocation range/);
  });
  finish('script');
})();
