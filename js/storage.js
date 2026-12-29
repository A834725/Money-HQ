import { ledgerKeys, bankKeys, sources, goalIcons, isDebt, isFuel, defaultPreferences, KEY, LIMIT, keys, balanceKeys, balances, defaultCategories, defaultPlans, scenarioRates,
  validDate, today, percentageUnits, sum } from './finance.js';

import { checkLinks } from './cycle.js';

export const VERSION = 6;
const JOURNAL = KEY + '.undo-v4';
export const PRE_V4 = KEY + '.before-v4';
export const PRE_V3 = KEY + '.before-v3';
export const ORIGINAL = KEY + '.before-v2';
export const BEFORE_RESTORE = KEY + '.before-restore';

export function withStorageLock(task) {
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request(KEY, task) : Promise.resolve().then(task);
}
export const initial = () => ({
  version: VERSION, balances: balances(), extras: [], preferences: defaultPreferences(), allocation: { boi: 40, revolut: 30, vault: 20, t212: 10 },
  transactions: [], events: [], goals: [], budgets: [], recurring: [], presets: [], categories: [...defaultCategories],
  appearance: 'auto', privacy: false, investmentBasis: null, historyStart: today(), plans: defaultPlans(),
});
const fail = label => { throw Error('Invalid ' + label + ' in Money HQ data.'); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = (value, label, min = -LIMIT, max = LIMIT) =>
  Number.isSafeInteger(value) && value >= min && value <= max ? value : fail(label);
const string = (value, label, max = 300, empty = false) =>
  typeof value === 'string' && value.length <= max && (empty || value.trim()) ? value : fail(label);
const oneOf = (value, options, label) => options.includes(value) ? value : fail(label);
const list = (value, label) => Array.isArray(value) && value.length <= 25000 ? value : fail(label);
const id = value => string(value, 'record ID', 100);
const date = value => validDate(value) ? value : fail('date');
const past = value => date(value) <= today() ? value : fail('future ledger date');
const byKeys = (value, ids, parse) => {
  if (!object(value)) fail('account values');
  return Object.fromEntries(ids.map(k => [k, parse(value[k], k)]));
};
function allocation(value) {
  const result = byKeys(value, keys, v => v);
  percentageUnits(result);
  return result;
}
function unique(items, key = x => x.id) {
  if (new Set(items.map(key)).size !== items.length) fail('duplicate records');
  return items;
}
function ledgerDate(value) {
  if (validDate(value)) return past(value);
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
      validDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString() === value) {
    // Preserve the timestamp, using the original UTC calendar date for legacy ledger grouping.
    if (value.slice(0, 10) <= today()) return value;
  }
  return fail('transaction date');
}
function transaction(t, accounts = ledgerKeys, all = balanceKeys) {
  if (!object(t)) fail('transaction');
  const type = oneOf(t.type, ['pay', 'expense', 'income', 'transfer', 'adjustment'], 'transaction type');
  const result = {
    id: id(t.id), type, date: ledgerDate(t.date),
    amount: integer(t.amount, 'transaction amount', type === 'adjustment' ? -2 * LIMIT : t.legacy === true ? 0 : 1, type === 'adjustment' ? 2 * LIMIT : LIMIT),
    note: string(t.note ?? '', 'note', t.legacy === true ? 100000 : 300, true),
  };
  if (t.legacy === true) result.legacy = true;
  if (t.checked !== undefined) result.checked = oneOf(t.checked, [true], 'review marker');
  if (type === 'pay') {
    result.parts = byKeys(t.parts, keys, (v, k) => integer(v, k, result.legacy ? -LIMIT : 0));
    if (!result.legacy && sum(Object.values(result.parts)) !== result.amount) fail('payday split');
  } else {
    result.account = oneOf(t.account, type === 'adjustment' ? all : accounts, 'account');
  }
  if (type === 'transfer') result.to = oneOf(t.to, accounts.filter(k => k !== result.account), 'destination');
  if (type === 'expense') result.category = string(t.category, 'category', 80);
  if (t.portfolioResult !== undefined) {
    if (t.portfolioResult !== true || result.account !== 't212' || !['income', 'expense'].includes(type)) fail('portfolio result');
    result.portfolioResult = true;
  }
  if (t.billId !== undefined || t.billDue !== undefined) {
    result.billId = id(t.billId);
    result.billDue = date(t.billDue);
  }
  if (t.eventId !== undefined) result.eventId = id(t.eventId);
  if (t.goalId !== undefined) result.goalId = id(t.goalId);
  if (t.source !== undefined) {
    if (type !== 'income' || result.portfolioResult) fail('income source');
    result.source = oneOf(t.source, Object.keys(sources), 'income source');
  }
  if (t.fuel !== undefined) {
    if (type !== 'income' || t.account === 't212') fail('fuel reservation');
    result.fuel = integer(t.fuel, 'fuel amount', 1, t.amount);
  }
  if (t.carryFuel !== undefined) {
    if (type !== 'transfer' || t.carryFuel !== true || [t.account, t.to].includes('t212')) fail('fuel transfer');
    result.carryFuel = true;
  }
  return result;
}
function migrate(old) {
  function convert(value, label) {
    if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > LIMIT / 100) fail(label);
    // Convert the shortest decimal representation of the old number and round ties away from zero.
    const [digits, exponent = '0'] = Math.abs(value).toString().split('e');
    const [whole, fraction = ''] = digits.split('.');
    const scale = 2 + Number(exponent) - fraction.length;
    const coefficient = BigInt(whole + fraction);
    const divisor = scale < 0 ? 10n ** BigInt(-scale) : 1n;
    const rounded = scale < 0 ? (coefficient + divisor / 2n) / divisor : coefficient * 10n ** BigInt(scale);
    return integer(value < 0 ? -Number(rounded) : Number(rounded), label);
  }
  const oldAllocation = byKeys(old.allocation, keys, (v, k) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) fail(k);
    return v;
  });
  const result = initial();
  result.balances = byKeys(old.balances, balanceKeys, convert);
  try { result.allocation = allocation(oldAllocation); } catch { /* An incomplete legacy allocation cannot be used. */ }
  result.transactions = list(old.transactions, 'transactions').map((t, i) => {
    if (!object(t)) fail('legacy transaction');
    const type = oneOf(t.type, ['pay', 'expense'], 'legacy transaction type');
    return transaction({
      id: 'legacy-' + i, legacy: true, type, date: t.date, amount: convert(t.amount, 'amount'),
      account: 'revolut', category: t.category, note: t.note,
      parts: type === 'pay' ? byKeys(t.parts, keys, convert) : undefined,
    });
  });
  result.categories = [...new Set([...result.categories, ...result.transactions.filter(t => t.type === 'expense').map(t => t.category)])];
  return result;
}
function projection(value) {
  if (!object(value)) fail('projection assumptions');
  const { rate } = value;
  if (!Number.isFinite(rate) || rate < -99 || rate > 100 || Math.abs(rate * 10 - Math.round(rate * 10)) > 1e-8) {
    fail('annual return assumption');
  }
  return { years: oneOf(value.years, [1, 5, 10], 'projection horizon'),
    contribution: integer(value.contribution, 'monthly investment', 0), rate };
}
function plans(value) {
  if (!object(value)) fail('plans');
  const forecast = projection(value.forecast);
  const { scenario, income, spending, extra } = value.forecast;
  if (scenario !== 'custom' && (!Object.hasOwn(scenarioRates, scenario) || forecast.rate !== scenarioRates[scenario])) {
    fail('forecast scenario');
  }
  return { investments: projection(value.investments), forecast: { ...forecast, scenario,
    income: integer(income, 'monthly income', 0), spending: integer(spending, 'monthly spending', 0),
    extra: integer(extra, 'additional monthly savings', 0) } };
}
export function validate(data) {
  if (!object(data)) fail('backup');
  if (data.version === undefined || data.version === 1) return validate(migrate(data));
  if (![2, 3, 4, 5, VERSION].includes(data.version)) fail('schema version');
  const current = data.version >= 5;
  const extras = current ? unique(list(data.extras, 'extra accounts').map(x => {
    if (!object(x)) fail('extra account');
    const kind = oneOf(x.kind, ['bank', 'asset', 'loan'], 'account kind');
    if (!id(x.id).startsWith(kind + '-') || !/^[a-z0-9-]+$/.test(x.id)) fail('extra account ID');
    return { id: x.id, kind, name: string(x.name, 'account name', 48) };
  })) : [];
  if (extras.length > 50) fail('account count');
  const accounts = current ? bankKeys({ extras }) : keys;
  const all = current ? [...balanceKeys, ...extras.map(x => x.id)] : [...keys, 'debt'];
  const prefs = current ? data.preferences : defaultPreferences();
  if (!object(prefs)) fail('preferences');
  const preferences = {
    buffer: integer(prefs.buffer, 'minimum buffer', 0),
    nextPay: prefs.nextPay === null ? null : date(prefs.nextPay),
    hidden: unique(list(prefs.hidden, 'dashboard').map(v =>
      oneOf(v, ['accounts', 'month', 'goals', 'recent', 'insight'], 'dashboard item')), v => v),
  };
  let contributionCount = 0;
  let paymentCount = 0;
  const result = {
    version: VERSION,
    extras, preferences,
    events: unique(list(data.events ?? [], 'events').map(x => {
      if (!object(x) || date(x.start) > date(x.end)) fail('event dates');
      return {id:id(x.id), name:string(x.name,'event name',80), start:x.start, end:x.end,
        limit:integer(x.limit,'event budget',1)};
    })),
    balances: byKeys(data.balances, all, (v, k) => integer(v, k, isDebt(k) ? 0 : -LIMIT)),
    allocation: allocation(data.allocation),
    transactions: unique(list(data.transactions, 'transactions').map(t => transaction(t, accounts, all))),
    categories: unique(list(data.categories, 'categories').map(v => string(v, 'category', 80)), x => x),
    goals: unique(list(data.goals, 'goals').map(g => {
      if (!object(g)) fail('goal');
      const entries = list(g.contributions, 'contributions');
      contributionCount += entries.length;
      if (contributionCount > 25000) fail('total contribution count');
      return { id: id(g.id), name: string(g.name, 'goal name', 80), kind: oneOf(g.kind, ['standard', 'emergency'], 'goal type'),
        target: integer(g.target, 'goal target', 1), account: oneOf(g.account, ['boi', 'vault'], 'goal account'),
        priority: integer(g.priority ?? (g.kind === 'emergency' ? 1 : 2), 'goal priority', 1, 3),
        icon: oneOf(g.icon ?? (g.kind === 'emergency' ? 'shield' : 'target'), Object.keys(goalIcons), 'goal icon'),
        deadline: g.deadline === null ? null : date(g.deadline),
        contributions: unique(entries.map(c => {
          if (!object(c)) fail('contribution');
          return { id: id(c.id), date: past(c.date), amount: integer(c.amount, 'contribution', 1),
            ...(c.payId !== undefined ? { payId: id(c.payId) } : {}) };
        })) };
    })),
    recurring: unique(list(data.recurring, 'recurring expenses').map(b => {
      if (!object(b)) fail('recurring expense');
      const paid = list(b.paid === undefined ? [] : b.paid, 'paid dates');
      paymentCount += paid.length;
      if (paymentCount > 25000) fail('total paid date count');
      return { id: id(b.id), name: string(b.name, 'bill name', 80), amount: integer(b.amount, 'bill amount', 1),
        due: date(b.due), frequency: oneOf(b.frequency, ['weekly', 'monthly', 'yearly'], 'frequency'),
        paid: unique(paid.map(date), value => value) };
    })),
    budgets: unique(list(data.budgets, 'budgets').map(b => {
      if (!object(b)) fail('budget');
      return { category: string(b.category, 'budget category', 80), amount: integer(b.amount, 'budget amount', 1) };
    }), b => b.category),
    presets: unique(list(data.presets, 'presets').map(p => {
      if (!object(p)) fail('preset');
      return { id: id(p.id), name: string(p.name, 'preset name', 80), weights: allocation(p.weights) };
    })),
    investmentBasis: data.investmentBasis === null ? null : integer(data.investmentBasis, 'investment basis'),
    appearance: oneOf(data.appearance, ['auto', 'light', 'dark'], 'appearance'),
    privacy: oneOf(data.privacy, [true, false], 'privacy preference'),
    historyStart: past(data.historyStart),
    plans: data.version >= 4 ? plans(data.plans) : defaultPlans(),
  };
  checkLinks(result);
  const categories = new Set(result.categories);
  for (const entry of result.transactions) if (entry.type === 'expense') categories.add(entry.category);
  for (const budget of result.budgets) categories.add(budget.category);
  if (!current && ![...categories].some(isFuel)) categories.add('Fuel');
  result.categories = list(categories.size ? [...categories] : [...defaultCategories], 'categories');

  // Bound aggregate exposure so cent arithmetic stays exact even for adversarial backups.
  const exposure = [...Object.values(result.balances).map(Math.abs), preferences.buffer];
  for (const t of result.transactions) {
    exposure.push(Math.abs(t.amount));
    if (t.parts) exposure.push(...Object.values(t.parts).map(Math.abs));
  }
  for (const goal of result.goals) {
    exposure.push(goal.target);
    for (const contribution of goal.contributions) exposure.push(contribution.amount);
  }
  for (const budget of result.budgets) exposure.push(budget.amount);
  for (const item of result.events) exposure.push(item.limit);
  for (const bill of result.recurring) exposure.push(bill.amount * 5);
  if (sum(exposure) > 1e15) fail('aggregate amount');
  return result;
}

