import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY, balances, cents, split, editTransaction, net, history, historySeries, monthly, goalProgress,
  nextBill, upcomingBills, reserved, investmentFlows, project, suggestion, allowance, monthEnd,
  shiftDay, billOutlook, defaultPlans } from '../js/finance.js';
import { BEFORE_RESTORE, ORIGINAL, VERSION, initial, open, validate, withStorageLock } from '../js/storage.js';

import { spreadsheetText } from '../js/ui.js';

const date = '2024-02-29';
const tx = (id, type, amount, account, extras = {}) => ({ id, type, date, amount, account, note: '', ...extras });
const legacy = () => ({
  balances: { boi: 147.25, revolut: 4.12, vault: 10, t212: 42, debt: 50 },
  allocation: { boi: 25.25, revolut: 25.25, vault: 24.75, t212: 24.75 },
  transactions: [
    { type: 'expense', amount: 0.88, category: 'Food & coffee', note: '<img src=x>', date: date + 'T20:00:00.000Z' },
    { type: 'pay', amount: 0.02, parts: { boi: 0.01, revolut: -0.01, vault: 0.01, t212: 0.01 }, date: date + 'T10:00:00.000Z' },
  ],
});
function memory(value) {
  const data = new Map(value === undefined ? [] : [[KEY, value]]);
  return { getItem: key => data.get(key) ?? null, setItem: (key, val) => data.set(key, val), removeItem: key => data.delete(key) };
}

