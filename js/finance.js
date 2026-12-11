export const KEY = 'moneyHQ.v1';
export const ACCOUNTS = {
  boi: ['Bank of Ireland', 'Savings', 'BOI'],
  revolut: ['Revolut', 'Everyday spending', 'R'],
  vault: ['Future expenses vault', 'Upcoming bills and purchases', 'V'],
  t212: ['Trading 212', 'Portfolio value', '212'],
};
export const keys = Object.keys(ACCOUNTS);
export const balanceKeys = [...keys, 'debt'];
export const defaultCategories = ['Food & coffee', 'Social', 'Transport', 'Shopping', 'Golf & hobbies', 'Subscriptions', 'Other'];
export const scenarioRates = { conservative: 2, moderate: 5, optimistic: 8 };
export const defaultPlans = () => ({
  investments: { years: 5, contribution: 0, rate: 5 },
  forecast: { years: 5, scenario: 'moderate', income: 0, spending: 0, extra: 0, contribution: 0, rate: 5 },
});
export const sum = values => values.reduce((total, value) => total + value, 0);
export const balances = (value = 0) => Object.fromEntries(balanceKeys.map(key => [key, value]));
export const format = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });
export const euros = cents => (cents / 100).toFixed(2);
export const LIMIT = 1_000_000_000_000;
export function cents(value, limitMultiplier = 1) {
  const match = /^(-?)(?:(\d{1,11})(?:[.,](\d{0,2}))?|[.,](\d{1,2}))$/.exec(String(value).trim());
  if (!match) throw Error('Enter a euro amount with up to two decimal places.');
  const result = Number(match[2] || 0) * 100 + Number((match[3] || match[4] || '').padEnd(2, '0'));
  if (result > LIMIT * limitMultiplier) throw Error('Amount exceeds the supported range.');
  return match[1] && result ? -result : result;
}

const irishDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Dublin', year: 'numeric', month: '2-digit', day: '2-digit' });
export const today = () => irishDate.format(new Date());
export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01') return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}
const asDate = value => new Date(value + 'T12:00:00Z');
export const daysBetween = (a, b) => Math.round((asDate(b) - asDate(a)) / 86400000);
export function shiftDay(date, n) {
  const d = asDate(date);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function shiftMonth(date, n) {
  const d = asDate(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, end));
  return d.toISOString().slice(0, 10);
}
export const monthEnd = date => {
  const d = asDate(date.slice(0, 7) + '-01');
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
};
export const uid = () => crypto.randomUUID();

export function percentageUnits(weights) {
  const units = Object.fromEntries(keys.map(k => {
    const value = weights[k];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100 ||
        Math.abs(value * 100 - Math.round(value * 100)) > 1e-8) {
      throw Error('Enter percentages with up to two decimal places.');
    }
    return [k, Math.round(value * 100)];
  }));
  if (sum(Object.values(units)) !== 10000) throw Error('Allocation must total 100%.');
  return units;
}

export function split(amount, weights) {
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > LIMIT) throw Error('Enter a positive pay amount.');
  const units = percentageUnits(weights);
  const raw = keys.map(k => ({ k, product: BigInt(amount) * BigInt(units[k]) }));
  const parts = Object.fromEntries(raw.map(({ k, product }) => [k, Number(product / 10000n)]));
  const remaining = amount - sum(Object.values(parts));
  raw.sort((a, b) => Number(b.product % 10000n - a.product % 10000n));
  raw.slice(0, remaining).forEach(({ k }) => parts[k]++);
  return parts;
}

