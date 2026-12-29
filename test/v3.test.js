import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY, editTransaction, net, monthly, history, split, fuelFunds, fuelStats, spendingPlan,
  availableForGoal, goalPace, priorityGoals, suggestion, bankKeys, shiftDay } from '../js/finance.js';
import { PRE_V3, VERSION, initial, open, validate } from '../js/storage.js';
import { calendarEvents, reportData } from '../js/reports.js';
import { previewStatement, importEntry } from '../js/statement.js';

const date = '2024-06-10';
const month = date.slice(0, 7);
const tx = (id, type, amount, values = {}) => ({ id, type, amount, date, account: 'revolut', note: '', ...values });
const goal = (account, priority = 2) => ({
  id: account, name: 'Target', account, kind: 'standard', priority, icon: 'plane',
  deadline: shiftDay(date, 14), target: 12000, contributions: [],
});
const gift = tx('gift', 'income', 12000, { source: 'gift', fuel: 9000 });
const cost = tx('fill', 'expense', 1950, { category: 'Fuel' });
const bill = { id: '1', name: 'Bill', due: date, frequency: 'monthly', amount: 3000, paid: [] };

test('upgrading format 4 preserves balances, history, saved plans and the original JSON', () => {
  const prior = initial();
  prior.version = 4;
  delete prior.preferences;
  delete prior.extras;
  prior.plans.forecast.extra = 2345;
  prior.categories = ['Food', 'Transport'];
  prior.balances.boi = 12345;
  prior.transactions = [tx('old', 'expense', 250, { category: 'Transport' })];
  const raw = JSON.stringify(prior);
  const items = new Map([[KEY, raw]]);
  const disk = { getItem: k => items.get(k) ?? null, setItem: (k,v) => items.set(k,v) };
  const migrated = open(disk);
  assert.equal(migrated.error, undefined);
  assert.equal(migrated.state.version, VERSION);
  assert.deepEqual(migrated.state.balances, prior.balances);
  assert.deepEqual(migrated.state.transactions, prior.transactions);
  assert.deepEqual(migrated.state.categories, ['Food', 'Transport', 'Fuel']);
  assert.deepEqual(migrated.state.extras, []);
  assert.deepEqual(bankKeys(migrated.state), ['boi', 'revolut', 'vault', 't212']);
  assert.equal(migrated.state.plans.forecast.extra, 2345);
  assert.equal(open(disk).preV3(), raw);
  assert.deepEqual(validate(JSON.parse(items.get(KEY))), migrated.state);
  items.clear();
  items.set(KEY, raw);
  const failed = open({ ...disk, setItem: k => { if (k === PRE_V3) throw Error('Storage full'); } });
  assert.match(failed.error, /Storage full/);
  assert.equal(items.get(KEY), raw);
  assert.throws(() => failed.write(initial()), /Restore/);
});

test('one-offs update the receiving bank once, leaving wages, split and net invested unchanged', () => {
  const s = initial();
  const weights = { ...s.allocation };
  const pay = { id: 'pay', date, type: 'pay', amount: 23001, parts: split(23001, weights), note: '' };
  for (const t of [pay, gift, tx('win', 'income', 3000, { account: 'boi', source: 'winnings' }), cost]) editTransaction(s, t);
  const t = monthly(s, month);
  assert.equal(t.wages, pay.amount);
  assert.equal(t.income, pay.amount + 15000);
  assert.equal(t.oneOff, 15000);
  assert.equal(t.invested, pay.parts.t212);
  assert.deepEqual(Object.fromEntries(t.sources), { winnings: 3000, gift: 12000 });
  assert.deepEqual(s.allocation, weights);
  assert.equal(s.balances.revolut, pay.parts.revolut + 10050);
  assert.equal(s.balances.boi, pay.parts.boi + 3000);
  assert.equal(net(s.balances), t.income - t.spending);
  assert.equal(history(s, ['2024-06-09'])[0].amount, 0);
  assert.deepEqual(validate(JSON.parse(JSON.stringify(s))), s);
});

test('fuel tags follow only opted-in transfers and the actual account used to pay', () => {
  const s = initial();
  editTransaction(s, gift);
  const move = tx('move', 'transfer', 6000, { to: 'boi' });
  editTransaction(s, move);
  assert.equal(fuelFunds(s, date).boi, 0);
  editTransaction(s, { ...move, carryFuel: true });
  assert.equal(availableForGoal(s, 'boi', date), 0);
  editTransaction(s, cost);
  assert.deepEqual(fuelFunds(s, date), { revolut: 1050, boi: 6000, vault: 0, t212: 0 });
  editTransaction(s, { ...cost, account: 'boi' });
  assert.deepEqual(fuelFunds(s, date), { revolut: 3000, boi: 4050, vault: 0, t212: 0 });
  editTransaction(s, null, move.id);
  assert.equal(fuelFunds(s, date).revolut, 9000);
  assert.equal(fuelFunds(s, date).boi, 0);
  editTransaction(s, null, cost.id);
  assert.equal(net(s.balances), gift.amount);
  editTransaction(s, null, gift.id);
  assert.equal(fuelStats(s, month, date).held, 0);
  assert.equal(net(s.balances), 0);
});

