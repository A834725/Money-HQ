import { editTransaction, transactionDay, split, nextBill, sum, availableForGoal, validDate,
  goalProgress, today, shiftDay, daysBetween, spendingPlan, isFuel, uid } from './finance.js';

// A payday reservation links an existing contribution to a wage. Purchases and
// bill payments are ordinary ledger expenses with one optional reference.
export function checkLinks(s) {
  const pay = new Map(s.transactions.filter(t => t.type === 'pay').map(t => [t.id, t]));
  const goals = new Map(s.goals.map(g => [g.id, g]));
  const bills = new Map(s.recurring.map(b => [b.id, new Set(b.paid)]));
  const events = new Map(s.events.map(x => [x.id,x]));
  const funded = new Set();
  const timeline = new Map();
  function change(id, day, value) {
    if (!timeline.has(id)) timeline.set(id, new Map());
    const days = timeline.get(id);
    days.set(day, (days.get(day) || 0) + value);
  }
  for (const g of s.goals) {
    for (const c of g.contributions) {
      change(g.id, c.date, c.amount);
      if (!c.payId) continue;
      const t = pay.get(c.payId);
      if (!t || funded.has(t.id) || transactionDay(t) !== c.date || c.amount > t.parts[g.account]) {
        throw Error('Check the linked goal. Its contribution must fit the pay split and use the pay date.');
      }
      funded.add(t.id);
    }
  }
  for (const t of s.transactions) {
    if (t.eventId) {
      const event = events.get(t.eventId), day = transactionDay(t);
      if (!event || day < event.start || day > event.end || t.type !== 'expense' || t.account !== 'revolut' ||
          t.goalId || t.billId || isFuel(t.category)) {
        throw Error('Event expenses need a Revolut purchase within the event dates. Keep fuel, goals and bills separate.');
      }
    }
    if (t.goalId) {
      const g = goals.get(t.goalId);
      if (!g || t.type !== 'expense' || t.account !== g.account || t.billId || isFuel(t.category)) {
        throw Error('A goal purchase must use its savings account and a category other than Fuel.');
      }
      change(g.id, transactionDay(t), -t.amount);
    }
    if (t.billId || t.billDue) {
      // Consume a copy of the marker to catch two expenses for the same occurrence.
      if (t.type !== 'expense' || t.account === 't212' || !bills.get(t.billId)?.delete(t.billDue)) {
        throw Error('This bill payment is duplicated or missing its paid date.');
      }
    }
  }
  for (const days of timeline.values()) {
    let held = 0;
    for (const day of [...days.keys()].sort()) {
      held += days.get(day);
      if (held < 0) throw Error('That would spend more than was reserved for this goal on the purchase date.');
    }
  }
}

export function recordPay(s, entry, { goalId, amount, nextPay } = {}) {
  if (entry.type !== 'pay' || s.transactions.some(t => t.id === entry.id)) throw Error('Check this pay cheque.');
  if (nextPay && (!validDate(nextPay) || nextPay <= entry.date || nextPay < today() || nextPay > shiftDay(today(), 366))) {
    throw Error('Choose a future payday within a year, after the date received.');
  }
  const goal = goalId && s.goals.find(g => g.id === goalId);
  if (goalId) {
    if (!goal || !Number.isSafeInteger(amount) || amount <= 0 ||
        amount > Math.min(entry.parts[goal.account], goalProgress(goal,today(),s.transactions).remaining)) {
      throw Error('Enter a contribution within the goal gap and the amount going to its account.');
    }
    if (amount > availableForGoal(s, goal.account) + entry.parts[goal.account]) {
      throw Error('That account has too little unreserved money after this split.');
    }
  }
  editTransaction(s, entry);
  if (goal) {
    goal.contributions.push({ id: uid(), date: entry.date, amount, payId: entry.id });
  }
  if (nextPay !== undefined) s.preferences.nextPay = nextPay || null;
  else if (s.preferences.nextPay <= entry.date) s.preferences.nextPay = null;
}

export function recordBill(s, id, due, expense, link = false) {
  const bill = s.recurring.find(b => b.id === id);
  if (!bill || !validDate(due) || nextBill(bill, due) !== due || bill.paid.includes(due)) {
    throw Error('This occurrence has already been paid or its schedule changed.');
  }
  const existing = s.transactions.find(t => t.id === expense.id);
  if (link) {
    if (!existing || existing.billId || existing.goalId || existing.eventId || existing.amount !== bill.amount ||
      Math.abs(daysBetween(transactionDay(existing), due)) > 7) throw Error('Choose an unlinked matching expense.');
    expense = existing;
  }
  if (expense.type !== 'expense' || expense.account === 't212' || (!link && existing)) throw Error('Choose a new expense.');
  bill.paid.push(due);
  editTransaction(s, { ...expense, billId: id, billDue: due });
}

export function goalFunds(s, g, date = today()) {
  const purchases = s.transactions.filter(t => t.goalId === g.id && transactionDay(t) <= date);
  const progress = goalProgress(g, date, purchases);
  const spent = sum(purchases.map(t => t.amount));
  return { ...progress, purchases, spent, held: g.kind === 'emergency' ? progress.saved : progress.saved - spent };
}

