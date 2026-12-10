import { KEY, LIMIT, keys, balanceKeys, balances, defaultCategories, validDate, today, percentageUnits, sum } from './finance.js';

export const VERSION = 2;
const ORIGINAL = KEY + '.before-v2';
export const initial = () => ({
  version: VERSION, balances: balances(), allocation: { boi: 40, revolut: 30, vault: 20, t212: 10 },
  transactions: [], goals: [], budgets: [], recurring: [], presets: [], categories: [...defaultCategories],
  appearance: 'auto', privacy: false, investmentBasis: null, historyStart: today(),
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
function transaction(t) {
  if (!object(t)) fail('transaction');
  const type = oneOf(t.type, ['pay', 'expense', 'income', 'transfer', 'adjustment'], 'transaction type');
  const result = {
    id: id(t.id), type, date: ledgerDate(t.date),
    amount: integer(t.amount, 'transaction amount', type === 'adjustment' ? -2 * LIMIT : t.legacy === true ? 0 : 1, type === 'adjustment' ? 2 * LIMIT : LIMIT),
    note: string(t.note ?? '', 'note', t.legacy === true ? 100000 : 300, true),
  };
  if (t.legacy === true) result.legacy = true;
  if (type === 'pay') {
    result.parts = byKeys(t.parts, keys, (v, k) => integer(v, k, result.legacy ? -LIMIT : 0));
    if (!result.legacy && sum(Object.values(result.parts)) !== result.amount) fail('payday split');
  } else {
    result.account = oneOf(t.account, type === 'adjustment' ? balanceKeys : keys, 'account');
  }
  if (type === 'transfer') result.to = oneOf(t.to, keys.filter(k => k !== result.account), 'destination');
  if (type === 'expense') result.category = string(t.category, 'category', 80);
  return result;
}
function migrate(old) {
  const convert = (v, k) => typeof v === 'number' && Number.isFinite(v) ? integer(Math.round(v * 100), k) : fail(k);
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
export function validate(data) {
  if (!object(data)) fail('backup');
  if (data.version === undefined || data.version === 1) return validate(migrate(data));
  if (data.version !== VERSION) fail('schema version');
  const result = {
    version: VERSION,
    balances: byKeys(data.balances, balanceKeys, (v, k) => integer(v, k, k === 'debt' ? 0 : -LIMIT)),
    allocation: allocation(data.allocation),
    transactions: unique(list(data.transactions, 'transactions').map(transaction)),
    categories: unique(list(data.categories, 'categories').map(v => string(v, 'category', 80)), x => x),
    goals: unique(list(data.goals, 'goals').map(g => {
      if (!object(g)) fail('goal');
      return { id: id(g.id), name: string(g.name, 'goal name', 80), kind: oneOf(g.kind, ['standard', 'emergency'], 'goal type'),
        target: integer(g.target, 'goal target', 1), account: oneOf(g.account, ['boi', 'vault'], 'goal account'),
        deadline: g.deadline === null ? null : date(g.deadline),
        contributions: unique(list(g.contributions, 'contributions').map(c => {
          if (!object(c)) fail('contribution');
          return { id: id(c.id), date: past(c.date), amount: integer(c.amount, 'contribution', 1) };
        })) };
    })),
    recurring: unique(list(data.recurring, 'recurring expenses').map(b => {
      if (!object(b)) fail('recurring expense');
      return { id: id(b.id), name: string(b.name, 'bill name', 80), amount: integer(b.amount, 'bill amount', 1),
        due: date(b.due), frequency: oneOf(b.frequency, ['weekly', 'monthly', 'yearly'], 'frequency') };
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
  };
  // Bound aggregate exposure so cent arithmetic stays exact even for adversarial backups.
  const exposure = Object.values(result.balances).map(Math.abs);
  for (const t of result.transactions) {
    exposure.push(Math.abs(t.amount));
    if (t.parts) exposure.push(...Object.values(t.parts).map(Math.abs));
  }
  for (const goal of result.goals) {
    for (const contribution of goal.contributions) exposure.push(contribution.amount);
  }
  if (sum(exposure) > 1e15) fail('aggregate amount');
  return result;
}

export function open(storage) {
  let raw = null;
  let state;
  let error;
  try {
    raw = storage.getItem(KEY);
    if (raw === null) state = initial();
    else {
      const decoded = JSON.parse(raw);
      state = validate(decoded);
      if (decoded.version !== VERSION) {
        if (storage.getItem(ORIGINAL) === null) storage.setItem(ORIGINAL, raw);
        if (storage.getItem(KEY) !== raw) throw Error('Records changed in another tab. Reload Money HQ.');
        const migrated = JSON.stringify(state);
        storage.setItem(KEY, migrated);
        raw = migrated;
      }
    }
  } catch (issue) {
    state = initial();
    error = issue.message;
  }
  return {
    state, error,
    rawBackup: () => raw,
    write(candidate, recover = false) {
      if (error && !recover) throw Error('Restore a validated backup to resume editing.');
      if (storage.getItem(KEY) !== raw) throw Error('Records changed in another tab. Reload before saving.');
      const checked = validate(candidate);
      const encoded = JSON.stringify(checked);
      if (error && raw !== null && storage.getItem(ORIGINAL) === null) storage.setItem(ORIGINAL, raw);
      storage.setItem(KEY, encoded);
      raw = encoded;
      error = null;
      this.error = null;
      this.state = checked;
      return checked;
    },
    erase() {
      if (storage.getItem(KEY) !== raw) throw Error('Records changed in another tab. Reload before erasing.');
      storage.removeItem(ORIGINAL);
      storage.removeItem(KEY);
      raw = null;
      error = null;
      this.error = null;
      this.state = initial();
      return this.state;
    },
  };
}