test('fill-ups before a gift do not use it and unused fuel carries to the next month', () => {
  const s = initial();
  s.budgets.push({ category: 'Fuel', amount: 10000 });
  editTransaction(s, cost);
  editTransaction(s, gift);
  assert.equal(fuelFunds(s, date).revolut, 9000);
  editTransaction(s, { ...gift, date: shiftDay(date,-1) });
  assert.equal(fuelFunds(s, date).revolut, 7050);
  const f = fuelStats(s, '2024-07', '2024-07-01');
  assert.equal(f.held, 7050);
  assert.equal(f.spent, 0);
  assert.equal(f.remaining, 10000);
  editTransaction(s, { ...cost, amount: 12345 });
  assert.equal(fuelStats(s, month, date).remaining, 0);
  assert.equal(fuelFunds(s, date).revolut, 0);
});

test('safe spending protects fuel, buffer and uncovered bills without duplicating reservations', () => {
  const s = initial();
  s.preferences.buffer = 500;
  s.preferences.nextPay = '2024-06-14';
  s.balances.vault = 2500;
  s.goals = [{ ...goal('vault'), contributions: [{ id:'c', amount: 1500, date }] }];
  s.recurring = [bill];
  editTransaction(s, gift);
  s.budgets = [{ category: 'Fuel', amount: 9200 }];
  const p = spendingPlan(s, date);
  assert.equal(p.days, 5);
  assert.equal(p.protectedFuel, 9200);
  assert.equal(p.uncovered, 2000);
  assert.equal(p.free, 300);
  assert.equal(p.daily, 60);
  assert.equal(p.week, 300);
  editTransaction(s, cost);
  assert.equal(spendingPlan(s, date).free, 300);
  s.recurring[0] = { ...bill, paid: [date] };
  assert.equal(spendingPlan(s, date).free, 2300);
  s.balances.revolut = 1000;
  const low = spendingPlan(s, date);
  assert.equal(low.shortfall, 9200 - cost.amount + 500 - 1000);
  assert.equal(low.free, 0);
  assert.ok(low.fuel.backed < low.fuel.held);
});

test('fuel in a separate account offsets the budget once and cannot fund a goal or bill too', () => {
  const s = initial();
  s.balances.revolut = 10000;
  s.recurring = [bill];
  s.budgets = [{ category: 'Fuel', amount: 10000 }];
  editTransaction(s, { ...gift, account: 'vault' });
  assert.equal(availableForGoal(s, 'vault', date), 3000);
  const plan = spendingPlan(s, date);
  assert.equal(plan.uncovered, 0);
  assert.equal(plan.protectedFuel, 1000);
  assert.equal(plan.free, 9000);
  editTransaction(s, { ...cost, account: 'vault' });
  assert.equal(spendingPlan(s, date).free, 9000);
});

test('spending horizon includes the next partial month and ignores stale pay dates', () => {
  const s = initial();
  s.budgets = [{ category: 'Fuel', amount: 3100 }];
  s.preferences.nextPay = '2024-07-03';
  assert.equal(spendingPlan(s, '2024-06-30').protectedFuel, 3400);
  assert.equal(spendingPlan(s, '2024-07-04').days, 7);
  assert.equal(spendingPlan(s, '2024-07-04').planned, false);
});

test('payday first protects fuel, buffer and bills, then funds goals in priority order', () => {
  const s = initial();
  s.preferences.buffer = 500;
  s.budgets = [{ category: 'Fuel', amount: 1000 }];
  s.recurring = [bill];
  s.goals = [goal('vault', 3), goal('boi', 1)];
  assert.equal(goalPace(s.goals[0], date).weekly, 6000);
  assert.equal(priorityGoals(s)[0].account, 'boi');
  const offer = suggestion(s, 10000, date);
  assert.deepEqual(offer.weights, { revolut: 15, vault: 30, boi: 55, t212: 0 });
  assert.equal(offer.shortfall, 18500);
  assert.equal(net(s.balances), 0);
  s.preferences.nextPay = '2024-07-12';
  assert.equal(suggestion(s, 10000, date).billsGap, 6000);
});

