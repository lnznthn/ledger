// An in-memory stand-in for the spreadsheet and its script, filled with made-up data.
// apps-script/edits.gs and apps-script/allocations.gs run here unchanged. The rest of the back end (Code.gs) is not in this
// repository, so call() follows the protocol written down in ARCHITECTURE.md (Sync protocol). A mistake in the real Code.gs
// is therefore outside what these tests can see.
const fs = require('fs'), vm = require('vm'), path = require('path'), crypto = require('crypto');

const KEY = 'testkey', URL_ = 'https://script.google.com/macros/s/TEST/exec';
const BLOCK = 5;   // rows per block; the real size does not matter to the app

const CONFIG = [
  ['currency', '$'], ['number locale', 'en-US'], ['tolerance', '0.005'], ['outlier', '5000'],
  ['receivable accounts', 'Receivable A'], ['retired', 'Old Source'],
  ['group', 'Group A', '', 'Category A'], ['reserve group', 'Set aside', ''], ['other group', 'Everything else', ''],
  ['outflow type', 'Spend', 'Spending', 'Spendings', 'paid'], ['inflow type', 'Income', 'Income', 'Incomes', 'received'], ['transfer type', 'Move', 'Move', 'Moves', 'moved'],
  ['tab 1', 'Trends'], ['tab 2', 'Standing'], ['tab 3', 'History'], ['tab 4', 'New entry'],
  ['sheet tab 1', 'Log'], ['sheet tab 2', 'Pairs'], ['sheet tab 3', 'Summary'],
  ['figure 1', 'First figure'], ['figure 2', 'Second figure'], ['figure 3', 'Third figure', 'Third'], ['figure 4', 'Fourth figure', 'Net row'],
  ['line 1', '^section 1$', 'Section one'], ['line 2', '^section 2$', 'Section two'], ['line 3', '^section 3$', 'Section three'], ['line 4', '^section 4$', 'Section four'], ['line 5', '^section 5$', 'Section five'],
  ['line 6', '^section 6$', 'Section six'], ['line 7', '^section 7$', 'Section seven'], ['line 8', '^section 8$', 'Section eight'], ['line 9', '^section 9$', 'Section nine'], ['line 10', '^payable$', 'Payable', 'Payable A'],
  ['allocation range', 'A1:B4'],
];
const PAIRS = {
  Spend: { 'Account A': ['Category A', 'Category B'], 'Account B': ['Category A', 'Category B'], 'Card A': ['Category A', 'Category B'], 'Payable A': ['Category B'], 'Old Source': ['Category A'] },
  Income: { 'Source A': ['Account A', 'Account B'], 'Source B': ['Account B'] },
  Move: {
    'Account A': ['Account B', 'Account C', 'Account D', 'Account E', 'Asset A', 'Asset B', 'Card A', 'Receivable A', 'Payable A'],
    'Account B': ['Account A', 'Card A'], 'Receivable A': ['Account A'],
  },
};
// Balances worked out by hand from these rows are in app.test.js (WANT). Change both together.
const LOG = [
  ['01/05/26', 'Pay one', 'Income', 'Source A', 'Account A', 10000],
  ['01/06/26', 'Pay two', 'Income', 'Source B', 'Account B', 4000.5],
  ['01/10/26', 'To C', 'Move', 'Account A', 'Account C', 2000],
  ['01/11/26', 'To D', 'Move', 'Account A', 'Account D', 300],
  ['01/12/26', 'To E', 'Move', 'Account A', 'Account E', 1000],
  ['01/15/26', 'Asset', 'Move', 'Account A', 'Asset A', 1500],
  ['02/03/26', 'Shop one', 'Spend', 'Account A', 'Category A', 250.25],
  ['02/05/26', 'Card buy', 'Spend', 'Card A', 'Category B', 800.1],
  ['02/20/26', 'Card pay', 'Move', 'Account B', 'Card A', 300.1],
  ['02/21/26', 'Bill', 'Spend', 'Payable A', 'Category B', 600],
  ['02/25/26', 'Person A', 'Move', 'Account A', 'Receivable A', 400],
  ['03/02/26', 'person  a', 'Move', 'Receivable A', 'Account A', 150],
  ['03/03/26', 'Shop two', 'Spend', 'Account B', 'Category A', 99.99],
  ['03/04/26', 'Shop one', 'Spend', 'Account A', 'Category A', 45.1],
  ['03/10/26', 'Person B', 'Move', 'Account A', 'Receivable A', 75],
];
const EARMARKS = { 'Account A': 500, 'Account D': 300 };
const SECTIONS = { 1: ['Account A', 'Account B', 'Account D'], 2: ['Account C'], 4: ['Account E'], 5: ['Asset A'], 7: ['Asset B'], 8: ['Card A'] };
const SLOTS = [['Allocation A, Allocation B', '=1000+(2000*0)'], ['Allocation C', '=500'], ['', ''], ['', '']];