test('euro parsing uses integer cents and rejects malformed or over-precise input', () => {
  assert.equal(cents('001,02'), 102);
  assert.equal(cents('-0.03'), -3);
  assert.equal(cents('10000000000.00'), 1_000_000_000_000);
  for (const invalid of ['', '1.999', '1e2', 'Infinity', '1.23x', '10000000000.01']) assert.throws(() => cents(invalid));
});
test('allocation distributes exactly every cent and handles fractional weights', () => {
  const weights = legacy().allocation;
  for (let amount = 1; amount < 300; amount++) {
    const parts = Object.values(split(amount, weights));
    assert.equal(parts.reduce((a, b) => a + b), amount);
    assert.ok(parts.every(n => n >= 0));
  }
  assert.deepEqual(split(2, { boi: 50, revolut: 0, vault: 25, t212: 25 }), { boi: 1, revolut: 0, vault: 1, t212: 0 });
  assert.throws(() => split(100, { ...weights, boi: 0 }));
});
test('backdated transfers, edits and deletion adjust both accounts without income or spending', () => {
  const s = initial();
  s.balances.revolut = 10000;
  editTransaction(s, tx('x', 'transfer', 2300, 'revolut', { to: 'boi' }));
  assert.equal(s.balances.revolut, 7700);
  assert.equal(s.balances.boi, 2300);
  assert.equal(net(s.balances), 10000);
  assert.equal(monthly(s, '2024-02').savings, 2300);
  assert.equal(monthly(s, '2024-02').income + monthly(s, '2024-02').spending, 0);
  editTransaction(s, tx('x', 'transfer', 3300, 'revolut', { to: 't212', date: '2024-01-30' }));
  assert.equal(monthly(s, '2024-01').invested, 3300);
  assert.equal(s.balances.boi, 0);
  assert.equal(s.balances.t212, 3300);
  editTransaction(s, null, 'x');
  assert.deepEqual(s.balances, { ...balances(), revolut: 10000 });
});
test('changes of type, account and date reverse the original debit', () => {
  const s = initial();
  editTransaction(s, tx('x', 'expense', 520, 'revolut', { category: 'Food & coffee' }));
  editTransaction(s, tx('x', 'income', 1700, 'boi', { date: '2024-01-30' }));
  assert.equal(s.balances.revolut, 0);
  assert.equal(s.balances.boi, 1700);
  assert.equal(monthly(s, '2024-02').spending, 0);
  assert.equal(monthly(s, '2024-01').income, 1700);
});
test('history reverses later adjustments but keeps current manually entered values', () => {
  const s = initial();
  s.balances.revolut = 10000;
  editTransaction(s, tx('x', 'expense', 600, 'revolut', { category: 'Food & coffee' }));
  editTransaction(s, tx('y', 'adjustment', 740, 'debt', { date: '2024-03-01' }));
  assert.deepEqual(history(s, ['2024-02-28', date, '2024-03-01']).map(p => p.amount), [10000, 9400, 8660]);
  assert.equal(monthly(s, '2024-03').spending, 0);
});
test('v1 migration preserves balances, exact legacy splits, notes, timestamps and percentages', () => {
  const input = JSON.stringify(legacy());
  const disk = memory(input);
  const { state, error } = open(disk);
  assert.equal(error, undefined);
  assert.equal(state.version, VERSION);
  assert.equal(state.balances.boi, 14725);
  assert.equal(state.transactions[1].parts.revolut, -1);
  assert.equal(state.transactions[0].note, '<img src=x>');
  assert.equal(state.transactions[0].date, date + 'T20:00:00.000Z');
  assert.deepEqual(state.allocation, legacy().allocation);
  assert.equal(disk.getItem(KEY + '.before-v2'), input);
  assert.deepEqual(open(disk).state, state);
});
test('a failed migration retains the underlying v1 records', () => {
  const input = JSON.stringify(legacy());
  const disk = memory(input);
  const write = disk.setItem;
  disk.setItem = (key, value) => {
    if (key === KEY) throw Error('Quota exceeded');
    write(key, value);
  };
  assert.match(open(disk).error, /Quota/);
  assert.equal(disk.getItem(KEY), input);
});
test('backup validation rejects malformed inputs atomically and recovery retains unreadable backup', () => {
  const disk = memory('{');
  const store = open(disk);
  assert.throws(() => store.write(initial()), /Restore/);
  assert.throws(() => store.write({ ...initial(), version: 99 }, true), /schema/);
  assert.equal(disk.getItem(KEY), '{');
  const restored = store.write(legacy(), true);
  assert.equal(restored.transactions.length, 2);
  assert.equal(disk.getItem(BEFORE_RESTORE), '{');
  const invalid = structuredClone(restored);
  invalid.transactions.push(invalid.transactions[0]);
  assert.throws(() => store.write(invalid), /duplicate/);
  assert.deepEqual(open(disk).state, restored);
  invalid.transactions = [tx('x', 'transfer', 100, 'boi', { to: 'boi' })];
  assert.throws(() => validate(invalid), /destination/);
});
test('a stale tab cannot overwrite a completed write from another tab', () => {
  const disk = memory();
  const a = open(disk);
  const b = open(disk);
  a.write({ ...initial(), privacy: true });
  assert.throws(() => b.write(initial()), /another tab/);
});
test('goal reservations do not alter net worth and payday suggestions account for reservations and bills', () => {
  const s = initial();
  s.balances.vault = 10000;
  s.goals.push({ account: 'vault', target: 6500, deadline: '2024-03-31', contributions: [{ amount: 3500, date }] });
  s.recurring.push({ amount: 9000, due: '2024-03-15', frequency: 'monthly' });
  assert.equal(reserved(s, 'vault'), 3500);
  assert.equal(net(s.balances), 10000);
  assert.equal(goalProgress(s.goals[0], date).remaining, 3000);
  const result = suggestion(s, 10000, date);
  assert.equal(result.billsGap, 2500);
  assert.equal(result.weights.vault, 54.46);
  assert.equal(result.shortfall, 0);
  assert.equal(s.balances.vault, 10000);
});
test('recurrences keep the original monthly day after February, and count each weekly occurrence', () => {
  const bill = { due: '2024-01-31', frequency: 'monthly' };
  assert.equal(nextBill(bill, '2024-02-01'), '2024-02-29');
  assert.equal(nextBill(bill, '2024-03-01'), '2024-03-31');
  assert.equal(upcomingBills([{ due: '2024-02-01', frequency: 'weekly' }], '2024-02-01', date).length, 5);
});
test('investment flows exclude valuation changes and projections avoid double counting contributions', () => {
  const s = initial();
  editTransaction(s, tx('x', 'transfer', 12000, 'revolut', { to: 't212' }));
  editTransaction(s, tx('y', 'transfer', 5000, 't212', { to: 'revolut' }));
  editTransaction(s, tx('z', 'adjustment', 1300, 't212'));
  assert.deepEqual(investmentFlows(s), { contributed: 12000, withdrawn: 5000 });
  assert.equal(project({ cash: 10000, portfolio: 10000, income: 2000, spending: 500, contribution: 1000, rate: 0, years: 1 }).at(-1).amount, 38000);
  assert.equal(project({ cash: 0, portfolio: 100000, contribution: 0, rate: 5, years: 10 }).at(-1).amount, 162889);
});