test('invalid fuel tags, destinations, sources and malformed settings are rejected', () => {
  const s = initial();
  for (const t of [
    { ...gift, fuel: 13000 }, { ...gift, fuel: 0 }, { ...gift, account: 't212' },
    { ...gift, source: 'pay' }, { ...cost, fuel: 1 }, { ...gift, account: 'cash' },
    tx('move','transfer',10,{to:'t212',carryFuel:true}),
  ]) assert.throws(() => validate({ ...s, transactions: [t] }), /Invalid/);
  for (const part of [{ buffer: -1 }, { nextPay: '2024-02-31' }, { hidden: ['goals', 'goals'] }]) {
    assert.throws(() => validate({ ...s, preferences: { ...s.preferences, ...part } }), /Invalid/);
  }
  assert.throws(() => validate({ ...s, extras: [{ kind:'bank', id:'loan-a', name:'Bank' }] }), /Invalid/);
});

test('optional bank transfers preserve net worth and liabilities reduce it', () => {
  const s = initial();
  s.extras = [{ kind: 'bank', id:'bank-1', name:'Test' }, { kind:'loan', id:'loan-1', name:'Loan' }];
  Object.assign(s.balances, { 'bank-1': 8000, 'loan-1': 5000 });
  editTransaction(s, tx('t', 'transfer', 3000, { account: 'bank-1', to:'revolut' }));
  assert.equal(net(validate(s).balances), 3000);
  assert.equal(s.balances['bank-1'], 5000);
  editTransaction(s, null, 't');
  assert.equal(s.balances['bank-1'], 8000);
  assert.equal(monthly(s, month).income, 0);
});

test('CSV preview handles quotes, duplicate bank movements and incompatible rows without posting', () => {
  const s = initial();
  editTransaction(s, gift);
  const header = 'Completed Date,Description,Amount,State,Currency,Fee\n';
  const results = previewStatement(header + [
    '10/06/2024,"Test, ""one""",120,COMPLETED,EUR,0',
    '2024-06-10 13:15:00,Fuel,-19.50,COMPLETED,EUR,0',
    '2024-06-10,"Different\nnote","-19,50",settled,EUR,0',
    '2024-06-10,FX,110,COMPLETED,GBP,0',
    '2024-06-10,Pending,1,pending,EUR,0',
    '2024-06-11,Future,5,booked,EUR,0',
    '2024-06-10,Fee,1,booked,EUR,1',
  ].join('\n'), s, 'revolut', date);
  assert.equal(results[0].duplicate, true);
  assert.equal(results[0].t.note, 'Test, "one"');
  assert.equal(results[1].duplicate, false);
  assert.equal(results[2].duplicate, true);
  assert.ok(results.slice(3).every(x => x.error));
  assert.equal(s.transactions.length, 1);
  assert.equal(importEntry(results[1], 'Fuel', s.categories).amount, 1950);
  assert.throws(() => importEntry(results[0], 'pay', s.categories));
  assert.throws(() => previewStatement('Date,Note,Amount EUR,Bank of Ireland split EUR\n1,2,3,4', s, 'revolut'), /backup/);
  assert.throws(() => previewStatement(header + '"unclosed', s, 'revolut'), /quote/);
});

test('calendar and report separate plans, transfers, income and fuel from balance corrections', () => {
  const s = initial();
  s.recurring = [bill];
  s.preferences.nextPay = date;
  s.goals = [goal('vault')];
  for (const t of [gift, cost, tx('move','transfer', 500, { to: 'boi' }), tx('fix','adjustment', 125)]) editTransaction(s,t);
  const events = calendarEvents(s, month);
  assert.equal(events.get(date).length, 6);
  assert.equal(events.get(s.goals[0].deadline)[0].detail, 'Goal deadline');
  const r = reportData(s, month);
  assert.equal(r.totals.income, 12000);
  assert.equal(r.fuel, 1950);
  assert.equal(r.totals.spending, 1950);
  assert.equal(r.totals.savings, 500);
  assert.equal(r.change, 10175);
  assert.equal(r.closing, net(s.balances));
});

test('restoring an underfunded savings tag does not also demand the same top-up in Revolut', () => {
  const s = initial();
  s.budgets = [{ category: 'Fuel', amount: 9000 }];
  editTransaction(s, { ...gift, account: 'boi' });
  editTransaction(s, tx('spent','expense', 8000, { category: 'Food', account: 'boi' }));
  assert.equal(spendingPlan(s, date).shortfall, 5000);
  const review = suggestion(s, 5000, date);
  assert.equal(review.reserveGap, 5000);
  assert.equal(review.dailyNeeds, 0);
  assert.equal(review.shortfall, 0);
  assert.equal(review.weights.boi, 100);
});