/** The value of an amount formula the allocation script writes: plus signs, brackets and "*0" only. */
function formulaValue(f) {
  if (!/^=[\d.+*()]+$/.test(f)) throw new Error('Fake sheet: unexpected formula ' + f);
  return f.slice(1).split('+').reduce((s, t) => s + (/\*0\)?$/.test(t) ? 0 : Number(t.replace(/[()]/g, ''))), 0);
}
class Range {
  constructor(tab, r, c, nr, nc) { Object.assign(this, { tab, r, c, nr, nc }); }
  map(fn) { return Array.from({ length: this.nr }, (_, i) => Array.from({ length: this.nc }, (_, j) => fn(this.r + i, this.c + j, i, j))); }
  getValues() { return this.map((r, c) => { const v = this.tab.get(r, c); return typeof v === 'string' && v[0] === '=' ? formulaValue(v) : v; }); }
  getDisplayValues() { return this.getValues().map(r => r.map(String)); }
  getFormulas() { return this.map((r, c) => { const v = this.tab.get(r, c); return typeof v === 'string' && v[0] === '=' ? v : ''; }); }
  setValues(vals) { if (vals.length !== this.nr || vals[0].length !== this.nc) throw new Error('Fake sheet: the values do not fit the range'); this.map((r, c, i, j) => this.tab.set(r, c, vals[i][j])); return this; }
  setFormulas(vals) { return this.setValues(vals); }
  offset(r, c, nr, nc) { return new Range(this.tab, this.r + r, this.c + c, nr, nc); }
  getNumRows() { return this.nr; }
  getNumColumns() { return this.nc; }
}
class Tab {
  constructor(rows) { this.rows = rows; }
  get(r, c) { const v = (this.rows[r - 1] || [])[c - 1]; return v === undefined ? '' : v; }
  set(r, c, v) { while (this.rows.length < r) this.rows.push([]); this.rows[r - 1][c - 1] = v; }
  getLastRow() { return this.rows.length; }
  getRange(a, c, nr, nc) {
    if (typeof a !== 'string') return new Range(this, a, c, nr || 1, nc || 1);
    const m = /^([A-Z])(\d+):([A-Z])(\d+)$/i.exec(a), n = s => s.toUpperCase().charCodeAt(0) - 64;
    return new Range(this, +m[2], n(m[1]), +m[4] - +m[2] + 1, n(m[3]) - n(m[1]) + 1);
  }
}
const iso = s => { const m = /^(\d\d)\/(\d\d)\/(\d\d)$/.exec(s); return m ? '20' + m[3] + '-' + m[1] + '-' + m[2] : s; };
const copy = x => JSON.parse(JSON.stringify(x));

