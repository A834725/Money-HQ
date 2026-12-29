export const KEY = 'moneyHQ.v1';
export const ACCOUNTS = {
  boi: ['Bank of Ireland', 'Savings', 'BOI'],
  revolut: ['Revolut', 'Everyday spending', 'R'],
  vault: ['Future expenses vault', 'Upcoming bills and purchases', 'V'],
  t212: ['Trading 212', 'Portfolio value', '212'],
};
// Custom accounts can take transfers without changing existing wage splits.
export const keys = ['boi', 'revolut', 'vault', 't212'];
export const ledgerKeys = Object.keys(ACCOUNTS);
export const balanceKeys = [...ledgerKeys, 'debt'];
export const isDebt = key => key === 'debt' || key.startsWith('loan-');
export const bankKeys = state => [...ledgerKeys, ...state.extras.filter(x => x.kind === 'bank').map(x => x.id)];
export const sources = { gift: 'Gift', winnings: 'Net winnings', refund: 'Refund', reimbursement: 'Reimbursement', other: 'Other income' };
export const goalIcons = { target: 'Target', plane: 'Holiday', shield: 'Safety net', bag: 'Purchase', home: 'Home' };
export const isFuel = label => label?.trim().toLowerCase() === 'fuel';
export const fuelCategory = state => state.categories.find(isFuel) || 'Fuel';
export const defaultPreferences = () => ({ nextPay: null, buffer: 0, hidden: [] });
export const defaultCategories = ['Food & coffee', 'Social', 'Transport', 'Fuel', 'Shopping', 'Golf & hobbies', 'Subscriptions', 'Other'];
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
  if (entry?.type === 'transfer' && (!bankKeys(state).includes(entry.account) || !bankKeys(state).includes(entry.to) || entry.account === entry.to)) {
    throw Error('Choose two different accounts for the transfer.');
  }
  const index = state.transactions.findIndex(t => t.id === id);
  const previous = state.transactions[index];
  if (!entry && !previous) throw Error('The transaction no longer exists.');
  // Keep the relationship when editing. Deleting a linked entry unwinds its
  // reservation or paid marker inside the same validated storage write.
  if (previous?.billId) {
    if (entry) entry = { ...entry, billId: previous.billId, billDue: previous.billDue };
    else {
      const bill = state.recurring.find(b => b.id === previous.billId);
      if (bill) bill.paid = bill.paid.filter(day => day !== previous.billDue);
    }
  }
  if (previous?.goalId && entry) entry = { ...entry, goalId: previous.goalId };
  if (previous?.type === 'pay') {
    for (const goal of state.goals) {
      if (!entry) goal.contributions = goal.contributions.filter(c => c.payId !== id);
      else for (const c of goal.contributions) if (c.payId === id) c.date = transactionDay(entry);
    }
  }
  const removed = previous ? impact(previous) : balances();
  const added = entry ? impact(entry) : balances();
  if (entry && entry.type !== 'pay' && !Object.hasOwn(state.balances, entry.account)) throw Error('Unknown account.');
  for (const key of Object.keys(state.balances)) state.balances[key] += (added[key] ?? 0) - (removed[key] ?? 0);
  if (index >= 0) state.transactions.splice(index, 1, ...(entry ? [entry] : []));
  else state.transactions.unshift(entry);
}
export const net = b => sum(Object.entries(b).map(([k, value]) => isDebt(k) ? -value : value));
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
  const result = { income: 0, wages: 0, oneOff: 0, reimbursements: 0, portfolioIncome: 0, sources: new Map(), spending: 0, savings: 0, invested: 0, categories: new Map() };
  for (const t of state.transactions) {
    if (!t.date.startsWith(month) || transactionDay(t) > through) continue;
    if (t.type === 'expense') {
      result.spending += t.amount;
      result.categories.set(t.category, (result.categories.get(t.category) || 0) + t.amount);
    }
    if (t.type === 'pay') {
      const booked = sum(Object.values(t.parts));
      result.income += booked;
      result.wages += booked;
    }
    if (t.type === 'income') {
      if (t.source === 'reimbursement') result.reimbursements += t.amount;
      else result.income += t.amount;
      if (t.portfolioResult) result.portfolioIncome += t.amount;
      else if (t.source !== 'reimbursement') {
        const source = t.source || 'other';
        result.oneOff += t.amount;
        result.sources.set(source, (result.sources.get(source) || 0) + t.amount);
      }
    }
    const delta = impact(t);
    if (['pay', 'transfer', 'income', 'expense'].includes(t.type)) {
      result.savings += delta.boi + delta.vault;
      if (!t.portfolioResult) result.invested += delta.t212;
    }
  }
  return result;
}
export function goalProgress(goal, date = today(), transactions = []) {
  const entries = goal.contributions.filter(c => c.date <= date);
  // A planned purchase achieves a savings goal. An emergency fund needs
  // replenishing after use, so its target tracks the remaining reserve.
  const spent = goal.kind === 'emergency' ? sum(transactions
    .filter(t => t.goalId === goal.id && transactionDay(t) <= date).map(t => t.amount)) : 0;
  const saved = sum(entries.map(c => c.amount)) - spent;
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
// Derive earmarks from the current ledger so backdating, editing and undo all agree.
// Same-day records replay oldest insertion first. A transfer carries tags only by choice.
export function fuelFunds(state, date = today()) {
  const funds = Object.fromEntries(bankKeys(state).map(k => [k, 0]));
  const events = state.transactions.filter(t => (t.fuel || t.carryFuel || isFuel(t.category)) && transactionDay(t) <= date)
    .reverse().sort((a, b) => transactionDay(a).localeCompare(transactionDay(b)));
  for (const t of events) {
    if (t.type === 'income') funds[t.account] += t.fuel;
    if (t.type === 'expense') funds[t.account] = Math.max(0, funds[t.account] - t.amount);
    if (t.type === 'transfer') {
      const moved = Math.min(t.amount, funds[t.account]);
      funds[t.account] -= moved;
      funds[t.to] += moved;
    }
  }
  return funds;
}
export function availableForGoal(state, account, date = today()) {
  return state.balances[account] - reserved(state, account, date) - fuelFunds(state, date)[account];
}
export function fuelStats(state, month, date = today()) {
  const limit = state.budgets.find(b => isFuel(b.category))?.amount || 0;
  const fills = state.transactions.filter(t => t.type === 'expense' && isFuel(t.category) && t.date.startsWith(month));
  const spent = sum(fills.map(t => t.amount));
  const funds = fuelFunds(state, date);
  const held = sum(Object.values(funds));
  const backed = sum(Object.entries(funds).map(([key, value]) =>
    Math.min(value, Math.max(0, state.balances[key] - reserved(state, key, date)))));
  return { limit, fills, spent, remaining: Math.max(0, limit - spent), funds, held, backed };
}
export function eventTotals(s, date = today()) {
  const sums = new Map();
  for (const t of s.transactions) {
    if (t.eventId && transactionDay(t) <= date) sums.set(t.eventId,(sums.get(t.eventId) || 0) + t.amount);
  }
  return (s.events || []).map(x => {
    const spent = sums.get(x.id) || 0;
    return { ...x, spent, left:Math.max(0,x.limit-spent) };
  });
}
export function spendingPlan(state, date = today()) {
  const fuel = fuelStats(state, date.slice(0, 7), date);
  const { nextPay, buffer } = state.preferences;
  const planned = Boolean(nextPay && nextPay >= date && daysBetween(date, nextPay) <= 366);
  const end = planned ? nextPay : shiftDay(date, 6);
  const days = daysBetween(date, end) + 1;
  const bills = upcomingBills(state.recurring, shiftDay(date, -30), end);
  const due = sum(bills.map(b => b.amount));
  const vaultFree = Math.max(0, state.balances.vault - reserved(state, 'vault', date) - fuel.funds.vault);
  const uncovered = Math.max(0, due - vaultFree);
  // Cover the unused monthly limit and a pro-rated allowance for any following months.
  let fuelNeed = fuel.remaining;
  let start = shiftDay(monthEnd(date), 1);
  while (start <= end) {
    const until = monthEnd(start);
    fuelNeed += Math.ceil(fuel.limit * (1 + daysBetween(start, until > end ? end : until)) / Number(until.slice(-2)));
    start = shiftDay(until, 1);
  }
  // Count a Revolut tag once, even when the balance has dropped below the tag.
  // Funds at other banks cover a budget only while backed by actual balances.
  const backedHere = Math.min(fuel.funds.revolut, Math.max(0, state.balances.revolut));
  const fundedElsewhere = fuel.backed - backedHere;
  const fuelGap = Math.max(0, fuelNeed - fundedElsewhere - fuel.funds.revolut);
  const protectedFuel = fuel.funds.revolut + fuelGap;
  const events = eventTotals(state,date).filter(x => x.end >= date && x.start <= end);
  const eventReserve = sum(events.map(x => x.left));
  const required = buffer + protectedFuel + uncovered + eventReserve;
  const balance = state.balances.revolut;
  const free = Math.max(0, balance - required);
  return { balance, due, bills, events, eventReserve, uncovered, buffer, protectedFuel, fuel, fuelNeed, fuelGap, days, end, planned,
    free, shortfall: Math.max(0, required - balance), daily: Math.floor(free / days),
    week: Number(BigInt(free) * BigInt(Math.min(days, 7)) / BigInt(days)) };
}
export const priorityGoals = state => [...state.goals].sort((a, b) =>
  (a.priority ?? 2) - (b.priority ?? 2) || (a.deadline || 'z').localeCompare(b.deadline || 'z'));
export function goalPace(goal, date = today(), transactions = []) {
  const p = goalProgress(goal, date, transactions);
  const weekly = goal.deadline ? Math.ceil(p.remaining / Math.max(1, daysBetween(date, goal.deadline) / 7)) : null;
  let status = 'No deadline';
  if (!p.remaining) status = 'Funded';
  else if (goal.deadline) {
    if (goal.deadline < date) status = 'Overdue';
    else if (goal.deadline === date) status = 'Due today';
    else if (!p.estimated) status = 'Building history';
    else if (p.estimated > goal.deadline) status = 'Behind pace';
    else status = daysBetween(p.estimated, goal.deadline) >= 7 ? 'Ahead' : 'On track';
  }
  return { ...p, weekly, status };
}
export function suggestion(state, amount, date = today(), targets = null) {
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > LIMIT) throw Error('Enter a positive pay amount.');
  const plan = spendingPlan(state, date);
  const windowEnd = shiftDay(date, 29);
  const unpaid = plan.end >= windowEnd ? plan.bills : upcomingBills(state.recurring, shiftDay(date, -30), windowEnd);
  const overdueTotal = sum(unpaid.filter(bill => bill.date < date).map(bill => bill.amount));
  const bills = sum(unpaid.map(bill => bill.amount));
  const savings = ['vault', 'boi'];
  // Restoring an underfunded savings reservation also backs that fuel tag.
  // Leave the same shortfall out of the Revolut top-up.
  const restoredFuel = sum(savings.map(key => Math.max(0, plan.fuel.funds[key] -
    Math.max(0, state.balances[key] - reserved(state, key, date)))));
  const dailyNeeds = Math.max(0, plan.buffer + plan.eventReserve + plan.protectedFuel - Math.min(restoredFuel, plan.fuelGap) - plan.balance);
  const needs = savings.map(account => {
    const earmarked = reserved(state, account, date) + plan.fuel.funds[account];
    const balance = state.balances[account];
    const available = Math.max(0, balance - earmarked);
    const billsDue = account === 'vault' ? bills : 0;
    const goals = priorityGoals(state).filter(g => g.account === account).map(g => {
      const p = goalProgress(g, date, state.transactions);
      return { priority: g.priority ?? 2, amount: targets?.get(g.id) ?? p.monthly ?? (g.kind === 'emergency' ? p.remaining : 0) };
    });
    const goal = sum(goals.map(g => g.amount));
    const reserve = Math.max(0, earmarked - Math.max(0, balance));
    const overdraft = earmarked || billsDue || goal ? Math.max(0, -balance) : 0;
    const billsGap = Math.max(0, billsDue - available);
    const goalGap = Math.max(0, goal - Math.max(0, available - billsDue));
    let spare = Math.max(0, available - billsDue);
    const priorities = goals.map(g => {
      const offset = Math.min(spare, g.amount);
      spare -= offset;
      return { account, priority: g.priority, need: g.amount - offset };
    });
    return { account, priorities, goal, reserve, overdraft, billsGap, goalGap, need: reserve + overdraft + billsGap + goalGap };
  });
  let remaining = 10000;
  const weights = { boi: 0, vault: 0, revolut: 0 };
  // Protect fuel money and the buffer, then cover bills and existing reservations.
  const queue = [{ account: 'revolut', need: dailyNeeds },
    ...needs.map(n => ({ account: n.account, need: n.need - n.goalGap })),
    ...needs.flatMap(n => n.priorities).sort((a, b) => a.priority - b.priority)];
  for (const { account, need } of queue) {
    // Round up to the nearest basis point, capped by the remaining share of this pay.
    const capped = BigInt(Math.min(need, amount));
    const units = Math.min(remaining, Number((capped * 10000n + BigInt(amount) - 1n) / BigInt(amount)));
    weights[account] += units;
    remaining -= units;
  }
  const defaults = percentageUnits(state.allocation);
  if (targets) {
    // Start from protected minimums. Fill the missing portions of the saved
    // split proportionally, using largest remainders for the final basis points.
    weights.t212 = 0;
    const gaps = keys.map(k => ({ k, gap:Math.max(0, defaults[k] - weights[k]) }));
    const total = sum(gaps.map(x => x.gap));
    if (total) {
      const pool = remaining;
      for (const x of gaps) {
        const part = Math.floor(pool * x.gap / total);
        weights[x.k] += part;
        x.rest = pool * x.gap % total;
        remaining -= part;
      }
      gaps.sort((a,b) => b.rest - a.rest).slice(0,remaining).forEach(x => weights[x.k]++);
    }
  } else {
    const investing = Math.min(remaining, defaults.t212);
    weights.t212 = investing;
    weights.revolut += remaining - investing;
  }
  for (const key of keys) weights[key] /= 100;
  const parts = split(amount, weights);
  const shortfall = Math.max(0, dailyNeeds - parts.revolut) + sum(needs.map(({ account, need }) => Math.max(0, need - parts[account])));
  return { weights, dailyNeeds, billsGap: needs[0].billsGap, overdueTotal, goals: sum(needs.map(n => n.goal)),
    goalGap: sum(needs.map(n => n.goalGap)), reserveGap: sum(needs.map(n => n.reserve)),
    overdraft: sum(needs.map(n => n.overdraft)), shortfall };
}
export function reserved(state, account, date = today()) {
  let total = 0;
  for (const goal of state.goals) {
    if (goal.account !== account) continue;
    for (const entry of goal.contributions) if (entry.date <= date) total += entry.amount;
  }
  for (const t of state.transactions) {
    if (t.goalId && t.account === account && transactionDay(t) <= date) total -= t.amount;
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
