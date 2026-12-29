import { isProtected, protectBackup, readProtected } from './backup.js';
import { wrapped, explainScore, whatIf } from './insights.js';
import { events, eventActions, eventField } from './events.js';
import { checkEntries, promptChanges } from './checks.js';
import { review } from './review.js';
import { payHistory, paydayPreview, recordPay, goalFunds, goalSchedule } from './cycle.js';
import { paymentActions } from './payments.js';
import { calendar, reports } from './reports.js';
import { extraActions } from './tools.js';
import { KEY, keys, isDebt, isFuel, sources, goalIcons, availableForGoal, spendingPlan, cents, euros, today, shiftDay, validDate, split, suggestion, sum,
  editTransaction, billOccurrences, nextBill, uid, scenarioRates } from './finance.js';
import { open, validate, withStorageLock } from './storage.js';
import { glyph, $, escape as e, spreadsheetText, amount as money, displayDate, labelAccount, button, row, empty,
  field, select, accountOptions, grid, euroField, signedEuroField, dateField } from './ui.js';
import { overview, activity, filterActivity, goals, spending, payday, planning, transactions, ordered } from './views.js';

const store = await withStorageLock(() => open());
let state = store.state;
const view = {
  day: '', reportMonth: '', tab: 'overview', range: '1M', filters: { search: '', account: '', from: '', to: '' }, spendMonth: '', activityLimit: 50,
  payday: { amount: '', date: today(), weights: { ...state.allocation }, explanation: '' },
  planning: 'investments', projectionDrafts: {},
};
const tabs = [
  ['overview', 'Home', 'overview'], ['activity', 'Activity', 'activity'], ['quick', 'Add', 'plus'],
  ['goals', 'Plan', 'target'], ['spending', 'Insights', 'insights'],
];
const views = { overview, activity, spending, review, events, goals, payday, plan: planning, calendar, reports };
const journal = store.history();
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
  document.querySelector('meta[name=theme-color]').content = appearance === 'dark' ? '#111715' : '#f5f6f2';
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
  const current = ({ plan: 'goals', payday: 'goals', events: 'goals', reports: 'spending', review: 'spending', calendar: 'spending' })[view.tab] || view.tab;
  $('nav').innerHTML = tabs.map(([key, label, icon]) =>
    `<button type="button" data-action="${key === 'quick' ? 'quick' : 'navigate'}" data-id="${key}"${current === key ? ' aria-current="page"' : ''}>
    <span>${glyph(icon, key === 'quick' ? 25 : 21)}</span>${label}</button>`).join('');
  refresh = views[view.tab](state, view) || (() => {});
  if (view.tab === 'payday' && !state.privacy) updatePayday();
}
function navigate(tab) {
  if (!Object.hasOwn(views, tab)) return;
  if (dialog.open) dialog.close();
  view.tab = tab;
  render();
  window.scrollTo(0, 0);
  $('main').focus({ preventScroll: true });
}
function commit(change, message = '') {
  const next = structuredClone(state);
  change(next);
  const previous = state;
  if (message) promptChanges(state,next);
  state = store.write(next);
  view.payday.explanation = '';
  if (message && message !== 'Appearance saved.') {
    journal.unshift({ previous, message, time: new Date().toLocaleString('en-IE', {day:'numeric', month:'short',hour:'2-digit', minute:'2-digit'}) });
    if (journal.length > 10) journal.pop();
  }
  store.saveHistory(journal);
  if (message) notify(message);
}
function displayForm(title, content, save, { label = 'Save', remove } = {}) {
  dialogVersion++;
  $('fields').oninput = null;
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
dialog.addEventListener('close', () => {
  if (dialog.open) return;
  $('fields').querySelectorAll('input[type=password]').forEach(input => { input.value = ''; });
  saveForm = removeForm = null;
});
dialog.addEventListener('cancel', event => { if (pending) event.preventDefault(); });
$('close').addEventListener('click', () => { if (!pending) dialog.close(); });
$('form').addEventListener('submit', event => {
  event.preventDefault();
  if (!saveForm) return;
  const data = new FormData(event.currentTarget);
  const save = saveForm;
  mutate(async () => {
    const complete = await save(data);
    if (complete !== false) finishForm();
  }, formError);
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
const categoryField = (current = state.categories[0]) => select('Category', 'category', state.categories.includes(current) ?
  options() : [...options(), [current,current]], current);
function checkedDate(value) {
  if (!validDate(value) || value > today()) throw Error('Enter a date on or before today.');
  return value;
}
function editor(id, preset = {}) {
  const entry = state.transactions.find(t => t.id === id);
  if (entry?.billId || entry?.goalId) return payments.payment(entry);
  const oldType = entry?.type || preset.type || 'expense';
  const date = entry?.date.slice(0, 10) || preset.date || today();
  const types = [['expense', 'Expense'], ['income', 'Income'], ['transfer', 'Transfer']];
  const category = entry?.category || preset.category || state.categories[0];
  const pay = oldType === 'pay';
  if (oldType === 'adjustment') return editAdjustment(entry);
  const funded = pay && state.goals.find(g => g.contributions.some(c => c.payId === id));
  const typeField = pay ? `<p class="hint">Edit the recorded split. Its total is the pay received. ${funded ?
    'This pay funds ' + e(funded.name) + '. Deleting the pay removes its linked contribution.' : ''}</p>`
    : select('Transaction type', 'type', types, oldType, 'id="edit-type"');
  const accountField = `<div id="edit-account">${select('Account', 'account', accountOptions(state), entry?.account || preset.account || 'revolut', 'id="edit-from"')}</div>`;
  displayForm(entry ? 'Edit transaction' : preset.title || 'New transaction',
    `<div class="stack">${typeField}${grid(dateInput('date', date) +
      (pay ? '' : euroField('Amount (€)', 'amount', entry?.amount ?? '')))}
      ${pay ? grid(keys.map(k => euroField(labelAccount(k) + ' (€)', k, entry.parts[k])).join('')) :
        grid(accountField + `<div id="edit-to">${select('To account', 'to', accountOptions(state), entry?.to || 'boi', 'id="edit-dest"')}</div>
          <div id="edit-category">${categoryField(category)}</div>`)}
      ${!pay && state.events.length ? `<div id="edit-event">${eventField(state,entry?.eventId)}</div>` : ''}
      ${pay ? '' : `<div id="income-options" class="grid">
        ${select('Source', 'source', Object.entries(sources), entry?.source || 'other')}
        <div id="edit-fuel">${field('Keep for fuel (€)', 'fuel', entry?.fuel ? euros(entry.fuel) : '', 'inputmode="decimal" placeholder="Optional"')}</div>
        </div>
        <label id="carry-fuel" class="check"><input type="checkbox" name="carry" ${entry?.carryFuel ? 'checked' : ''}>
          Move reserved fuel money first</label>`}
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
        if (type === 'income' && !updated.portfolioResult) {
          updated.source = data.get('source');
          if (updated.account !== 't212' && data.get('fuel')) {
            const fuel = positive(data.get('fuel'), true);
            if (fuel > updated.amount) throw Error('Fuel cannot exceed the income received.');
            if (fuel) updated.fuel = fuel;
          }
        }
        if (type === 'transfer' && data.has('carry') && ![updated.account, updated.to].includes('t212')) updated.carryFuel = true;
        if (type === 'expense') {
          const category = data.get('newCategory').trim() || data.get('category');
          if (updated.account === 'revolut' && data.get('eventId')) updated.eventId = data.get('eventId');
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
      const portfolio = $('edit-from').value === 't212';
      $('carry-fuel').hidden = type !== 'transfer' || portfolio || $('edit-dest').value === 't212';
      $('income-options').hidden = type !== 'income' || (portfolio && $('form').elements.portfolio.value === 'result');
      $('edit-fuel').hidden = portfolio;
      $('edit-to').hidden = type !== 'transfer';
      $('edit-category').hidden = type !== 'expense';
      if ($('edit-event')) $('edit-event').hidden = type !== 'expense' || $('edit-from').value !== 'revolut';
      $('edit-new-category').hidden = type !== 'expense';
      $('edit-portfolio').hidden = type === 'transfer' || $('edit-from').value !== 't212';
    };
    $('edit-type').addEventListener('change', updateFields);
    $('edit-from').addEventListener('change', updateFields);
    $('edit-dest').addEventListener('change', updateFields);
    $('form').elements.portfolio.addEventListener('change', updateFields);
    updateFields();
  }
}
function editAdjustment(entry) {
  const account = e(labelAccount(entry.account, state));
  displayForm('Edit balance adjustment',
    `<div class="stack"><p class="hint">${account}. A positive change increases the recorded balance${isDebt(entry.account) ? ' owed' : ''}.</p>
    ${grid(dateInput('date', entry.date.slice(0, 10)) + signedEuroField('Signed change (€)', 'amount', entry.amount))}</div>`,
    data => {
      const amount = cents(data.get('amount'), 2);
      if (!amount) throw Error('Enter a non-zero correction or delete this adjustment.');
      const date = checkedDate(data.get('date'));
      commit(next => editTransaction(next, { ...entry, amount, date }), 'Balance adjustment saved.');
    }, { remove: () => commit(next => editTransaction(next, null, entry.id), 'Balance adjustment deleted.') });
}
function editBalances() {
  const balanceKeys = Object.keys(state.balances);
  displayForm('Edit balances',
    `<p class="hint">Enter current balances. Changes are recorded as adjustments dated today and excluded from income and spending.</p>
    <div class="spaced">${grid(balanceKeys.map(k => (isDebt(k) ? euroField : signedEuroField)(e(labelAccount(k, state)) + ' (€)', k, state.balances[k])).join(''))}</div>
    <div id="balance-changes" class="spaced" aria-live="polite"></div>`,
    data => commit(next => {
      for (const key of balanceKeys) {
        const value = isDebt(key) ? positive(data.get(key), true) : cents(data.get(key));
        const amount = value - next.balances[key];
        if (amount) editTransaction(next, { id: uid(), type: 'adjustment', account: key, date: today(), amount, note: 'Manual balance correction' });
      }
    }, 'Balances updated.'));
  const changes = () => {
    const data = new FormData($('form'));
    const lines = balanceKeys.map(k => {
      try {
        const diff = cents(data.get(k)) - state.balances[k];
        return diff ? row(e(labelAccount(k, state)), (diff > 0 ? '+' : '') + money(state, diff)) : '';
      } catch { return ''; }
    }).join('');
    $('balance-changes').innerHTML = lines ? '<h3>Corrections to record</h3>' + lines : '';
  };
  $('fields').querySelectorAll('input').forEach(input => input.addEventListener('input', changes));
}
function editGoal(id) {
  const goal = state.goals.find(g => g.id === id);
  displayForm(goal ? 'Edit savings goal' : 'New savings goal',
    `<div class="stack">${nameInput('Goal name', goal?.name)}${grid(euroField('Target (€)', 'target', goal?.target ?? '') +
      dateField('Deadline (optional)', 'deadline', goal?.deadline || '') +
      select('Goal type', 'kind', [['standard', 'Savings goal'], ['emergency', 'Emergency fund']], goal?.kind || 'standard') +
      select('Reserve from', 'account', accountOptions(state).filter(([k]) => k === 'boi' || k === 'vault'), goal?.account || 'boi') +
      select('Priority', 'priority', [['1','High'],['2','Normal'],['3','Low']], String(goal?.priority || 2)) +
      select('Icon', 'icon', Object.entries(goalIcons), goal?.icon || 'target'))}</div>`,
    data => {
      const updated = { id: goal?.id || uid(), name: text(data, 'name'), target: positive(data.get('target')),
        deadline: data.get('deadline') || null, account: data.get('account'), kind: data.get('kind'),
        priority: Number(data.get('priority')), icon: data.get('icon'), contributions: goal?.contributions || [] };
      const total = sum(updated.contributions.map(c => c.amount));
      if (goal && updated.account !== goal.account && (goal.contributions.some(c => c.payId) || state.transactions.some(t => t.goalId === id))) {
        throw Error('This goal has linked pay or purchases. Keep its original account.');
      }
      if (goal && updated.account !== goal.account && total > Math.max(0, availableForGoal(state, updated.account))) {
        throw Error('The destination account does not have enough unreserved cash.');
      }
      commit(next => {
        next.goals = goal ? next.goals.map(g => g.id === id ? updated : g) : [...next.goals, updated];
      }, 'Goal saved.');
    }, {
      remove: goal ? () => commit(next => {
        next.goals = next.goals.filter(g => g.id !== id);
        for (const t of next.transactions) if (t.goalId === id) delete t.goalId;
      }, 'Goal removed. Purchases remain in Activity.') : undefined,
    });
  if (!goal) {
    const { kind, priority, icon } = $('form').elements;
    kind.onchange = () => {
      const emergency = kind.value === 'emergency';
      if (priority.value === (emergency ? '2' : '1')) priority.value = emergency ? '1' : '2';
      if (icon.value === (emergency ? 'target' : 'shield')) icon.value = emergency ? 'shield' : 'target';
    };
  }
}
function contribution(goalId, contributionId = '') {
  const goal = state.goals.find(g => g.id === goalId);
  if (!goal) return;
  const existing = goal.contributions.find(c => c.id === contributionId);
  displayForm(existing ? 'Edit contribution' : 'Add contribution',
    `<div class="stack"><p class="hint">Reserve cash in ${labelAccount(goal.account)} for ${e(goal.name)}. A reservation leaves your account balance and net worth unchanged.</p>
    ${grid(euroField('Amount (€)', 'amount', existing?.amount ?? '') + dateInput('date', existing?.date || today()))}
    ${existing?.payId ? '<p class="hint">Linked to a pay cheque. Change the date in Activity, or remove this contribution to release the money.</p>' : ''}</div>`,
    data => {
      const amount = positive(data.get('amount'));
      const increase = amount - (existing?.amount || 0);
      if (increase > Math.max(0, availableForGoal(state, goal.account))) {
        throw Error('There is not enough unreserved cash in this account.');
      }
      const updated = { ...existing, id: existing?.id || uid(), amount, date: checkedDate(data.get('date')) };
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
  if (existing?.payId) $('form').elements.date.readOnly = true;
}
function contributions(id) {
  const g = state.goals.find(goal => goal.id === id);
  if (!g) return;
  const funds = goalFunds(state,g);
  const items = [...g.contributions].sort((a,b) => b.date.localeCompare(a.date)).map(c =>
    row(displayDate(c.date) + (c.payId ? ' · Pay' : ''), button('Edit', 'edit-contribution', 'text-button',
      JSON.stringify([id, c.id])), money(state, c.amount))).join('');
  displayForm(g.name + ' contributions', row('Still reserved', money(state, funds.held), money(state,funds.spent) + ' used') +
    (funds.held ? button('Spend from goal','spend-goal','primary',id) : '') +
    '<h3 class="spaced">Saved</h3>' + (items || empty('No contributions yet.')) +
    (funds.purchases.length ? '<h3 class="spaced">Purchases</h3>' + transactions(state,funds.purchases) : ''));
}
function editBudget(category) {
  const old = state.budgets.find(b => b.category === category);
  displayForm(old ? 'Edit category budget' : 'New category budget',
    grid(categoryField(old?.category || category || undefined) + euroField('Monthly limit (€)', 'amount', old?.amount ?? '')),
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
      <p class="hint">Use Log payment when you pay a bill. If the expense is already recorded, link it or choose Mark paid.</p></div>`,
    data => commit(next => {
      const bill = { id: old?.id || uid(), name: text(data, 'name'), amount: positive(data.get('amount')), due: data.get('date'), frequency: data.get('frequency'), paid: old?.paid ?? [] };
      next.recurring = [...next.recurring.filter(b => b.id !== id), bill];
    }, 'Recurring expense saved.'),
    { remove: old ? () => commit(next => {
      next.recurring = next.recurring.filter(b => b.id !== id);
      for (const t of next.transactions) {
        if (t.billId === id) { delete t.billId; delete t.billDue; }
      }
    }, 'Schedule removed. Recorded expenses stay in Activity.') : undefined });
}
function billPayments(id, focusDue) {
  const bill = state.recurring.find(item => item.id === id);
  if (!bill) return;
  const date = today();
  const paid = new Set(bill.paid);
  const recent = [...paid].sort().slice(-6);
  const dates = [...new Set([...recent, ...billOccurrences(bill, shiftDay(date, -30), shiftDay(date, 29))])].sort();
  const linked = new Set(state.transactions.filter(t => t.billId === id).map(t => t.billDue));
  displayForm(bill.name + ' payments', `<p class="hint">Log payment records an expense. Use Mark paid if you already recorded it. Neither action sends a bank payment.</p>
    <div class="spaced">${dates.map(due => {
      const key = JSON.stringify([id,due]);
      const paidButton = linked.has(due) ? '' : button(paid.has(due) ? 'Undo paid' : 'Mark paid', 'toggle-bill-paid', 'text-button',key);
      const log = paid.has(due) && !linked.has(due) ? '' : button(linked.has(due) ? 'Edit payment' : 'Log payment','pay-bill','secondary',key);
      return row(displayDate(due), paidButton + log, paid.has(due) ? 'Paid' : due < date ? 'Overdue' : 'Unpaid');
    }).join('') || empty('No occurrences within 30 days.')}</div>`);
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
  }, 'Bill payment updated.');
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
  const inputs = $('payday-form').elements;
  $('suggestion-detail').textContent = explanation;
  const total = Math.round(sum(keys.map(k => Number(weights[k]) || 0)) * 100) / 100;
  const goal = state.goals.find(g => g.id === inputs.goalId?.value);
  if ($('pay-reserve')) $('pay-reserve').hidden = !goal;
  let preview;
  try { preview = paydayPreview(state, positive(amount), weights, inputs.nextPay.value); } catch { /* Incomplete form. */ }
  const show = value => money(state,value);
  $('payday-preview').innerHTML = row('Total allocation', total + '%') + (preview ?
    '<div class="split-rows">' + keys.map(k => row(labelAccount(k), show(preview.parts[k]), weights[k] + '%')).join('') + '</div>' : '');
  let ready = Boolean(preview);
  let progress = '';
  if (goal) {
    const { remaining, saved } = goalFunds(state,goal);
    const cap = preview ? Math.max(0, Math.min(remaining, preview.parts[goal.account],
      availableForGoal(preview.after, goal.account))) : 0;
    const schedule = goalSchedule({ ...state,preferences:{ ...state.preferences, nextPay:inputs.nextPay.value || null } },goal,today(),true);
    $('goal-cap').textContent = show(cap) + ' available from ' + labelAccount(goal.account) +
      (schedule ? ' · ' + show(schedule.each) + ' needed per pay' : '');
    $('goal-cap').dataset.cents = cap;
    $('goal-cap').dataset.target = schedule?.each || 0;
    $('pay-reserve').querySelector('[data-action="pace-goal"]').hidden = !schedule || schedule.each > cap;
    let reserve = 0;
    try { reserve = positive(inputs.reserve.value); } catch { /* Await input. */ }
    if (!reserve || reserve > cap) {
      ready = false;
      progress = '<p class="hint">Enter an amount within the available split or select No goal contribution.</p>';
    } else {
      const after = { ...preview.after, goals:state.goals.map(g => g.id === goal.id ? { ...g,
        contributions:[...g.contributions,{amount:reserve,date:today()}] } : g) };
      preview.plan = spendingPlan(after);
      progress = row(e(goal.name), show(saved + reserve), show(remaining - reserve) + ' left to save');
    }
  }
  $('pay-after').innerHTML = preview ? `<div class="after-pay"><h3>After this pay</h3>${progress}
    ${row('Safe to spend',show(preview.plan.free),show(preview.plan.daily) + ' per day through ' + displayDate(preview.plan.end))}
    ${preview.plan.shortfall ? row('Uncovered',show(preview.plan.shortfall)) : ''}</div>` : '';
  $('record-payday').disabled = !ready;
}
function applySuggestion() {
  const prefs = { ...state.preferences, nextPay: $('payday-form').elements.nextPay.value || null };
  const model = { ...state, preferences:prefs };
  const history = payHistory(model);
  const targets = new Map(state.goals.map(g => [g.id,goalSchedule(model,g,today(),true,history)?.each]));
  const result = suggestion(model, positive(view.payday.amount), today(), targets);
  view.payday.weights = result.weights;
  view.payday.explanation = `Revolut needs ${money(state, result.dailyNeeds)} for your buffer, events and fuel. You need ${money(state, result.billsGap)} in the vault for bills after available cash. ` +
    (result.overdueTotal ? `The bill total includes ${money(state, result.overdueTotal)} overdue in the past 30 days. ` : '') +
    `Your goals call for ${money(state, result.goals)} at this review. After available cash, they need ${money(state, result.goalGap)} from this pay.` +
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
    const v3 = store.preV4();
    const v2 = store.preV3();
    return original || previous || v2 || v3 ? `<div class="actions spaced">
      ${v3 ? button('Export pre-V4 copy', 'backup-v3', 'text-button') : ''}
      ${v2 ? button('Export pre-V3 copy', 'backup-v2', 'text-button') : ''}
      ${original ? button('Export pre-upgrade copy', 'backup-original', 'text-button') : ''}
      ${previous ? button('Export pre-restore copy', 'backup-previous', 'text-button') : ''}</div>` : '';
  } catch { return ''; }
}
function settings() {
  let lastExport;
  try { lastExport = localStorage.getItem(KEY + '.exported'); } catch { /* Optional reminder. */ }
  const reminder = validDate(lastExport) ? 'Last export started on ' + displayDate(lastExport) +
    (lastExport < shiftDay(today(), -30) ? '. A new backup is due.' : '.') : 'No recent export. Save a backup now.';
  displayForm('Settings', `<div class="stack">
    ${select('Appearance', 'appearance', [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']], state.appearance)}
    <div><h3>Money HQ 4.0</h3><div class="actions spaced">${button('Spending plan', 'safe')}${button('Customise overview', 'widgets')}${button('Accounts', 'extras')}${button('Change history', 'changes')}</div></div>
    <div><h3>Categories</h3><div class="actions spaced">${button('Manage categories', 'categories')}</div></div>
    <div><h3>Data and backup</h3><p class="hint spaced">Your records are stored in this browser on this device. ${reminder} Export backup makes a plain JSON file. Use Encrypted backup to add a passphrase.</p>
    <div class="actions spaced">${button('Export backup', 'backup')}${store.error ? '' : button('Encrypted backup', 'protected-export')}${button('Export CSV', 'csv')}${button('Restore backup', 'import')}</div>
    ${backupOptions()}
    <label class="field" hidden id="import-label">Backup JSON<input id="import-file" type="file" accept=".json,application/json"></label></div>
    <div class="actions">${button('Edit balances', 'balances')}${button('Erase all data', 'reset', 'danger')}</div></div>`,
    data => commit(next => { next.appearance = data.get('appearance'); }, 'Appearance saved.'));
}
function categories() {
  displayForm('Expense categories', button('Add category', 'category', 'primary') +
    `<div class="spaced">${state.categories.map(name => row(e(name),
      isFuel(name) ? button('Fuel limit', 'fuel-budget', 'text-button') : button('Edit', 'category', 'text-button', name, 'Edit ' + name))).join('')}</div>`);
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
  const names = items => new Map(items.map(x=>[x.id,spreadsheetText(x.name)]));
  const events = names(state.events), goals = names(state.goals), bills = names(state.recurring);
  const links = new Map(state.goals.flatMap(g => g.contributions.filter(c=>c.payId).map(c=>[c.payId,{id:g.id,value:c.amount}])));
  const rows = [['Date', 'Type', 'Amount EUR', 'Account', 'To account', 'Category', 'Note', ...keys.map(k => labelAccount(k) + ' split EUR'), 'Portfolio income or fee', 'Income source', 'For fuel EUR', 'Move fuel first', 'Event', 'Goal', 'Reserved from wages EUR', 'Bill', 'Bill due'],
    ...ordered(state).map(t => [t.date, t.type, euros(t.parts ? sum(Object.values(t.parts)) : t.amount), t.account && spreadsheetText(labelAccount(t.account, state)), t.to && spreadsheetText(labelAccount(t.to, state)),
      spreadsheetText(t.category || ''), spreadsheetText(t.note), ...keys.map(k => t.parts ? euros(t.parts[k]) : ''), t.portfolioResult ? 'Yes' : '',
      t.type === 'pay' ? 'Wages' : sources[t.source] || '', t.fuel ? euros(t.fuel) : '', t.carryFuel ? 'Yes' : '',
      events.get(t.eventId), goals.get(t.goalId || links.get(t.id)?.id), links.has(t.id) ? euros(links.get(t.id).value) : '',
      bills.get(t.billId),t.billDue])];
  download('\uFEFF' + rows.map(r => r.map(quote).join(',')).join('\r\n'), 'text/csv;charset=utf-8', 'money-hq-transactions.csv');
}
function passwordField(label,name) {
  return field(label,name,'','type="password" maxlength="512" required autocapitalize="off" autocomplete="off"');
}
function protectedExport() {
  displayForm('Encrypted backup', `<div class="stack"><p class="hint">Choose a unique passphrase of at least 12 characters and keep it somewhere safe. You need it to restore this file. Local records stay in browser storage.</p>
    ${passwordField('Passphrase','secret')}${passwordField('Repeat passphrase','repeat')}</div>`,
    async data => {
      if (data.get('secret') !== data.get('repeat')) throw Error('The two passphrases differ.');
      const result = await protectBackup(state,data.get('secret'));
      displayForm('Backup ready','<p>Your password-protected JSON file is ready. Save it somewhere private.</p>', () => {
        download(JSON.stringify(result),'application/json','money-hq-protected.json');
        try { localStorage.setItem(KEY + '.exported',today()); } catch { /* Optional reminder. */ }
      }, {label:'Save file'});
      return false;
    },{label:'Prepare file'});
}
function applyBackup(decoded) {
  const restored = validate(decoded);
  if (!confirm(`Replace this device’s Money HQ records with the backup? It contains ${restored.transactions.length} transactions and ${restored.goals.length} goals.`)) return false;
  state = store.write(restored, true);
  journal.length = 0;
  try { localStorage.removeItem(KEY + '.exported'); } catch { /* Optional reminder. */ }
  view.payday = { amount: '', date: today(), weights: { ...state.allocation }, explanation: '' };
  view.filters = { search: '', account: '', from: '', to: '' };
  view.activityLimit = 50;
  view.projectionDrafts = {};
  notify('Backup restored.');
  finishForm({ preserveProjection:false });
  return false;
}
async function restore(file, version) {
  try {
    if (file.size > 25 * 1024 * 1024) throw Error('Choose a backup smaller than 25 MB.');
    const contents = await file.text();
    if (!dialog.open || version !== dialogVersion) return;
    let decoded;
    try { decoded = JSON.parse(contents); } catch { throw Error('The selected file is not valid JSON.'); }
    if (isProtected(decoded)) {
      displayForm('Unlock backup',passwordField('Passphrase','secret'),
        async data => applyBackup(await readProtected(decoded,data.get('secret'))),{label:'Unlock and review'});
      return;
    }
    mutate(() => applyBackup(decoded), message => formError('Backup could not be restored. ' + message));
  } catch (issue) { formError('Backup could not be restored. ' + issue.message); }
}
const payments = paymentActions({ getState: () => state, commit, displayForm, positive, checkedDate, editor, view, navigate });
const actions = {
  ...payments.actions,
  ...eventActions({ getState:() => state, view, navigate, commit, displayForm, positive }),
  wrapped: period => wrapped(state,period,displayForm),
  score: () => explainScore(state,displayForm),
  scenario: () => whatIf(state,displayForm,positive),
  checks: () => checkEntries(state,displayForm,commit),
  'review-today': () => {
    Object.assign(view,{reviewDays:7, reviewEnd:'', reviewDay:''});
    navigate('review');
  },
  'review-days': days => { view.reviewDays = Number(days); view.reviewDay = ''; render(); },
  'review-end': day => { view.reviewEnd = day === today() ? '' : day; view.reviewDay = ''; render(); },
  'review-date': day => {
    view.reviewDay = day;
    render();
    document.querySelector(`[data-action="review-date"][data-id="${day}"]`)?.focus({ preventScroll:true });
  },
  'review-activity': raw => {
    const [from,to,category] = JSON.parse(raw);
    view.filters = {from,to,category,expenses:true,search:'',account:''};
    view.activityLimit = 50;
    navigate('activity');
  },
  'clear-filters': () => {
    view.filters = { from:'',to:'',account:'',search:'' };
    view.activityLimit = 50;
    render();
  },
  'guess-payday': () => {
    const estimated = payHistory(state).estimate;
    if (!estimated) return;
    const field = $('dialog').open ? $('form').elements.nextPay : $('payday-form').elements.nextPay;
    field.value = estimated;
    field.dispatchEvent(new Event('input',{bubbles:true}));
  },
  'pace-goal': () => {
    const field = $('payday-form').elements.reserve;
    const target = Number($('goal-cap').dataset.target);
    if (!target) return;
    field.value = euros(target);
    field.dispatchEvent(new Event('input',{bubbles:true}));
  },
  'max-goal': () => {
    const field = $('payday-form').elements.reserve;
    const cap = Number($('goal-cap').dataset.cents);
    if (!cap) return;
    field.value = euros(cap);
    field.dispatchEvent(new Event('input',{bubbles:true}));
  },
  ...extraActions({ getState: () => state, view, editor, editBudget, displayForm, finishForm, commit, positive,
    checkedDate, notify, formError, journal, navigate, currentDialog: () => dialogVersion,
    undo: () => {
      const item = journal[0];
      if (!item) return;
      state = store.write({ ...item.previous, privacy: state.privacy, appearance: state.appearance });
      journal.shift();
      store.saveHistory(journal);
      view.payday = { amount: '', date: today(), weights: { ...state.allocation }, explanation: '' };
      view.projectionDrafts = {};
      view.filters = { search: '', account: '', from: '', to: '' };
      finishForm({ preserveProjection: false });
      notify('Change undone.');
    } }),
  payday: () => navigate('payday'),
  navigate, activity: () => navigate('activity'), goals: () => navigate('goals'),
  range: id => { view.range = id; render(); document.querySelector(`[data-action="range"][data-id="${id}"]`)?.focus(); },
  transaction: editor, balances: editBalances, goal: editGoal, contribution, contributions,
  'edit-contribution': id => contribution(...JSON.parse(id)),
  'toggle-sign': name => {
    const input = $('form').elements.namedItem(name);
    if (!(input instanceof HTMLInputElement)) return;
    input.value = input.value.startsWith('-') ? input.value.slice(1) : '-' + input.value;
    input.dispatchEvent(new Event('input'));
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
  'protected-export': protectedExport,
  backup: () => {
    const body = store.error ? store.rawBackup() : JSON.stringify(state, null, 2);
    download(body || '', 'application/json', store.error ? 'money-hq-original.json' : 'money-hq-backup.json');
    if (!store.error) try { localStorage.setItem(KEY + '.exported', today()); } catch { /* Optional reminder. */ }
  },
  'backup-v3': () => download(store.preV4(), 'application/json', 'money-hq-pre-v4.json'),
  'backup-v2': () => download(store.preV3(), 'application/json', 'money-hq-pre-v3.json'),
  'backup-original': () => download(store.originalBackup(), 'application/json', 'money-hq-pre-upgrade.json'),
  'backup-previous': () => download(store.previousBackup(), 'application/json', 'money-hq-pre-restore.json'),
  csv,
  import: () => { $('import-label').hidden = false; $('import-file').click(); },
  reset: () => {
    if (!confirm('Permanently erase all Money HQ records and local recovery copies? Export a backup first if you need it.')) return;
    state = store.erase();
    journal.length = 0;
    try { localStorage.removeItem(KEY + '.exported'); } catch { /* Optional reminder. */ }
    view.payday = { amount: '', date: today(), weights: { ...state.allocation }, explanation: '' };
    dialog.close();
    navigate('overview');
    Object.assign(view, { projectionDrafts: {}, filters: { search: '', account: '', from: '', to: '' }, spendMonth: '' });
    notify('Money HQ data erased.');
  },
};
// Swiping only opens the editor. Deletion always requires a separate confirmation.
let swipe;
$('main').addEventListener('pointerdown', event => {
  const row = event.target.closest('.transaction[data-entry]');
  swipe = event.isPrimary && event.pointerType === 'touch' && row && !event.target.closest('button')
    ? { id: row.dataset.entry, start: event.clientX, y: event.clientY, pointer: event.pointerId } : null;
});
$('main').addEventListener('pointercancel', () => { swipe = null; });
$('main').addEventListener('pointerup', event => {
  const start = swipe;
  swipe = null;
  if (start && start.pointer === event.pointerId && start.start - event.clientX >= 55 &&
      Math.abs(event.clientY - start.y) < 30 && !pending && !dialog.open) editor(start.id);
});
const lockedActions = new Set(['undo', 'save-weights', 'clear-basis', 'reset', 'toggle-bill-paid']);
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
    if (target.name === 'goalId') {
      view.payday.reserve = '';
      target.form.elements.reserve.value = '';
    }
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
  if (['cal-month', 'report-month'].includes(target.id)) actions[target.id](target.value);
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
      const goalId = data.get('goalId');
      const contribution = goalId ? positive(data.get('reserve')) : 0;
      const nextPay = data.get('nextPay') || null;
      commit(next => recordPay(next, entry, { goalId, amount:contribution, nextPay }), 'Pay cheque recorded.');
      view.payday = { amount:'', date:today(), weights:{ ...state.allocation }, explanation:'' };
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
// A Home Screen app may stay suspended overnight. Refresh date-dependent
// numbers on return, but leave unfinished entries untouched.
let lastDay = today();
function refreshDay() {
  const now = today();
  if (now === lastDay || dialog.open || pending || document.hidden) return;
  if (view.payday.date === lastDay && !view.payday.amount) view.payday.date = now;
  if (view.payday.nextPay < now) delete view.payday.nextPay;
  lastDay = now;
  view.payday.explanation = '';
  render();
}
document.addEventListener('visibilitychange',refreshDay);
window.addEventListener('pageshow',refreshDay);
dialog.addEventListener('close',refreshDay);
setInterval(refreshDay,60000);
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
