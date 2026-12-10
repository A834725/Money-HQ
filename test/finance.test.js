import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY, balances, cents, split, editTransaction, net, history, monthly, goalProgress,
  nextBill, upcomingBills, reserved, investmentFlows, project, suggestion } from '../js/finance.js';
import { initial, open, validate } from '../js/storage.js';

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
  assert.equal(state.version, 2);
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
  assert.equal(disk.getItem(KEY + '.before-v2'), '{');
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
  assert.equal(result.weights.vault, 55);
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