// Group same-day pay cheques into one payday. A manual date always wins.
// Past gaps describe the ledger and never create income or set dates.
export function payHistory(s, date = today()) {
  const pay = new Map();
  for (const t of s.transactions) {
    if (t.type !== 'pay' || transactionDay(t) > date) continue;
    const day = transactionDay(t);
    pay.set(day, (pay.get(day) || 0) + sum(Object.values(t.parts)));
  }
  const dates = [...pay.keys()].sort().slice(-8);
  const median = values => {
    const n = values.length;
    values.sort((a, b) => a - b);
    return n ? Math.round((values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2) : null;
  };
  const last = dates.at(-1);
  const gaps = dates.slice(1).map((d, i) => daysBetween(dates[i], d));
  const interval = gaps.length >= 2 ? median(gaps) : null;
  const estimate = interval && interval <= 366 ? shiftDay(last, interval) : null;
  return { last, count: dates.length, typical: median(dates.map(day => pay.get(day))),
    interval, estimate: estimate && estimate > date ? estimate : null };
}

// A read-only preview. Even the suggested amounts are booked only on form submit.
export function paydayPreview(s, value, weights, nextPay, date = today()) {
  const parts = split(value, weights);
  const balances = { ...s.balances };
  for (const [k, amount] of Object.entries(parts)) balances[k] += amount;
  const preferences = { ...s.preferences, nextPay: nextPay === undefined
    ? (s.preferences.nextPay > date ? s.preferences.nextPay : null) : nextPay || null };
  const after = { ...s, balances, preferences };
  return { parts, plan: spendingPlan(after, date), after };
}

export function reviewData(s, days = 7, end = today()) {
  if (![7, 30].includes(days) || !validDate(end)) throw Error('Choose a review period.');
  const start = shiftDay(end, 1 - days), prior = shiftDay(start, -days);
  const daily = Array.from({ length: days }, (_, i) => ({ day: shiftDay(start, i), spent: 0, count: 0 }));
  const categories = new Map();
  let spent = 0, previous = 0, wages = 0, other = 0, reimbursements = 0, count = 0;
  for (const t of s.transactions) {
    const day = transactionDay(t);
    if (day > end || day < prior) continue;
    if (day < start) {
      if (t.type === 'expense') previous += t.amount;
      continue;
    }
    if (t.type === 'pay') wages += sum(Object.values(t.parts));
    if (t.source === 'reimbursement') reimbursements += t.amount;
    else if (t.type === 'income') other += t.amount;
    if (t.type !== 'expense') continue;
    spent += t.amount;
    count++;
    categories.set(t.category, (categories.get(t.category) || 0) + t.amount);
    const bucket = daily[daysBetween(start, day)];
    bucket.spent += t.amount;
    bucket.count++;
  }
  const ranked = [...categories].sort((a,b) => b[1] - a[1]);
  return { start, end, days, daily, spent, previous, wages, other, reimbursements, count, ranked,
    retained: wages + other + reimbursements - spent, noSpend: daily.filter(d => !d.count).length };
}

// Use an explicit date before an estimate. Only actual wages inform cadence.
// For a payday preview the current cheque counts as one funding opportunity.
export function goalSchedule(s, goal, date = today(), withCurrent = false, history = payHistory(s,date)) {
  const p = goalProgress(goal,date,s.transactions);
  const step = history.interval;
  const planned = s.preferences.nextPay;
  const first = planned && planned >= date ? planned : history.estimate;
  if (!step || !goal.deadline || (!first && !withCurrent)) return null;
  const next = withCurrent && !(planned > date) ? shiftDay(date,step) : first;
  const future = next > goal.deadline ? 0 : 1 + Math.floor(daysBetween(next,goal.deadline)/step);
  const count = (withCurrent ? 1 : 0) + future;
  const each = count ? Math.ceil(p.remaining/count) : p.remaining;
  const typicalPart = history.typical > 0 ? split(history.typical,s.allocation)[goal.account] : 0;
  return { count, each, first:next, typicalPart, projected: p.saved + count*typicalPart };
}

export function fuelPattern(s, date = today()) {
  const fills = s.transactions.filter(t => t.type === 'expense' && isFuel(t.category) && transactionDay(t) <= date)
    .sort((a,b) => b.date.localeCompare(a.date)).slice(0,12);
  const dates = [...new Set(fills.map(transactionDay))];
  const average = fills.length ? Math.round(sum(fills.map(t => t.amount)) / fills.length) : 0;
  const interval = dates.length >= 3 ? Math.round(daysBetween(dates.at(-1), dates[0])/(dates.length-1)) : 0;
  const estimate = interval ? shiftDay(dates[0],interval) : null;
  const month = interval ? Math.round(sum(fills.map(t=>t.amount))/dates.length * 30.4375/interval) : 0;
  return {average,interval,estimate,month,count:fills.length};
}
