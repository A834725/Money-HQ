import { KEY, keys, balanceKeys, cents, euros, today, shiftDay, validDate, split, suggestion, sum,
  editTransaction, reserved, billOccurrences, nextBill, uid, scenarioRates } from './finance.js';
import { open, validate, withStorageLock } from './storage.js';
import { $, escape as e, spreadsheetText, amount as money, displayDate, labelAccount, button, row, empty,
  field, select, accountOptions, grid, euroField, signedEuroField, dateField } from './ui.js';
import { overview, activity, filterActivity, goals, spending, payday, planning, transactions, ordered } from './views.js';

const store = await withStorageLock(() => open());
let state = store.state;
const view = {
  tab: 'overview', range: '1M', filters: { search: '', account: '', from: '', to: '' }, spendMonth: '', activityLimit: 50,
  payday: { amount: '', date: today(), weights: { ...state.allocation }, explanation: '' },
  planning: 'investments', projectionDrafts: {},
};
const tabs = [
  ['overview', 'Overview'], ['activity', 'Activity'], ['spending', 'Spending'],
  ['goals', 'Goals'], ['payday', 'Payday'], ['plan', 'Plan'],
];
const views = { overview, activity, spending, goals, payday, plan: planning };
const dialog = $('dialog');
const theme = matchMedia('(prefers-color-scheme: dark)');
let refresh = () => {};
let saveForm, removeForm, toastTimer, pending = false;
let dialogVersion = 0;
async function mutate(task, onError) {
  if (pending) return;
  pending = true;
  try { await withStorageLock(task); }
  catch (issue) { onError(issue.message); }
  finally { pending = false; }
}
const formError = message => {
  $('form-error').textContent = message;
  $('form-error').scrollIntoView({ block: 'nearest' });
};
const paydayError = message => { $('payday-error').textContent = message; };
function notify(text) {
  $('toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 4300);
}
function applyTheme() {
  const appearance = state.appearance === 'auto' ? (theme.matches ? 'dark' : 'light') : state.appearance;
  document.documentElement.dataset.theme = appearance;
  document.querySelector('meta[name=theme-color]').content = appearance === 'dark' ? '#10151e' : '#f4f6fa';
}
theme.addEventListener('change', applyTheme);
function render({ preserveProjection = true } = {}) {
  const projection = $('projection-form');
  if (projection && preserveProjection) view.projectionDrafts[projection.dataset.mode] = Object.fromEntries(new FormData(projection));
  refresh();
  applyTheme();
  $('privacy').setAttribute('aria-pressed', state.privacy);
  $('storage-error').hidden = !store.error;
  $('storage-error').textContent = store.error ? 'Money HQ is read-only. Export the stored data or restore a backup from Settings. ' + store.error : '';
  $('nav').innerHTML = tabs.map(([key, label]) =>
    `<button type="button" data-action="navigate" data-id="${key}"${view.tab === key ? ' aria-current="page"' : ''}>
    <span class="nav-icon nav-${key}" aria-hidden="true"></span>${label}</button>`).join('');
  refresh = views[view.tab](state, view) || (() => {});
  if (view.tab === 'payday' && !state.privacy) updatePayday();
}
function navigate(tab) {
  view.tab = tab;
  render();
  window.scrollTo(0, 0);
  $('main').focus({ preventScroll: true });
}
function commit(change, message = '') {
  const next = structuredClone(state);
  change(next);
  state = store.write(next);
  if (message) notify(message);
}
function displayForm(title, content, save, { label = 'Save', remove } = {}) {
  dialogVersion++;
  $('dialog-title').textContent = title;
  $('fields').innerHTML = (state.privacy && save ? '<p class="hint privacy-note">Amounts entered here are visible while editing.</p>' : '') + content;
  dialog.scrollTop = 0;
  $('form-error').textContent = '';
  $('submit').textContent = label;
  $('submit').hidden = !save;
  $('remove').hidden = !remove;
  saveForm = save;
  removeForm = remove;
  if (!dialog.open) {
    dialogOpener = document.activeElement;
    dialog.showModal();
  }
  else $('close').focus({ preventScroll: true });
}
function finishForm(options) {
  const opener = dialogOpener;
  dialog.close();
  render(options);
  if (opener?.isConnected) opener.focus({ preventScroll: true });
  else if (opener?.dataset.action) {
    const replacement = [...$('main').querySelectorAll('[data-action]')].find(el =>
      el.dataset.action === opener.dataset.action && el.dataset.id === opener.dataset.id);
    (replacement || $('main')).focus({ preventScroll: true });
  }
}
let dialogOpener;
dialog.addEventListener('cancel', event => { if (pending) event.preventDefault(); });
$('close').addEventListener('click', () => { if (!pending) dialog.close(); });
$('form').addEventListener('submit', event => {
  event.preventDefault();
  if (!saveForm) return;
  const data = new FormData(event.currentTarget);
  mutate(() => { saveForm(data); finishForm(); }, formError);
});
$('remove').addEventListener('click', () => {
  if (pending || !removeForm || !confirm('Delete this record?')) return;
  mutate(() => { removeForm(); finishForm(); }, formError);
});
function positive(value, allowZero = false) {
  const number = cents(value);
  if (number < 0 || (!allowZero && number === 0)) throw Error(allowZero ? 'Enter zero or a positive amount.' : 'Enter an amount greater than zero.');
  return number;
}
function text(data, key) {
  const value = String(data.get(key) || '').trim();
  if (!value) throw Error('Enter a name.');
  return value;
}
const dateInput = (name, value) => dateField('Date', name, value, `max="${today()}" required`);
const nameInput = (name, value = '') => field(name, 'name', value, 'required maxlength="80"');
const options = () => state.categories.map(c => [c, c]);
const categoryField = (current = state.categories[0]) => select('Category', 'category', options(), current);
function checkedDate(value) {
  if (!validDate(value) || value > today()) throw Error('Enter a date on or before today.');
  return value;
}
function editor(id) {
  const entry = state.transactions.find(t => t.id === id);
  const oldType = entry?.type || 'expense';
  const date = entry?.date.slice(0, 10) || today();
  const types = [['expense', 'Expense'], ['income', 'Income'], ['transfer', 'Transfer']];
  const category = entry?.category || state.categories[0];
  const pay = oldType === 'pay';
  if (oldType === 'adjustment') return editAdjustment(entry);
  const typeField = pay ? '<p class="hint">Edit the recorded split. Its total is the pay received.</p>'
    : select('Transaction type', 'type', types, oldType, 'id="edit-type"');
  const accountField = `<div id="edit-account">${select('Account', 'account', accountOptions, entry?.account || 'revolut', 'id="edit-from"')}</div>`;
  displayForm(entry ? 'Edit transaction' : 'New transaction',
    `<div class="stack">${typeField}${grid(dateInput('date', date) +
      (pay ? '' : euroField('Amount (€)', 'amount', entry?.amount ?? '')))}
      ${pay ? grid(keys.map(k => euroField(labelAccount(k) + ' (€)', k, entry.parts[k])).join('')) :
        grid(accountField + `<div id="edit-to">${select('To account', 'to', accountOptions, entry?.to || 'boi')}</div>
          <div id="edit-category">${categoryField(category)}</div>`)}
      <label class="field">Note<textarea name="note" rows="2" maxlength="${Math.max(300, entry?.note.length || 0)}"
      placeholder="Optional">
${e(entry?.note)}</textarea></label>
      ${!pay ? `<div id="edit-portfolio">${select('Trading 212 treatment', 'portfolio', [
        ['external', 'Deposit or withdrawal'], ['result', 'Portfolio income or fee'],
      ], entry?.portfolioResult ? 'result' : 'external')}</div>
      <div id="edit-new-category">${field('New category', 'newCategory', '', 'maxlength="80" placeholder="Optional"')}</div>` : ''}</div>`,
    data => {
      const type = pay ? 'pay' : data.get('type');
      const selectedDate = checkedDate(data.get('date'));
      const updated = { id: entry?.id || uid(), type, date: selectedDate === date && entry ? entry.date : selectedDate,
        note: data.get('note').replace(/\r\n/g, '\n') === entry?.note.replace(/\r\n?/g, '\n') ? entry.note : data.get('note').trim() };
      if (pay) {
        updated.parts = Object.fromEntries(keys.map(k => [k, cents(data.get(k))]));
        updated.amount = sum(Object.values(updated.parts));
        const unchanged = entry.legacy && keys.every(k => updated.parts[k] === entry.parts[k]);
        if (!unchanged && (updated.amount <= 0 ||
            keys.some(k => updated.parts[k] < 0 && (!entry.legacy || updated.parts[k] !== entry.parts[k])))) {
          throw Error('Enter a positive split. Existing legacy rounding offsets can be retained.');
        }
        if (entry.legacy) updated.legacy = true;
        if (unchanged) updated.amount = entry.amount;
      } else {
        updated.amount = entry?.legacy && entry.amount === 0 && cents(data.get('amount')) === 0 ? 0 : positive(data.get('amount'));
        if (entry?.legacy) updated.legacy = true;
        updated.account = data.get('account');
        if (type === 'transfer') {
          updated.to = data.get('to');
          if (updated.to === updated.account) throw Error('Choose a different destination account.');
        }
        if (['income', 'expense'].includes(type) && updated.account === 't212' && data.get('portfolio') === 'result') {
          updated.portfolioResult = true;
        }
        if (type === 'expense') {
          const category = data.get('newCategory').trim() || data.get('category');
          updated.category = state.categories.find(c => c.toLocaleLowerCase('en-IE') === category.toLocaleLowerCase('en-IE')) || category;
        }
      }
      commit(next => {
        if (updated.category && !next.categories.includes(updated.category)) next.categories.push(updated.category);
        editTransaction(next, updated);
      }, 'Transaction saved.');
    }, {
      remove: entry ? () => commit(next => editTransaction(next, null, entry.id), 'Transaction deleted.') : undefined,
    });
  if (!pay) {
    const updateFields = () => {
      const type = $('edit-type').value;
      $('edit-to').hidden = type !== 'transfer';
      $('edit-category').hidden = type !== 'expense';
      $('edit-new-category').hidden = type !== 'expense';
      $('edit-portfolio').hidden = type === 'transfer' || $('edit-from').value !== 't212';
    };
    $('edit-type').addEventListener('change', updateFields);
    $('edit-from').addEventListener('change', updateFields);
    updateFields();
  }
}
function editAdjustment(entry) {
  const account = labelAccount(entry.account);
  displayForm('Edit balance adjustment',
    `<div class="stack"><p class="hint">${account}. A positive change increases the recorded balance${entry.account === 'debt' ? ' owed' : ''}.</p>
    ${grid(dateInput('date', entry.date.slice(0, 10)) + signedEuroField('Signed change (€)', 'amount', entry.amount))}</div>`,
    data => {
      const amount = cents(data.get('amount'), 2);
      if (!amount) throw Error('Enter a non-zero correction or delete this adjustment.');
      const date = checkedDate(data.get('date'));
      commit(next => editTransaction(next, { ...entry, amount, date }), 'Balance adjustment saved.');
    }, { remove: () => commit(next => editTransaction(next, null, entry.id), 'Balance adjustment deleted.') });
}
function editBalances() {
  displayForm('Edit balances',
    `<p class="hint">Enter current balances. Changes are recorded as adjustments dated today and excluded from income and spending.</p>
    <div class="spaced">${grid(balanceKeys.map(k => (k === 'debt' ? euroField : signedEuroField)(labelAccount(k) + ' (€)', k, state.balances[k])).join(''))}</div>`,
    data => commit(next => {
      for (const key of balanceKeys) {
        const value = key === 'debt' ? positive(data.get(key), true) : cents(data.get(key));
        const amount = value - next.balances[key];
        if (amount) editTransaction(next, { id: uid(), type: 'adjustment', account: key, date: today(), amount, note: 'Manual balance correction' });
      }
    }, 'Balances updated.'));
}
function editGoal(id) {
  const goal = state.goals.find(g => g.id === id);
  displayForm(goal ? 'Edit savings goal' : 'New savings goal',
    `<div class="stack">${nameInput('Goal name', goal?.name)}${grid(euroField('Target (€)', 'target', goal?.target ?? '') +
      dateField('Deadline (optional)', 'deadline', goal?.deadline || '') +
      select('Goal type', 'kind', [['standard', 'Savings goal'], ['emergency', 'Emergency fund']], goal?.kind || 'standard') +
      select('Reserve from', 'account', accountOptions.filter(([k]) => k === 'boi' || k === 'vault'), goal?.account || 'boi'))}</div>`,
    data => {
      const updated = { id: goal?.id || uid(), name: text(data, 'name'), target: positive(data.get('target')),
        deadline: data.get('deadline') || null, account: data.get('account'), kind: data.get('kind'),
        contributions: goal?.contributions || [] };
      const total = sum(updated.contributions.map(c => c.amount));
      if (goal && updated.account !== goal.account && total > Math.max(0, state.balances[updated.account] - reserved(state, updated.account))) {
        throw Error('The destination account does not have enough unreserved cash.');
      }
      commit(next => {
        next.goals = goal ? next.goals.map(g => g.id === id ? updated : g) : [...next.goals, updated];
      }, 'Goal saved.');
    }, {
      remove: goal ? () => commit(next => { next.goals = next.goals.filter(g => g.id !== id); }, 'Goal deleted and reservations released.') : undefined,
    });
}
function contribution(goalId, contributionId = '') {
  const goal = state.goals.find(g => g.id === goalId);
  if (!goal) return;
  const existing = goal.contributions.find(c => c.id === contributionId);
  displayForm(existing ? 'Edit contribution' : 'Add contribution',
    `<div class="stack"><p class="hint">Reserve cash in ${labelAccount(goal.account)} for ${e(goal.name)}. A reservation leaves your account balance and net worth unchanged.</p>
    ${grid(euroField('Amount (€)', 'amount', existing?.amount ?? '') + dateInput('date', existing?.date || today()))}</div>`,
    data => {
      const amount = positive(data.get('amount'));
      const increase = amount - (existing?.amount || 0);
      if (increase > Math.max(0, state.balances[goal.account] - reserved(state, goal.account))) {
        throw Error('There is not enough unreserved cash in this account.');
      }
      const updated = { id: existing?.id || uid(), amount, date: checkedDate(data.get('date')) };
      commit(next => {
        const record = next.goals.find(g => g.id === goalId);
        record.contributions = [...record.contributions.filter(c => c.id !== contributionId), updated];
      }, 'Contribution saved.');
    }, {
      remove: existing ? () => commit(next => {
        const record = next.goals.find(g => g.id === goalId);
        record.contributions = record.contributions.filter(c => c.id !== contributionId);
      }, 'Contribution removed.') : undefined,
    });
}
function contributions(id) {
  const g = state.goals.find(goal => goal.id === id);
  if (!g) return;
  displayForm(g.name + ' contributions',
    [...g.contributions].sort((a, b) => b.date.localeCompare(a.date)).map(c =>
      row(displayDate(c.date), button('Edit', 'edit-contribution', 'text-button', JSON.stringify([id, c.id])), money(state, c.amount))).join('') ||
      empty('No contributions yet.'));
}
function editBudget(category) {
  const old = state.budgets.find(b => b.category === category);
  displayForm(old ? 'Edit category budget' : 'New category budget',
    grid(categoryField(old?.category) + euroField('Monthly limit (€)', 'amount', old?.amount ?? '')),
    data => {
      const updated = { category: data.get('category'), amount: positive(data.get('amount')) };
      commit(next => {
        if (next.budgets.some(b => b.category === updated.category && b.category !== category)) throw Error('This category already has a budget.');
        next.budgets = [...next.budgets.filter(b => b.category !== category), updated];
      }, 'Budget saved.');
    }, { remove: old ? () => commit(next => {
      next.budgets = next.budgets.filter(b => b.category !== category);
    }, 'Budget deleted.') : undefined });
}
function editBill(id) {
  const old = state.recurring.find(b => b.id === id);
  displayForm(old ? 'Edit recurring expense' : 'New recurring expense',
    `<div class="stack">${nameInput('Expense name', old?.name)}${grid(
      euroField('Amount (€)', 'amount', old?.amount ?? '') + dateField('First due date', 'date', old?.due || today(), 'required') +
      select('Repeats', 'frequency', [['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly']], old?.frequency || 'monthly'))}
      <p class="hint">Bills contribute to spending plans. Record the expense in Activity when you pay it.</p></div>`,
    data => commit(next => {
      const bill = { id: old?.id || uid(), name: text(data, 'name'), amount: positive(data.get('amount')), due: data.get('date'), frequency: data.get('frequency'), paid: old?.paid ?? [] };
      next.recurring = [...next.recurring.filter(b => b.id !== id), bill];
    }, 'Recurring expense saved.'),
    { remove: old ? () => commit(next => { next.recurring = next.recurring.filter(b => b.id !== id); }, 'Recurring expense deleted.') : undefined });
}
function billPayments(id, focusDue) {
  const bill = state.recurring.find(item => item.id === id);
  if (!bill) return;
  const date = today();
  const paid = new Set(bill.paid);
  const recent = [...paid].sort().slice(-6);
  const dates = [...new Set([...recent, ...billOccurrences(bill, shiftDay(date, -30), shiftDay(date, 29))])].sort();
  displayForm(bill.name + ' payments', `<p class="hint">Mark scheduled occurrences as paid to remove them from spending and payday plans. Record the actual expense separately in Activity.</p>
    <div class="spaced">${dates.map(due =>
      row(displayDate(due), button(paid.has(due) ? 'Undo paid' : 'Mark paid', 'toggle-bill-paid', 'text-button',
        JSON.stringify([id, due])), paid.has(due) ? 'Paid' : due < date ? 'Overdue' : 'Unpaid')).join('') || empty('No occurrences within 30 days.')}</div>`);
  if (focusDue) [...dialog.querySelectorAll('[data-action="toggle-bill-paid"]')]
    .find(button => button.dataset.id === JSON.stringify([id, focusDue]))?.focus();
}
function toggleBillPaid(value) {
  const [id, due] = JSON.parse(value);
  let paid;
  commit(next => {
    const bill = next.recurring.find(item => item.id === id);
    if (!bill || !validDate(due)) throw Error('This occurrence is unavailable.');
    if (bill.paid.includes(due)) {
      bill.paid = bill.paid.filter(date => date !== due);
      paid = false;
    } else {
      if (nextBill(bill, due) !== due) throw Error('This is no longer a scheduled occurrence.');
      bill.paid.push(due);
      paid = true;
    }
  });
  render();
  billPayments(id, due);
  notify(paid ? 'Occurrence marked paid.' : 'Occurrence marked unpaid.');
}
function weightsFrom(data) {
  const values = Object.fromEntries(keys.map(k => [k, data.get(k) === '' ? NaN : Number(data.get(k))]));
  split(1, values);
  return values;
}
function editPreset(id) {
  const old = state.presets.find(p => p.id === id);
  const weights = old?.weights || view.payday.weights;
  displayForm(old ? 'Edit allocation preset' : 'Save allocation preset',
    `<div class="stack">${nameInput('Preset name', old?.name)}${grid(keys.map(k =>
      field(labelAccount(k) + ' (%)', k, weights[k], 'type="number" min="0" max="100" step="0.01" required')).join(''))}</div>`,
    data => commit(next => {
      const updated = { id: old?.id || uid(), name: text(data, 'name'), weights: weightsFrom(data) };
      next.presets = [...next.presets.filter(p => p.id !== id), updated];
    }, 'Preset saved.'), { remove: old ? () => commit(next => {
      next.presets = next.presets.filter(p => p.id !== id);
    }, 'Preset deleted.') : undefined });
}
function updatePayday() {
  const { amount, weights, explanation } = view.payday;
  $('suggestion-detail').textContent = explanation;
  const total = Math.round(sum(keys.map(k => Number(weights[k]) || 0)) * 100) / 100;
  let parts;
  try { parts = split(positive(amount), weights); } catch { /* Incomplete form. */ }
  $('payday-preview').innerHTML = row('Total allocation', total + '%') +
    (parts ? keys.map(k => row(labelAccount(k), money(state, parts[k]))).join('') : '');
  $('record-payday').disabled = !parts;
}
function applySuggestion() {
  const result = suggestion(state, positive(view.payday.amount));
  view.payday.weights = result.weights;
  view.payday.explanation = `Set aside ${money(state, result.billsGap)} in the vault for bills after available cash. ` +
    (result.overdueTotal ? `The bill total includes ${money(state, result.overdueTotal)} overdue in the past 30 days. ` : '') +
    `Dated goals need ${money(state, result.goals)} per month. After available cash, they need ${money(state, result.goalGap)} from this pay.` +
    (result.reserveGap ? ` Existing reservations need ${money(state, result.reserveGap)} to be fully backed.` : '') +
    (result.overdraft ? ` Another ${money(state, result.overdraft)} covers negative balances before those bills or goals can be funded.` : '') +
    (result.shortfall ? ` The rounded split leaves ${money(state, result.shortfall)} of those needs unfunded.` : '');
  render();
  $('payday-form').querySelector('[data-action="suggest"]').focus({ preventScroll: true });
}
function editBasis() {
  displayForm('Opening investment basis',
    `<div class="stack"><p class="hint">Enter cumulative deposits less withdrawals that are missing from your transaction history. Include only amounts before the recorded flows. Enter zero if your history covers every deposit and withdrawal.</p>
    ${signedEuroField('Unrecorded net capital (€)', 'basis', state.investmentBasis ?? '')}
    ${button('Clear opening basis', 'clear-basis', 'text-button')}</div>`,
    data => commit(next => { next.investmentBasis = cents(data.get('basis')); }, 'Opening basis saved.'));
}
function backupOptions() {
  try {
    const original = store.originalBackup();
    const previous = store.previousBackup();
    return original || previous ? `<div class="actions spaced">
      ${original ? button('Export pre-upgrade copy', 'backup-original', 'text-button') : ''}
      ${previous ? button('Export pre-restore copy', 'backup-previous', 'text-button') : ''}</div>` : '';
  } catch { return ''; }
}
function settings() {
  displayForm('Settings', `<div class="stack">
    ${select('Appearance', 'appearance', [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']], state.appearance)}
    <div><h3>Categories</h3><div class="actions spaced">${button('Manage categories', 'categories')}</div></div>
    <div><h3>Data and backup</h3><p class="hint spaced">Your records are stored in this browser on this device. Save a JSON backup before changing phones or clearing browser data.</p>
    <div class="actions spaced">${button('Export backup', 'backup')}${button('Export CSV', 'csv')}${button('Restore backup', 'import')}</div>
    ${backupOptions()}
    <label class="field" hidden id="import-label">Backup JSON<input id="import-file" type="file" accept=".json,application/json"></label></div>
    <div class="actions">${button('Edit balances', 'balances')}${button('Erase all data', 'reset', 'danger')}</div></div>`,
    data => commit(next => { next.appearance = data.get('appearance'); }, 'Appearance saved.'));
}
function categories() {
  displayForm('Expense categories', button('Add category', 'category', 'primary') +
    `<div class="spaced">${state.categories.map(name => row(e(name),
      button('Edit', 'category', 'text-button', name, 'Edit ' + name))).join('')}</div>`);
}
function editCategory(category) {
  const existing = state.categories.includes(category);
  const inUse = existing && (state.transactions.some(t => t.category === category) || state.budgets.some(b => b.category === category));
  const canRemove = existing && !inUse && state.categories.length > 1;
  const detail = inUse ? 'Renaming this category also updates its transactions and budget.' : '';
  displayForm(existing ? 'Edit category' : 'New category', nameInput('Category name', category) +
    (detail ? `<p class="hint spaced">${detail}</p>` : ''), data => commit(next => {
    const name = text(data, 'name');
    if (next.categories.some(c => c !== category && c.toLocaleLowerCase('en-IE') === name.toLocaleLowerCase('en-IE'))) {
      throw Error('A category with this name already exists.');
    }
    if (existing) {
      next.categories = next.categories.map(c => c === category ? name : c);
      for (const item of [...next.transactions, ...next.budgets]) if (item.category === category) item.category = name;
    } else next.categories.push(name);
  }, existing ? 'Category updated.' : 'Category added.'), { remove: canRemove ? () => commit(next => {
    next.categories = next.categories.filter(c => c !== category);
  }, 'Category deleted.') : undefined });
}
function download(body, type, filename) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function csv() {
  const quote = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
  const rows = [['Date', 'Type', 'Amount EUR', 'Account', 'To account', 'Category', 'Note', ...keys.map(k => labelAccount(k) + ' split EUR'), 'Portfolio income or fee'],
    ...ordered(state).map(t => [t.date, t.type, euros(t.parts ? sum(Object.values(t.parts)) : t.amount), t.account && labelAccount(t.account), t.to && labelAccount(t.to),
      spreadsheetText(t.category || ''), spreadsheetText(t.note), ...keys.map(k => t.parts ? euros(t.parts[k]) : ''), t.portfolioResult ? 'Yes' : ''])];
  download('\uFEFF' + rows.map(r => r.map(quote).join(',')).join('\r\n'), 'text/csv;charset=utf-8', 'money-hq-transactions.csv');
}
async function restore(file, version) {
  try {
    if (file.size > 25 * 1024 * 1024) throw Error('Choose a backup smaller than 25 MB.');
    const contents = await file.text();
    if (!dialog.open || version !== dialogVersion) return;
    let decoded;
    try { decoded = JSON.parse(contents); } catch { throw Error('The selected file is not valid JSON.'); }
    const restored = validate(decoded);
    const snapshot = state;
    if (!confirm(`Replace this device’s Money HQ records with the backup? It contains ${restored.transactions.length} transactions and ${restored.goals.length} goals.`)) return;
    mutate(() => {
      if (state !== snapshot) throw Error('Records changed while the backup was being read. Try again.');
      state = store.write(restored, true);
      view.payday = { amount: '', date: today(), weights: { ...state.allocation }, explanation: '' };
      view.filters = { search: '', account: '', from: '', to: '' };
      view.activityLimit = 50;
      view.projectionDrafts = {};
      notify('Backup restored.');
      finishForm({ preserveProjection: false });
    }, message => formError('Backup could not be restored. ' + message));
  } catch (issue) { formError('Backup could not be restored. ' + issue.message); }
}
const actions = {
  navigate, activity: () => navigate('activity'), goals: () => navigate('goals'),
  range: id => { view.range = id; render(); document.querySelector(`[data-action="range"][data-id="${id}"]`)?.focus(); },
  transaction: editor, balances: editBalances, goal: editGoal, contribution, contributions,
  'edit-contribution': id => contribution(...JSON.parse(id)),
  'toggle-sign': name => {
    const input = $('form').elements.namedItem(name);
    if (!(input instanceof HTMLInputElement)) return;
    input.value = input.value.startsWith('-') ? input.value.slice(1) : '-' + input.value;
    input.focus();
  },
  budget: editBudget, bill: editBill, 'bill-payments': billPayments, 'toggle-bill-paid': toggleBillPaid, categories, category: editCategory,
  'category-detail': id => displayForm(id, transactions(state, ordered(state).filter(t =>
    t.type === 'expense' && t.category === id && t.date.startsWith(view.spendMonth || today().slice(0, 7))))),
  'spend-month': id => {
    if (!validDate(id + '-01') || id > today().slice(0, 7)) return;
    view.spendMonth = id;
    render();
    $('spend-month').focus({ preventScroll: true });
  },
  'more-transactions': () => {
    view.activityLimit += 50;
    filterActivity(state, view);
    $('transaction-list').querySelectorAll('[data-action="transaction"]')[view.activityLimit - 50]?.focus({ preventScroll: true });
  },
  preset: editPreset,
  'apply-preset': id => {
    const preset = state.presets.find(p => p.id === id);
    view.payday.weights = { ...preset.weights };
    view.payday.explanation = '';
    render();
  },
  'save-weights': () => {
    const weights = weightsFrom(new FormData($('payday-form')));
    commit(next => { next.allocation = weights; }, 'Default percentages saved.');
    render();
  },
  suggest: applySuggestion,
  'plan-mode': id => {
    view.planning = id;
    render();
    document.querySelector('[data-action="plan-mode"][aria-pressed="true"]')?.focus({ preventScroll: true });
  },
  basis: editBasis,
  'clear-basis': () => { commit(next => { next.investmentBasis = null; }, 'Opening basis cleared.'); finishForm(); },
  backup: () => {
    const body = store.error ? store.rawBackup() : JSON.stringify(state, null, 2);
    download(body || '', 'application/json', store.error ? 'money-hq-original.json' : 'money-hq-backup.json');
  },
  'backup-original': () => download(store.originalBackup(), 'application/json', 'money-hq-pre-upgrade.json'),
  'backup-previous': () => download(store.previousBackup(), 'application/json', 'money-hq-pre-restore.json'),
  csv,
  import: () => { $('import-label').hidden = false; $('import-file').click(); },
  reset: () => {
    if (!confirm('Permanently erase all Money HQ records and local recovery copies? Export a backup first if you need it.')) return;
    state = store.erase();
    view.payday = { amount: '', date: today(), weights: { ...state.allocation }, explanation: '' };
    dialog.close();
    navigate('overview');
    Object.assign(view, { projectionDrafts: {}, filters: { search: '', account: '', from: '', to: '' }, spendMonth: '' });
    notify('Money HQ data erased.');
  },
};
const lockedActions = new Set(['save-weights', 'clear-basis', 'reset', 'toggle-bill-paid']);
document.addEventListener('click', event => {
  const target = event.target.closest('button[data-action]');
  if (!target || pending) return;
  const key = target.dataset.action;
  if (!Object.hasOwn(actions, key)) return;
  const run = () => actions[key](target.dataset.id);
  const report = dialog.open ? formError : view.tab === 'payday' ? paydayError : notify;
  if (lockedActions.has(key)) mutate(run, report);
  else {
    try { run(); } catch (issue) { report(issue.message); }
  }
});
$('privacy').addEventListener('click', () => mutate(() => {
  commit(next => { next.privacy = !next.privacy; });
  view.payday.explanation = '';
  render();
}, notify));
$('settings').addEventListener('click', () => { if (!pending) settings(); });
document.addEventListener('input', event => {
  const { target } = event;
  if (target.closest('#filters')) {
    view.filters[target.name] = target.value;
    view.activityLimit = 50;
    filterActivity(state, view);
  }
  if (target.closest('#payday-form')) {
    if (keys.includes(target.name)) view.payday.weights[target.name] = target.value === '' ? '' : Number(target.value);
    else if (target.name) view.payday[target.name] = target.value;
    view.payday.explanation = '';
    $('payday-error').textContent = '';
    updatePayday();
  }
  if (target.form?.id === 'projection-form' && target.name === 'rate' && target.form.elements.scenario) {
    target.form.elements.scenario.value = 'custom';
  }
});
document.addEventListener('change', event => {
  const { target } = event;
  if (target.id === 'import-file' && target.files[0]) {
    const file = target.files[0];
    target.value = '';
    if (!pending) restore(file, dialogVersion);
  }
  if (target.id === 'spend-month' && validDate(target.value + '-01') && target.value <= today().slice(0, 7)) {
    view.spendMonth = target.value;
    render();
    $('spend-month').focus();
  }
  if (target.form?.id === 'projection-form' && target.name === 'scenario' && target.value !== 'custom') {
    target.form.elements.rate.value = scenarioRates[target.value];
  }
});
$('main').addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(event.target);
  if (event.target.id === 'payday-form') {
    mutate(() => {
      const amount = positive(data.get('amount'));
      const weights = weightsFrom(data);
      const entry = { id: uid(), type: 'pay', amount, parts: split(amount, weights), date: checkedDate(data.get('date')), note: '' };
      commit(next => editTransaction(next, entry), 'Pay cheque recorded.');
      view.payday.amount = '';
      view.payday.explanation = '';
      render();
    }, paydayError);
  }
  if (event.target.id === 'projection-form') {
    const mode = event.target.dataset.mode;
    mutate(() => {
      const values = { years: Number(data.get('years')), contribution: positive(data.get('contribution'), true), rate: Number(data.get('rate')) };
      if (mode === 'forecast') Object.assign(values, { scenario: data.get('scenario'), income: positive(data.get('income'), true),
        spending: positive(data.get('spending'), true), extra: positive(data.get('extra'), true) });
      commit(next => { next.plans[mode] = values; }, 'Projection assumptions saved.');
      delete view.projectionDrafts[mode];
      render({ preserveProjection: false });
      $('projection-form').querySelector('[type="submit"]').focus({ preventScroll: true });
    }, message => { $('projection-error').textContent = message; });
  }
});
window.addEventListener('storage', event => {
  if (event.key === KEY || event.key === null) notify('Money HQ data changed in another tab. Reload to see those changes.');
});
render();
function showOfflineNotice(message) {
  $('offline-notice').textContent = message;
  $('offline-notice').hidden = !message;
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(registration => {
    const updateMessage = 'A new version is ready. Close all Money HQ tabs and Home Screen windows, then reopen the app.';
    function monitor() {
      if (registration.waiting && navigator.serviceWorker.controller) showOfflineNotice(updateMessage);
      const worker = registration.installing;
      const check = () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) showOfflineNotice(updateMessage);
        if (worker.state === 'redundant' && !registration.active) {
          showOfflineNotice('Offline setup is incomplete. Reopen Money HQ online to try again.');
        }
      };
      if (worker) {
        worker.addEventListener('statechange', check);
        check();
      }
    }
    registration.addEventListener('updatefound', monitor);
    monitor();
  }).catch(() => {
    if (!navigator.serviceWorker.controller) showOfflineNotice('Offline setup is unavailable. Reopen Money HQ online to try again.');
  });
} else {
  showOfflineNotice('Offline setup requires an HTTPS connection in a compatible browser.');
}