export function impact(t) {
  const delta = balances();
  switch (t.type) {
    case 'pay': Object.assign(delta, t.parts); break;
    case 'income': delta[t.account] = t.amount; break;
    case 'expense': delta[t.account] = -t.amount; break;
    case 'transfer': delta[t.account] = -t.amount; delta[t.to] = t.amount; break;
    case 'adjustment': delta[t.account] = t.amount; break;
  }
  return delta;
}
export function editTransaction(state, entry, id = entry?.id) {
  if (!id || (entry && entry.id !== id)) throw Error('Invalid transaction ID.');
  if (entry?.type === 'transfer' && (!keys.includes(entry.account) || !keys.includes(entry.to) || entry.account === entry.to)) {
    throw Error('Choose two different accounts for the transfer.');
  }
  const index = state.transactions.findIndex(t => t.id === id);
  const previous = state.transactions[index];
  if (!entry && !previous) throw Error('The transaction no longer exists.');
  const removed = previous ? impact(previous) : balances();
  const added = entry ? impact(entry) : balances();
  for (const key of balanceKeys) state.balances[key] += added[key] - removed[key];
  if (index >= 0) state.transactions.splice(index, 1, ...(entry ? [entry] : []));
  else state.transactions.unshift(entry);
}
export const net = b => sum(keys.map(k => b[k])) - b.debt;
export function history(state, dates) {
  const transactions = [...state.transactions].sort((a, b) => b.date.localeCompare(a.date));
  let index = 0;
  let amount = net(state.balances);
  return [...dates].sort().reverse().map(date => {
    while (index < transactions.length && transactions[index].date.slice(0, 10) > date) {
      amount -= net(impact(transactions[index++]));
    }
    return { date, amount };
  }).reverse();
}
export function historySeries(state, start, end) {
  const span = daysBetween(start, end);
  const dates = new Set([start, end]);
  if (span <= 100) {
    for (let day = 1; day < span; day++) dates.add(shiftDay(start, day));
  } else {
    for (const entry of state.transactions) {
      const day = transactionDay(entry);
      if (day > start && day < end) dates.add(day);
    }
    const interval = Math.ceil(span / 50);
    for (let day = interval; day < span; day += interval) dates.add(shiftDay(start, day));
  }
  const points = history(state, dates).map(p => ({
    ...p, position: span ? daysBetween(start, p.date) / span : 0.5,
  }));
  if (points.length <= 110) return points;
  const buckets = new Map();
  for (const point of points.slice(1, -1)) {
    const key = Math.floor(point.position * 50);
    const bucket = buckets.get(key) || { low: point, high: point };
    if (point.amount < bucket.low.amount) bucket.low = point;
    if (point.amount > bucket.high.amount) bucket.high = point;
    buckets.set(key, bucket);
  }
  return [points[0], ...[...buckets.values()].flatMap(({ low, high }) =>
    low === high ? [low] : low.date < high.date ? [low, high] : [high, low]), points.at(-1)];
}
export const transactionDay = t => t.date.slice(0, 10);
export function monthly(state, month, through = monthEnd(month)) {
  const result = { income: 0, spending: 0, savings: 0, invested: 0, categories: new Map() };
  for (const t of state.transactions) {
    if (!t.date.startsWith(month) || transactionDay(t) > through) continue;
    if (t.type === 'expense') {
      result.spending += t.amount;
      result.categories.set(t.category, (result.categories.get(t.category) || 0) + t.amount);
    }
    if (t.type === 'pay') result.income += sum(Object.values(t.parts));
    if (t.type === 'income') result.income += t.amount;
    const delta = impact(t);
    if (['pay', 'transfer', 'income', 'expense'].includes(t.type)) {
      result.savings += delta.boi + delta.vault;
      if (!t.portfolioResult) result.invested += delta.t212;
    }
  }
  return result;
}
export function goalProgress(goal, date = today()) {
  const entries = goal.contributions.filter(c => c.date <= date);
  const saved = sum(entries.map(c => c.amount));
  const remaining = Math.max(0, goal.target - saved);
  const months = goal.deadline ? Math.max(1, daysBetween(date, goal.deadline) / 30.4375) : null;
  const dates = [...new Set(entries.map(c => c.date))].sort();
  const pace = dates.length > 1 ? saved / Math.max(1, daysBetween(dates[0], date) / 30.4375) : 0;
  const days = pace ? Math.ceil(remaining / pace * 30.4375) : Infinity;
  return { saved, remaining, monthly: months ? Math.ceil(remaining / months) : null,
    estimated: !remaining ? date : days < 36525 ? shiftDay(date, days) : null };
}
export function nextBill(bill, date = today()) {
  let due = bill.due;
  if (due >= date) return due;
  if (bill.frequency === 'weekly') return shiftDay(due, Math.ceil(daysBetween(due, date) / 7) * 7);
  const months = (Number(date.slice(0, 4)) - Number(due.slice(0, 4))) * 12 + Number(date.slice(5, 7)) - Number(due.slice(5, 7));
  const period = bill.frequency === 'yearly' ? 12 : 1;
  let n = Math.floor(months / period) * period;
  if (shiftMonth(due, n) < date) n += period;
  return shiftMonth(due, n);
}
export function billOccurrences(bill, start, end) {
  const dates = [];
  let due = nextBill(bill, start);
  while (validDate(due) && due <= end) {
    dates.push(due);
    const following = shiftDay(due, 1);
    if (!validDate(following)) break;
    due = nextBill(bill, following);
  }
  return dates;
}
export function nextUnpaidBill(bill, start = today()) {
  const paid = new Set(bill.paid ?? []);
  let due = nextBill(bill, start);
  while (validDate(due) && paid.has(due)) {
    const following = shiftDay(due, 1);
    if (!validDate(following)) return null;
    due = nextBill(bill, following);
  }
  return validDate(due) ? due : null;
}
export function upcomingBills(recurring, start, end) {
  return recurring.flatMap(bill => {
    const paid = new Set(bill.paid ?? []);
    return billOccurrences(bill, start, end).filter(date => !paid.has(date)).map(date => ({ ...bill, date }));
  });
}
export function billOutlook(recurring, date = today()) {
  const bills = upcomingBills(recurring, shiftDay(date, -30), shiftDay(date, 29));
  return {
    overdue: bills.filter(bill => bill.date < date),
    upcoming: bills.filter(bill => bill.date >= date),
  };
}
export function suggestion(state, amount, date = today()) {
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > LIMIT) throw Error('Enter a positive pay amount.');
  const { overdue, upcoming } = billOutlook(state.recurring, date);
  const overdueTotal = sum(overdue.map(bill => bill.amount));
  const bills = overdueTotal + sum(upcoming.map(bill => bill.amount));
  const needs = ['vault', 'boi'].map(account => {
    const earmarked = reserved(state, account, date);
    const balance = state.balances[account];
    const available = Math.max(0, balance - earmarked);
    const billsDue = account === 'vault' ? bills : 0;
    const goal = sum(state.goals.filter(g => g.account === account).map(g => goalProgress(g, date).monthly || 0));
    const reserve = Math.max(0, earmarked - Math.max(0, balance));
    const overdraft = earmarked || billsDue || goal ? Math.max(0, -balance) : 0;
    const billsGap = Math.max(0, billsDue - available);
    const goalGap = Math.max(0, goal - Math.max(0, available - billsDue));
    return { account, goal, reserve, overdraft, billsGap, goalGap, need: reserve + overdraft + billsGap + goalGap };
  });
  let remaining = 10000;
  const weights = {};
  for (const { account, need } of needs) {
    // Round up to the nearest basis point, capped by the remaining share of this pay.
    const capped = BigInt(Math.min(need, amount));
    const units = Math.min(remaining, Number((capped * 10000n + BigInt(amount) - 1n) / BigInt(amount)));
    weights[account] = units / 100;
    remaining -= units;
  }
  const investing = Math.min(remaining, percentageUnits(state.allocation).t212);
  weights.t212 = investing / 100;
  weights.revolut = (remaining - investing) / 100;
  const parts = split(amount, weights);
  const shortfall = sum(needs.map(({ account, need }) => Math.max(0, need - parts[account])));
  return { weights, billsGap: needs[0].billsGap, overdueTotal, goals: sum(needs.map(n => n.goal)),
    goalGap: sum(needs.map(n => n.goalGap)), reserveGap: sum(needs.map(n => n.reserve)),
    overdraft: sum(needs.map(n => n.overdraft)), shortfall };
}
export function reserved(state, account, date = today()) {
  let total = 0;
  for (const goal of state.goals) {
    if (goal.account !== account) continue;
    for (const entry of goal.contributions) if (entry.date <= date) total += entry.amount;
  }
  return total;
}