test('migration rounds decimal ties in both directions and reports the amount actually booked', () => {
  const prior = legacy();
  prior.balances.boi = 1.005;
  prior.balances.revolut = -1.005;
  prior.transactions[1].amount = 0.015;
  prior.transactions[1].parts = { boi: 0.01, vault: 0, revolut: 0, t212: 0 };
  const migrated = validate(prior);
  assert.equal(migrated.balances.boi, 101);
  assert.equal(migrated.balances.revolut, -101);
  assert.equal(migrated.transactions[1].amount, 2);
  assert.equal(monthly(migrated, '2024-02').income, 1);
});

test('blocked storage access and a migration copy that does not fit preserve recoverability', () => {
  const blocked = open(undefined, () => { throw Error('Browser blocked data storage'); });
  assert.match(blocked.error, /storage/);
  assert.equal(blocked.rawBackup(), null);
  const oldJson = JSON.stringify(legacy());
  const disk = memory(oldJson);
  const set = disk.setItem;
  disk.setItem = (key, value) => {
    if (key === ORIGINAL) throw Error('Quota exceeded');
    set(key, value);
  };
  const view = open(disk);
  assert.match(view.error, /Quota/);
  assert.equal(view.state.transactions.length, 2);
  assert.equal(view.rawBackup(), oldJson);
  assert.equal(disk.getItem(KEY), oldJson);
});

test('failed restores do not overwrite either the active records or the existing recovery copy', () => {
  const current = JSON.stringify(initial());
  const disk = memory(current);
  disk.setItem(BEFORE_RESTORE, 'previous recovery data');
  const store = open(disk);
  const set = disk.setItem;
  disk.setItem = (key, value) => {
    if (key === KEY) throw Error('Quota exceeded');
    set(key, value);
  };
  assert.throws(() => store.write(legacy(), true), /Quota/);
  assert.equal(disk.getItem(KEY), current);
  assert.equal(disk.getItem(BEFORE_RESTORE), 'previous recovery data');
  disk.setItem = set;
  store.write(legacy(), true);
  assert.equal(store.previousBackup(), current);
  assert.equal(store.state.transactions.length, 2);
  store.erase();
  assert.equal(disk.getItem(BEFORE_RESTORE), null);
  assert.equal(disk.getItem(KEY), null);
});

test('recovery cannot overwrite a record when the safety copy fails', () => {
  const disk = memory('{');
  disk.setItem = () => { throw Error('Quota exceeded'); };
  const store = open(disk);
  assert.throws(() => store.write(legacy(), true), /storage/);
  assert.equal(store.rawBackup(), '{');
  assert.equal(disk.getItem(KEY), '{');
});

test('older backups recover missing categories without changing transaction or budget labels', () => {
  const s = initial();
  s.categories = [];
  s.transactions = [tx('r', 'expense', 20, 'revolut', { category: 'Course fees' })];
  s.budgets = [{ category: 'Rent', amount: 20 }];
  assert.deepEqual(validate(s).categories, ['Course fees', 'Rent']);
});