export function open(storage, getStorage = () => globalThis.localStorage) {
  let raw = null;
  let state;
  let error;
  try {
    storage ??= getStorage();
    raw = storage.getItem(KEY);
    if (raw === null) state = initial();
    else {
      const decoded = JSON.parse(raw);
      state = validate(decoded);
      if (decoded.version !== VERSION) {
        if ((decoded.version === undefined || decoded.version === 1) && storage.getItem(ORIGINAL) === null) {
          storage.setItem(ORIGINAL, raw);
        }
        if (decoded.version === 5 && storage.getItem(PRE_V4) === null) {
          storage.setItem(PRE_V4, raw);
        }
        if ([2, 3, 4].includes(decoded.version) && storage.getItem(PRE_V3) === null) {
          storage.setItem(PRE_V3, raw);
        }
        if (storage.getItem(KEY) !== raw) throw Error('Records changed in another tab. Reload Money HQ.');
        const migrated = JSON.stringify(state);
        storage.setItem(KEY, migrated);
        raw = migrated;
      }
    }
  } catch (issue) {
    state ??= initial();
    error = issue instanceof SyntaxError ? 'The stored JSON is unreadable.' : issue.message;
  }
  return {
    state, error,
    rawBackup: () => raw,
    originalBackup: () => storage?.getItem(ORIGINAL),
    preV3: () => storage?.getItem(PRE_V3),
    preV4: () => storage?.getItem(PRE_V4),
    previousBackup: () => storage?.getItem(BEFORE_RESTORE),
    history() {
      if (!raw || error) return [];
      try {
        const cache = JSON.parse(storage.getItem(JOURNAL));
        if (cache?.current !== raw || !Array.isArray(cache.entries)) return [];
        return cache.entries.slice(0,10).map(item => ({
          message:string(item.message,'change',120), time:string(item.time,'time',80), previous:validate(item.previous),
        }));
      } catch { return []; }
    },
    saveHistory(entries) {
      // Keep rollback copies small, optional and bound to this exact ledger.
      // Writing history must never turn a successful transaction into an error.
      try {
        if (!raw || error || storage.getItem(KEY) !== raw) return;
        const batch = entries.slice(0,10);
        while (batch.length) {
          const value = JSON.stringify({current:raw,entries:batch});
          if (value.length < 400000) {
            try { storage.setItem(JOURNAL,value); return; } catch { /* Try fewer records. */ }
          }
          batch.pop();
        }
      } catch { /* Memory-only undo is still available. */ }
    },
    write(candidate, restore = false) {
      if (error && !restore) throw Error('Restore a validated backup to resume editing.');
      if (!storage) throw Error('Browser storage is unavailable.');
      if (storage.getItem(KEY) !== raw) throw Error('Records changed in another tab. Reload before saving.');
      const checked = validate(candidate);
      const encoded = JSON.stringify(checked);
      const replacing = restore && raw !== null && raw !== encoded;
      const previous = replacing ? storage.getItem(BEFORE_RESTORE) : null;
      // Give the active ledger and pre-restore copy first use of browser quota.
      if (storage.getItem(JOURNAL) !== null) storage.removeItem(JOURNAL);
      if (replacing) {
        try {
          storage.setItem(BEFORE_RESTORE, raw);
        } catch {
          throw Error('There is not enough browser storage to keep a copy of the current records. Export the current data before freeing space.');
        }
      }
      try {
        storage.setItem(KEY, encoded);
      } catch (issue) {
        if (replacing) {
          if (previous === null) storage.removeItem(BEFORE_RESTORE);
          else storage.setItem(BEFORE_RESTORE, previous);
        }
        throw issue;
      }
      raw = encoded;
      error = null;
      this.error = null;
      this.state = checked;
      return checked;
    },
    erase() {
      if (!storage) throw Error('Browser storage is unavailable.');
      if (storage.getItem(KEY) !== raw) throw Error('Records changed in another tab. Reload before erasing.');
      storage.removeItem(JOURNAL);
      storage.removeItem(BEFORE_RESTORE);
      storage.removeItem(ORIGINAL);
      storage.removeItem(PRE_V3);
      storage.removeItem(PRE_V4);
      storage.removeItem(KEY);
      raw = null;
      error = null;
      this.error = null;
      this.state = initial();
      return this.state;
    },
  };
}