export function allowance(budgets, spending, date) {
  const remaining = Math.max(0, sum(budgets.map(b => b.amount)) - spending);
  const days = daysBetween(date, monthEnd(date)) + 1;
  const daily = Math.floor(remaining / days);
  const upcoming = Number(BigInt(remaining) * BigInt(Math.min(days, 7)) / BigInt(days));
  return { daily, upcoming };
}

export function investmentFlows(state) {
  let contributed = 0, withdrawn = 0;
  for (const t of state.transactions) {
    if (t.type === 'adjustment' || t.portfolioResult) continue;
    const flow = impact(t).t212;
    contributed += Math.max(0, flow);
    withdrawn += Math.max(0, -flow);
  }
  return { contributed, withdrawn };
}
export function project({ cash, portfolio, income = 0, spending = 0, savings = income - spending, contribution, rate, years }) {
  if (![1, 5, 10].includes(years) || !Number.isFinite(rate) || rate < -99 || rate > 100) {
    throw Error('Use a supported horizon and an annual return between −99% and 100%.');
  }
  const logMonthlyRate = Math.log1p(rate / 100) / 12;
  const round = value => Math.sign(value) * Math.round(Math.abs(value));
  const liability = Math.min(0, portfolio);
  return Array.from({ length: years * 12 + 1 }, (_, month) => {
    const logGrowth = logMonthlyRate * month;
    const growth = Math.exp(logGrowth);
    const annuity = logMonthlyRate ? Math.expm1(logGrowth) / Math.expm1(logMonthlyRate) : month;
    const invested = Math.max(0, portfolio) * growth + contribution * annuity + liability;
    const liquid = cash + month * (savings - contribution);
    return { month, portfolio: round(invested), cash: liquid, amount: round(liquid + invested) };
  });
}