test('same-day edits keep order, corrections are reversible, and invalid transfers leave state untouched', () => {
  const s = initial();
  const older = tx('a', 'adjustment', 900, 'debt');
  const newer = tx('b', 'income', 1000, 'boi');
  editTransaction(s, older);
  editTransaction(s, newer);
  editTransaction(s, { ...older, amount: 850 });
  assert.deepEqual(s.transactions.map(entry => entry.id), ['b', 'a']);
  assert.equal(net(s.balances), 150);
  const before = structuredClone(s);
  assert.throws(() => editTransaction(s, tx('x', 'transfer', 100, 'boi', { to: 'boi' })), /different/);
  assert.throws(() => editTransaction(s, null, 'x'), /no longer exists/);
  assert.deepEqual(s, before);
  editTransaction(s, null, older.id);
  assert.equal(net(s.balances), 1000);
  assert.equal(monthly(s, '2024-02').income, 1000);
});

test('moving an existing saved euro into investments changes its bucket without counting it as income', () => {
  const s = initial();
  editTransaction(s, tx('a', 'transfer', 2000, 'revolut', { to: 'boi' }));
  editTransaction(s, tx('b', 'transfer', 1200, 'boi', { to: 't212' }));
  editTransaction(s, tx('c', 'transfer', 800, 'boi', { to: 'vault' }));
  const totals = monthly(s, '2024-02');
  assert.deepEqual([net(s.balances), totals.income, totals.spending, totals.savings, totals.invested], [0, 0, 0, 800, 1200]);
});

test('calendar cutoffs exclude later transactions and month-end allowances do not spend next month’s budget', () => {
  const s = initial();
  editTransaction(s, tx('a', 'expense', 150, 'revolut', { category: 'Transport', date: '2024-02-10' }));
  editTransaction(s, tx('b', 'expense', 500, 'revolut', { category: 'Transport' }));
  assert.equal(monthly(s, '2024-02', '2024-02-10').spending, 150);
  assert.equal(monthly(s, '2024-02').spending, 650);
  assert.equal(monthEnd('9999-12'), '9999-12-31');
  assert.deepEqual(allowance([{ amount: 99 }], 1, '2024-02-28'), { daily: 49, upcoming: 98 });
  assert.deepEqual(allowance([{ amount: 500 }], 600, '2024-02-18'), { daily: 0, upcoming: 0 });
});

test('history downsampling retains spikes, chronological order, and real time coordinates', () => {
  const s = initial();
  const start = '2024-01-01', end = '2024-12-31';
  for (let day = 1; day < 365; day++) {
    const date = shiftDay(start, day);
    if (day === 205) editTransaction(s, tx('spike', 'income', 10000, 'boi', { date }));
    else if (day === 206) editTransaction(s, tx('dip', 'expense', 10000, 'boi', { date, category: 'Other' }));
    else editTransaction(s, tx('neutral-' + day, 'transfer', 1, 'boi', { date, to: 'revolut' }));
  }
  const points = historySeries(s, start, end);
  assert.ok(points.length <= 102);
  assert.ok(points.some(p => p.amount === 10000 && p.position === 205 / 365));
  assert.equal(points.at(-1).position, 1);
  assert.deepEqual(points.map(p => p.date), points.map(p => p.date).sort());
});

test('goal estimate ignores one-off and future contributions', () => {
  const goal = { target: 2000, deadline: '2024-08-31', contributions: [
    { date: '2024-02-29', amount: 100 }, { date: '2024-02-29', amount: 100 }, { date: '2024-07-01', amount: 1500 },
  ] };
  assert.equal(goalProgress(goal, '2024-03-30').estimated, null);
  assert.equal(goalProgress(goal, '2024-03-30').saved, 200);
  goal.contributions.push({ date: '2024-03-01', amount: 500 });
  assert.ok(goalProgress(goal, '2024-03-30').estimated > '2024-03-30');
});

