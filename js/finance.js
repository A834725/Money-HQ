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
export const sum = values => values.reduce((total, value) => total + value, 0);
export const balances = (value = 0) => Object.fromEntries(balanceKeys.map(key => [key, value]));
export const format = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });
export const euros = cents => (cents / 100).toFixed(2);
export const LIMIT = 1_000_000_000_000;
export function cents(value) {
  const match = /^(-?)(\d{1,11})(?:[.,](\d{1,2}))?$/.exec(String(value).trim());
  if (!match) throw Error('Enter a euro amount with up to two decimal places.');
  const result = Number(match[2]) * 100 + Number((match[3] || '').padEnd(2, '0'));
  if (result > LIMIT) throw Error('Amount exceeds the supported range.');
  return match[1] ? -result : result;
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
export const monthEnd = date => shiftDay(shiftMonth(date.slice(0, 7) + '-01', 1), -1);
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
  const previous = state.transactions.find(t => t.id === id);
  const removed = previous ? impact(previous) : balances();
  const added = entry ? impact(entry) : balances();
  for (const key of balanceKeys) state.balances[key] += added[key] - removed[key];
  state.transactions = state.transactions.filter(t => t.id !== id);
  if (entry) state.transactions.unshift(entry);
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
export function monthly(state, month) {
  const result = { income: 0, spending: 0, savings: 0, invested: 0, categories: new Map() };
  for (const t of state.transactions) {
    if (!t.date.startsWith(month)) continue;
    if (t.type === 'expense') {
      result.spending += t.amount;
      result.categories.set(t.category, (result.categories.get(t.category) || 0) + t.amount);
    }
    if (t.type === 'pay' || t.type === 'income') result.income += t.amount;
    const delta = impact(t);
    if (['pay', 'transfer', 'income', 'expense'].includes(t.type)) {
      result.savings += delta.boi + delta.vault;
      result.invested += delta.t212;
    }
  }
  return result;
}
export function goalProgress(goal, date = today()) {
  const saved = sum(goal.contributions.filter(c => c.date <= date).map(c => c.amount));
  const remaining = Math.max(0, goal.target - saved);
  const months = goal.deadline ? Math.max(1, daysBetween(date, goal.deadline) / 30.4375) : null;
  const first = goal.contributions.map(c => c.date).sort()[0];
  const pace = first ? saved / Math.max(1, daysBetween(first, date) / 30.4375) : 0;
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
export function upcomingBills(recurring, start, end) {
  return recurring.flatMap(bill => {
    const dates = [];
    let due = nextBill(bill, start);
    while (due <= end) {
      dates.push({ ...bill, date: due });
      due = nextBill(bill, shiftDay(due, 1));
    }
    return dates;
  });
}
export function suggestion(state, amount, date = today()) {
  const bills = sum(upcomingBills(state.recurring, date, shiftDay(date, 29)).map(b => b.amount));
  const billsGap = Math.max(0, bills - Math.max(0, state.balances.vault - reserved(state, 'vault')));
  const goalNeed = account => sum(state.goals.filter(g => g.account === account)
    .map(g => goalProgress(g, date).monthly || 0));
  const vaultGoals = goalNeed('vault');
  const boiGoals = goalNeed('boi');
  const billWeight = Math.min(100, Math.ceil(billsGap / amount * 100));
  const vault = Math.min(100, billWeight + Math.ceil(vaultGoals / amount * 100));
  const boi = Math.min(100 - vault, Math.ceil(boiGoals / amount * 100));
  const t212 = Math.min(100 - vault - boi, Math.floor(state.allocation.t212));
  return { weights: { vault, boi, t212, revolut: 100 - vault - boi - t212 },
    billsGap, goals: vaultGoals + boiGoals };
}
export const reserved = (state, account) => sum(state.goals.filter(g => g.account === account)
  .flatMap(g => g.contributions.map(c => c.amount)));
export function investmentFlows(state) {
  let contributed = 0, withdrawn = 0;
  for (const t of state.transactions) {
    if (t.type === 'adjustment') continue;
    const flow = impact(t).t212;
    contributed += Math.max(0, flow);
    withdrawn += Math.max(0, -flow);
  }
  return { contributed, withdrawn };
}
export function project({ cash, portfolio, income = 0, spending = 0, savings = income - spending, contribution, rate, years }) {
  const monthlyRate = (1 + rate / 100) ** (1 / 12) - 1;
  return Array.from({ length: years * 12 + 1 }, (_, month) => {
    const growth = (1 + monthlyRate) ** month;
    const invested = portfolio * growth + contribution * (monthlyRate ? (growth - 1) / monthlyRate : month);
    return { month, portfolio: Math.round(invested), amount: Math.round(cash + month * (savings - contribution) + invested) };
  });
}