class FakeSheet {
  constructor() {
    this.config = copy(CONFIG); this.pairs = copy(PAIRS); this.key = KEY; this.seen = {}; this.calls = []; this.now = '2026-03-15T09:00:00Z';
    this.log = new Tab([['Date', 'Transaction', 'Type', 'Source', 'Destination', 'Amount'], ...copy(LOG)]);
    this.summary = new Tab(copy(SLOTS));
    const tabs = { Log: this.log, Summary: this.summary };
    const pad = n => String(n).padStart(2, '0');
    this.sandbox = vm.createContext({
      SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => tabs[n] || null, getSpreadsheetTimeZone: () => 'Etc/UTC' }), flush() {} },
      LockService: { getDocumentLock: () => ({ waitLock() {}, releaseLock() {} }) },
      Utilities: { formatDate: d => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()), parseDate: s => new Date(s + 'T00:00:00Z') },
      Date, configValue_: k => { const r = this.config.find(x => x[0] === k); return r ? String(r[1]) : ''; }, readOptions_: () => ({ map: this.pairs }),
    });
    for (const f of ['edits.gs', 'allocations.gs']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', f), 'utf8'), this.sandbox, { filename: f });
  }
  run(fn, ...args) { return this.sandbox[fn](...args); }
  /** The log's rows below the header, as arrays. */
  rows() { return this.log.rows.slice(1); }
  balance(name) { return Math.round(this.rows().reduce((s, r) => s + (r[4] === name ? r[5] : 0) - (r[3] === name ? r[5] : 0), 0) * 100) / 100; }
  person(name) { const k = s => s.replace(/\s+/g, ' ').trim().toLowerCase(); return this.rows().filter(r => k(r[1]) === k(name)).reduce((s, r) => s + (r[4] === 'Receivable A' ? r[5] : 0) - (r[3] === 'Receivable A' ? r[5] : 0), 0); }
  dashboard() {
    const item = (name, value) => ({ name, value, rate: '', updated: '' });
    const groups = Object.entries(SECTIONS).map(([n, names]) => ({ label: 'Section ' + n, items: names.map(a => item(a, this.balance(a) - (n === '1' ? EARMARKS[a] || 0 : 0))) }));
    groups.push({ label: 'Section 3', items: Object.entries(EARMARKS).map(([a, v]) => item(a, v)) });
    groups.push({ label: 'Section 6', items: ['Person A', 'Person B'].map(p => item(p, this.person(p))) });
    groups.push({ label: 'Section 9', items: [item('Payable', -this.balance('Payable A')), item('Allocation A', 1000)] });
    const net = this.rows().reduce((s, r) => s + (r[2] === 'Income' ? r[5] : r[2] === 'Spend' ? -r[5] : 0), 0);
    return { summary: [{ label: 'Net row', value: Math.round(net * 100) / 100, pct: '', sub: false }], groups };
  }
  sync(have) {
    const lastRow = this.log.getLastRow(), blocks = [], rows = [];
    for (let s = 2; s <= lastRow; s += BLOCK) {
      const e = Math.min(s + BLOCK - 1, lastRow), part = this.log.rows.slice(s - 1, e);
      const h = crypto.createHash('sha256').update(JSON.stringify(part)).digest('hex').slice(0, 12);
      blocks.push({ s, e, h });
      if ((have || {})[s] !== h) part.forEach((r, i) => rows.push({ row: s + i, date: iso(r[0]), desc: r[1], type: r[2], source: r[3], dest: r[4], amount: r[5] }));
    }
    return { rows, blocks, lastRow, options: { map: this.pairs }, dashboard: this.dashboard(), bufferRows: 100, syncedAt: this.now, config: this.config };
  }
  add(entries) {
    return entries.map(e => {
      if (this.seen[e.id]) return { id: e.id, ok: true };
      if (!((this.pairs[e.type] || {})[e.source] || []).includes(e.dest)) return { id: e.id, ok: false, error: 'Not a valid pair' };
      const [y, m, d] = e.date.split('-');
      this.log.rows.push([m + '/' + d + '/' + y.slice(2), e.desc, e.type, e.source, e.dest, e.amount]); this.seen[e.id] = true;
      return { id: e.id, ok: true };
    });
  }
  /** One request, as the web app would answer it. */
  call(body) {
    const b = JSON.parse(body); this.calls.push(b);
    if (b.key !== this.key) return { ok: false, error: 'Wrong key', auth: false };
    try {
      if (b.action === 'ping') return { ok: true, data: 'pong' };
      if (b.action === 'sync') return { ok: true, data: this.sync(b.have) };
      if (b.action === 'add') { const results = this.add(b.entries); return { ok: true, data: { results, sync: this.sync(b.have) } }; }
      if (b.action === 'editRow') return { ok: true, data: this.run('editRow_', b.row, b.expect, b.entry) };
      if (b.action === 'getAllocs') return { ok: true, data: this.run('getAllocs_') };
      if (b.action === 'setAllocs') return { ok: true, data: this.run('setAllocs_', b.slots) };
      return { ok: false, error: 'Unknown action ' + b.action };
    } catch (e) { return { ok: false, error: e.message }; }
  }
}
module.exports = { FakeSheet, KEY, URL: URL_, CODE: URL_ + '#' + KEY };