test('payday reports actual shortfalls including unfunded goal reservations and respects fractional allocations', () => {
  const s = initial();
  s.allocation = { boi: 39.75, vault: 20, revolut: 30, t212: 10.25 };
  s.balances.vault = 100;
  s.goals.push({ account: 'vault', target: 600, deadline: date, contributions: [{ date, amount: 600 }] });
  s.recurring.push({ amount: 1000, due: date, frequency: 'yearly' });
  assert.equal(suggestion(s, 1000, date).shortfall, 500);
  assert.equal(suggestion(s, 10000, date).weights.t212, 10.25);
  assert.equal(suggestion(s, 10000, date).reserveGap, 500);
  s.balances.vault = 600;
  assert.equal(suggestion(s, 10000, date).reserveGap, 0);
  s.balances.vault = -400;
  const overdrawn = suggestion(s, 1000, date);
  assert.equal(overdrawn.overdraft, 400);
  assert.equal(overdrawn.shortfall, 1000);
  assert.equal(suggestion(s, 10000, date).weights.vault, 20);
});

test('forecast preserves debt and transfers monthly contributions out of cash while investment compounds', () => {
  const inputs = { cash: 5000, portfolio: -5000, contribution: 100, rate: 100, years: 1 };
  const end = project(inputs).at(-1);
  assert.equal(end.cash, 3800);
  assert.ok(end.portfolio > -3800);
  assert.equal(project({ ...inputs, contribution: 0 }).at(-1).amount, 0);
  assert.equal(project({ ...inputs, rate: 1e-14 }).at(-1).amount, 0);
  assert.throws(() => project({ ...inputs, rate: -100 }), /return/);
});

test('currency input tolerates iPhone decimal shortcuts and CSV text neutralises formula prefixes', () => {
  assert.equal(cents(',5'), 50);
  assert.equal(cents('1.'), 100);
  assert.equal(cents('-20000000000.00', 2), -2_000_000_000_000);
  assert.throws(() => cents('.'));
  assert.equal(spreadsheetText('\u200B=1+1'), "'\u200B=1+1");
  assert.equal(spreadsheetText('＋1'), "'＋1");
  assert.equal(spreadsheetText('Transport'), 'Transport');
});

test('Web Locks serialise mutations across readers of the same ledger key', async () => {
  if (!globalThis.navigator?.locks) return; // Browser smoke check exercises native Web Locks as well.
  const calls = [];
  await Promise.all([
    withStorageLock(async () => { calls.push('first starts'); await Promise.resolve(); calls.push('first ends'); }),
    withStorageLock(() => { calls.push('second'); }),
  ]);
  assert.deepEqual(calls, ['first starts', 'first ends', 'second']);
});

test('2.0 data migrates in place and round-trips paid bill dates and portfolio treatment', () => {
  const prior = initial();
  prior.version = 2;
  prior.balances.t212 = 10000;
  prior.recurring = [{ id: 'b', name: 'Phone', amount: 1500, due: date, frequency: 'monthly' }];
  const disk = memory(JSON.stringify(prior));
  const store = open(disk);
  assert.equal(store.error, undefined);
  assert.equal(store.state.version, VERSION);
  assert.equal(store.state.balances.t212, 10000);
  assert.deepEqual(store.state.recurring[0].paid, []);
  assert.equal(disk.getItem(ORIGINAL), null);
  const updated = structuredClone(store.state);
  updated.recurring[0].paid.push(date);
  editTransaction(updated, tx('x', 'income', 150, 't212', { portfolioResult: true }));
  assert.deepEqual(open(disk).write(updated), updated);
  updated.transactions[0].account = 'revolut';
  assert.throws(() => store.write(updated), /another tab/);
  assert.throws(() => validate(updated), /portfolio result/);
});

test('recorded dividends and broker fees change the portfolio without changing invested capital', () => {
  const s = initial();
  editTransaction(s, tx('deposit', 'transfer', 10000, 'revolut', { to: 't212' }));
  editTransaction(s, tx('dividend', 'income', 500, 't212', { portfolioResult: true }));
  editTransaction(s, tx('fee', 'expense', 125, 't212', { portfolioResult: true, category: 'Other' }));
  assert.equal(s.balances.t212, 10375);
  const flows = investmentFlows(s);
  assert.deepEqual(flows, { contributed: 10000, withdrawn: 0 });
  assert.equal(monthly(s, '2024-02').invested, 10000);
  assert.equal(s.balances.t212 - flows.contributed + flows.withdrawn, 375);
  assert.equal(monthly(s, '2024-02').income, 500);
  assert.equal(monthly(s, '2024-02').spending, 125);
});

test('marking recurring occurrences paid changes the planning budget without changing cash or future recurrence', () => {
  const s = initial();
  s.recurring = [{ name: 'Phone', due: '2024-01-31', frequency: 'monthly', amount: 1500, paid: ['2024-01-31', date] }];
  assert.deepEqual(upcomingBills(s.recurring, date, '2024-04-01').map(b => b.date), ['2024-03-31']);
  assert.equal(suggestion(s, 10000, date).billsGap, 0);
  assert.equal(net(s.balances), 0);
  s.recurring[0].paid = ['2024-01-31'];
  assert.equal(suggestion(s, 10000, date).billsGap, 1500);
});

test('payday uses available cash once across bills and goals and includes recent overdue payments', () => {
  const s = initial();
  s.balances.vault = 7500;
  s.balances.boi = 2000;
  s.goals = [
    { account: 'vault', target: 6500, deadline: '2024-03-15', contributions: [{ amount: 3000, date }] },
    { account: 'boi', target: 2500, deadline: '2024-03-15', contributions: [] },
  ];
  s.recurring = [
    { name: 'Overdue', due: '2024-02-01', frequency: 'yearly', amount: 1500, paid: [] },
    { name: 'Upcoming', due: '2024-03-02', frequency: 'yearly', amount: 2000, paid: [] },
    { name: 'Outside window', due: '2024-01-29', frequency: 'yearly', amount: 9999, paid: [] },
  ];
  assert.deepEqual(billOutlook(s.recurring, date).overdue.map(b => b.name), ['Overdue']);
  const result = suggestion(s, 10000, date);
  assert.equal(result.overdueTotal, 1500);
  assert.equal(result.billsGap, 0);
  assert.equal(result.goals, 6000);
  assert.equal(result.goalGap, 3000);
  assert.deepEqual(split(10000, result.weights), { vault: 2500, boi: 500, t212: 1000, revolut: 6000 });
  s.recurring[0].paid.push('2024-02-01');
  assert.equal(suggestion(s, 10000, date).goalGap, 1500);
});

test('format 3 records migrate without rebooking and format 4 backups validate saved plans', () => {
  const { plans: defaults, ...data } = initial();
  const prior = { ...data, version: 3 };
  editTransaction(prior, tx('x', 'income', 1700, 'boi'));
  const disk = memory(JSON.stringify(prior));
  const store = open(disk);
  assert.equal(store.error, undefined);
  assert.deepEqual(store.state, { ...prior, version: VERSION, plans: defaults });
  assert.deepEqual(store.state.plans, defaultPlans());

  const saved = structuredClone(store.state);
  saved.plans.investments = { years: 10, contribution: 250, rate: -2.5 };
  saved.plans.forecast = { years: 1, contribution: 535, rate: 8, income: 1000, spending: 600, extra: 0, scenario: 'optimistic' };
  store.write(saved);
  assert.deepEqual(open(disk).state, saved);

  const malformed = structuredClone(saved);
  malformed.plans.forecast.rate = 2;
  assert.throws(() => store.write(malformed, true), /forecast scenario/);
  assert.equal(disk.getItem(BEFORE_RESTORE), null);
  assert.deepEqual(open(disk).state, saved);
});
