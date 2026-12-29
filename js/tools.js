import { payHistory, fuelPattern } from './cycle.js';
import { today, shiftDay, fuelCategory, sources, uid, spendingPlan, net, editTransaction,
  validDate, sum } from './finance.js';
import { $, escape as e, glyph, button, row, empty, amount as money, displayDate, displayMonth, labelAccount,
  accountOptions, field, select, grid, euroField, dateField, stat, progress } from './ui.js';
import { previewStatement, importEntry } from './statement.js';
import { transactions } from './views.js';

export function extraActions({ getState, view, editor, editBudget, displayForm, commit,
  positive, checkedDate, formError, journal, undo, navigate, currentDialog }) {
  const name = key => labelAccount(key, getState());
  const banks = () => accountOptions(getState()).filter(([k]) => k !== 't212');
  const show = value => money(getState(), value);
  const optionalEuro = (label, key) => field(label, key, '', 'inputmode="decimal" maxlength="15" placeholder="Optional"');
  function quick() {
    const choices = [
      ['up', 'Expense', 'transaction'], ['fuel', 'Log fuel', 'log-fuel'], ['wallet', 'Payday', 'payday'],
      ['gift', 'One-off income', 'one-off'], ['activity', 'Transfer', 'transfer'], ['target', 'New goal', 'goal'],
    ];
    displayForm('Add', `<div class="quick-grid">${choices.map(([icon, text, action]) =>
      button(glyph(icon, 24) + text, action, 'quick-choice')).join('')}</div>`);
  }

  function oneOff() {
    const options = Object.entries(sources);
    const line = i => `<fieldset class="deposit-line"><legend>Part ${i + 1}</legend>
      ${grid(select('Source', 'source', options, i ? 'other' : 'gift') +
        euroField('Amount (€)', 'amount') + optionalEuro('Keep for fuel (€)', 'fuel') +
        select('Paid into', 'account', banks(), 'boi'))}
      ${i ? button('Remove part', 'drop-part', 'text-button', String(i)) : ''}</fieldset>`;
    displayForm('One-off income', `<div class="stack">
      <p class="hint">Enter each amount once, in the account that received it. Exclude any returned stake already counted in your balances. Leave the fuel box blank for unrestricted money.</p>
      ${grid(dateField('Date', 'date', today(), `required max="${today()}"`) + field('Note', 'note', '', 'maxlength="300" placeholder="Optional"'))}
      <div id="parts">${line(0)}</div>
      ${button('+ Split by source or account', 'add-part', 'secondary')}
      <div id="deposit-preview" aria-live="polite"></div>
      <p class="hint">Each part creates its own editable entry. Wage totals and payday percentages stay unchanged. Log any later move between accounts as a transfer.</p>
      </div>`, data => {
        const entries = read(data);
        commit(next => { for (const t of entries) editTransaction(next, t); }, 'One-off income recorded.');
      }, { label: 'Record income' });
    function read(data) {
      const fuels = data.getAll('fuel'), accounts = data.getAll('account'), source = data.getAll('source');
      return data.getAll('amount').map((raw, i) => {
        const amount = positive(raw), fuel = fuels[i] ? positive(fuels[i], true) : 0;
        if (fuel > amount) throw Error('Fuel cannot exceed the amount of that part.');
        return { id: uid(), type: 'income', amount, source: source[i], account: accounts[i], date: checkedDate(data.get('date')),
          note: data.get('note').trim(), ...(fuel ? { fuel } : {}) };
      });
    }
    function preview() {
      const data = new FormData($('form'));
      let entries;
      try { entries = read(data); } catch { $('deposit-preview').textContent = 'Complete each part to preview the total.'; return; }
      $('deposit-preview').innerHTML = row('Total to record', show(sum(entries.map(t => t.amount)))) +
        row('Of which for fuel', show(sum(entries.map(t => t.fuel || 0))));
    }
    const add = $('fields').querySelector('[data-action="add-part"]');
    add.onclick = () => {
      const parts = $('parts');
      parts.insertAdjacentHTML('beforeend', line(parts.children.length));
      add.hidden = parts.children.length >= 12;
      parts.lastElementChild.querySelector('select').focus();
      preview();
    };
    $('parts').onclick = event => {
      const remove = event.target.closest('[data-action="drop-part"]');
      if (!remove) return;
      remove.closest('fieldset').remove();
      [...$('parts').querySelectorAll('legend')].forEach((el, i) => { el.textContent = 'Part ' + (i + 1); });
      add.hidden = false;
      preview();
    };
    $('fields').oninput = preview;
    preview();
  }

  function fuel() {
    const state = getState(), f = spendingPlan(state).fuel;
    const pattern = fuelPattern(state);
    const insight = !state.privacy && pattern.count ? `<h3 class="spaced">Recent fill-ups</h3>
      ${row('Average cost',show(pattern.average),'Last ' + pattern.count + ' entries')}
      ${pattern.interval ? row('Average gap',pattern.interval + ' days', 'Estimated monthly cost ' + show(pattern.month)) +
        row('Next fill-up estimate',displayDate(pattern.estimate), 'Based on recorded gaps') :
        '<p class="hint">Log fuel on three different days to see a timing estimate.</p>'}` : '';
    const entries = Object.entries(f.funds).filter(([, amount]) => amount > 0);
    const budget = f.limit ? row(f.spent > f.limit ? 'Over limit' : 'Remaining', show(Math.abs(f.limit - f.spent)),
      'Monthly limit ' + show(f.limit)) + (state.privacy ? '' : progress(100 * f.spent / f.limit, 'Fuel budget used')) : '';
    displayForm('Fuel', `<div class="stat-grid">${stat('Spent this month', show(f.spent))}${stat('Reserved for fuel', show(f.held))}</div>
      ${budget}<div class="actions spaced">${button('Log fuel', 'log-fuel', 'primary')}${button(f.limit ? 'Edit fuel limit' : 'Set fuel limit', 'fuel-budget')}</div>
      <h3 class="spaced">Fuel money</h3>
      ${entries.map(([key, amount]) => row(e(name(key)), show(amount))).join('') || empty('You can set aside some or all of a gift when you record it.')}
      ${f.held > f.backed && !state.privacy ? '<p class="form-error">Check your balances. Some fuel money is no longer covered.</p>' : ''}
      <p class="hint spaced">Fill-ups use the fuel money in the account you pay from first. It carries over each month. If you move it, choose “Move reserved fuel money first” on the transfer.</p>
      <div class="actions spaced">${button('One-off income','one-off')}${button('Transfer', 'transfer')}</div>
      ${insight}<h3 class="spaced">${displayMonth(today().slice(0,7))}</h3>
      ${transactions(state, f.fills.sort((a,b) => b.date.localeCompare(a.date)))}`);
  }
  function logFuel() {
    const state = getState();
    const f = spendingPlan(state).fuel;
    const first = f.funds.revolut ? 'revolut' : banks().find(([k]) => f.funds[k])?.[0] || 'revolut';
    displayForm('Log fuel', `<div class="stack">
      ${euroField('Amount (€)', 'amount')}
      ${select('Paid from', 'account', banks().map(([k, label]) => [k, label +
        (f.funds[k] ? ' · ' + show(f.funds[k]) + ' for fuel' : '')]), first)}
      ${dateField('Date', 'date', today(), `max="${today()}" required`)}
      ${field('Note', 'note', '', 'maxlength="300" placeholder="Optional"')}</div>`,
      data => commit(next => {
        const category = fuelCategory(next);
        if (!next.categories.includes(category)) next.categories.push(category);
        editTransaction(next, { id: uid(), type: 'expense', category, account: data.get('account'),
          amount: positive(data.get('amount')), note: data.get('note').trim(), date: checkedDate(data.get('date')) });
      }, 'Fuel recorded.'));
  }

  function safe() {
    const s = getState(), p = spendingPlan(s);
    const futureFuel = p.fuelNeed - p.fuel.remaining;
    const fuelDetail = show(p.fuel.funds.revolut) + ' reserved here · ' + show(p.fuelGap) + ' extra for your limit';
    displayForm('Safe to spend', `<div class="stack">
      <div class="stat-grid">${stat('Available', show(p.free))}${stat('Per day', show(p.daily))}
      ${stat(p.days === 1 ? 'Today' : 'Next ' + Math.min(p.days, 7) + ' days', show(p.week))}${stat('Shortfall', show(p.shortfall))}</div>
      <div>${row('Revolut', show(p.balance))}
      ${row('Fuel protected', show(p.protectedFuel), fuelDetail)}
      ${row('Bills to cover', show(p.uncovered), show(p.due) + ' due, less available vault funds')}
      ${row('Upcoming events',show(p.eventReserve))}${row('Minimum buffer', show(p.buffer))}</div>
      <p class="hint">Through ${displayDate(p.end)} inclusive. ${p.planned ? '' : 'Using seven days until you set a future payday. '}This estimate includes unpaid bills from the past 30 days through that date and assumes no new income.</p>
      <p class="hint">Fuel covers the money reserved in Revolut and any unmet part of your fuel budget. ${p.fuel.limit ? 'The budget includes ' + show(p.fuel.remaining) + ' left this month' + (futureFuel ? ' and ' + show(futureFuel) + ' for later months' : '') + '.' : 'Set a monthly limit in Fuel to plan for future fill-ups.'}</p>
      ${grid(dateField('Next payday', 'nextPay', p.planned ? p.end : '', `min="${today()}" max="${shiftDay(today(),366)}"`) +
        euroField('Revolut buffer (€)', 'buffer', p.buffer))}
      ${payHistory(s).estimate ? button('Use ' + displayDate(payHistory(s).estimate) + ' from pay history','guess-payday','text-button') : ''}
      <div class="actions">${button('Test a purchase', 'simulate')}${button('What if?', 'scenario')}${button('Bills until payday','agenda')}</div></div>`, data => commit(next => {
        const date = data.get('nextPay') || null;
        if (date && (date < today() || date > shiftDay(today(),366))) throw Error('Choose a payday within a year or clear the date.');
        next.preferences.nextPay = date;
        next.preferences.buffer = positive(data.get('buffer'), true);
      }, 'Spending plan saved.'));
  }
  function simulate() {
    const s = getState(), p = spendingPlan(s);
    displayForm('Test a purchase', `<div class="stack">
      <p class="hint">See what an extra Revolut purchase would leave after bills, fuel, events and your buffer. This uses your saved plan and records nothing.</p>
      ${euroField('Purchase (€)', 'purchase')}<div aria-live="polite" id="simulation"></div></div>`);
    const input = $('form').elements.purchase;
    input.oninput = () => {
      try {
        const price = positive(input.value, true);
        $('simulation').innerHTML = row('Revolut afterwards', show(p.balance - price)) +
          row('Available afterwards', show(Math.max(0, p.free - price))) +
          row('New net worth', show(net(s.balances) - price)) +
          row('Shortfall', show(Math.max(0, price - p.free) + p.shortfall));
      } catch (issue) { $('simulation').textContent = issue.message; }
    };
  }
  function widgets() {
    const { hidden } = getState().preferences;
    const items = { accounts: 'Accounts', month: 'Monthly totals', goals: 'Savings goals', recent: 'Recent activity', insight: 'Financial insight' };
    displayForm('Customise overview', Object.entries(items).map(([id, label]) =>
      `<label class="check"><input type="checkbox" name="widgets" value="${id}" ${hidden.includes(id) ? '' : 'checked'}>${label}</label>`).join(''),
    data => commit(s => { s.preferences.hidden = Object.keys(items).filter(id => !data.getAll('widgets').includes(id)); }, 'Overview updated.'));
  }
  function extras() {
    const s = getState();
    displayForm('Accounts', `<div class="actions">${button('Edit balances', 'balances') + button('Add account', 'extra')}</div>
      <p class="hint spaced">Bank accounts can receive transfers. Update other assets and liabilities in Edit balances. Your four original accounts keep their payday split.</p>
      ${s.extras.map(x => row(e(x.name), button('Edit','extra','text-button',x.id), show(s.balances[x.id]))).join('')}`);
  }
  function extra(id) {
    const s = getState();
    const old = s.extras.find(x => x.id === id);
    const inUse = old && (s.balances[id] || s.transactions.some(t => t.to === id || t.account === id));
    displayForm(old ? 'Edit account' : 'Add account', `<div class="stack">
      ${field('Name','name',old?.name || '', 'required maxlength="48"')}
      ${old ? '' : select('Type', 'kind', [['bank','Bank account'],['asset','Other asset'],['loan','Liability']], 'bank') + euroField('Opening amount (€)', 'amount', 0)}
      ${inUse ? '<p class="hint">Only empty accounts without activity can be removed.</p>' : ''}</div>`,
    data => commit(next => {
      const label = data.get('name').trim();
      if (!label || Object.keys(next.balances).some(k => k !== id && name(k).toLowerCase() === label.toLowerCase())) {
        throw Error('Choose a unique account name.');
      }
      if (old) next.extras.find(x => x.id === id).name = label;
      else {
        const kind = data.get('kind'), account = kind + '-' + uid();
        const amount = positive(data.get('amount'), true);
        next.extras.push({ kind, name: label, id: account });
        next.balances[account] = 0;
        if (amount) editTransaction(next, { id: uid(), type: 'adjustment', account, amount, date: today(), note: 'Opening balance' });
      }
    }, 'Accounts updated.'), { remove: old && !inUse ? () => commit(next => {
      next.extras = next.extras.filter(x => x.id !== id);
      delete next.balances[id];
    }, 'Account removed.') : undefined });
  }
  function changes() {
    displayForm('Change history', `<p class="hint">Undo the most recent change first. Up to ten changes are kept on this device when space allows. Restoring or erasing clears history.</p>
    ${journal.map(({ message, time }, index) => row(e(message), index ? '' : button('Undo', 'undo', 'secondary'), e(time))).join('') || empty('No recent changes.')}`);
  }

  function statement() {
    const state = getState();
    displayForm('Import a statement', `<div class="stack">${select('Account', 'account', banks(), 'revolut')}
      <p class="hint">Choose a EUR CSV with Date, Description and signed Amount columns. Use DD/MM/YYYY or YYYY-MM-DD. Review the rows before importing.</p>
      <label class="field">Statement CSV<input id="statement-file" type="file" accept=".csv,text/csv"></label></div>`);
    const version = currentDialog();
    $('statement-file').onchange = async event => {
      const file = event.target.files[0];
      if (!file) return;
      const account = $('form').elements.account.value;
      event.target.value = '';
      const stale = () => currentDialog() !== version || !$('dialog').open || getState() !== state;
      try {
        if (file.size > 2000000) throw Error('Choose a statement under 2 MB.');
        const contents = await file.text();
        if (stale()) return;
        const entries = previewStatement(contents, state, account);
        const controls = entries.map(({ t, duplicate, error }, i) => {
          if (error) return empty(e(error));
          const choices = t.type === 'expense' ? state.categories.map(c => [c,c]) : Object.entries(sources);
          const title = `${displayDate(t.date)} · ${show(t.type === 'expense' ? -t.amount : t.amount)}`;
          return `<div class="statement-row"><b>${title}</b><p>${e(t.note)}</p>
          ${duplicate ? '<p class="form-error">Possible duplicate</p>' : ''}
          ${select('Record as', 'entry' + i, [['','Skip'], ...choices], '')}</div>`;
        }).join('');
        displayForm('Review · ' + name(account), `<p class="hint">All rows start skipped. Leave transfers, wages and previously logged entries skipped. Importing changes the account balance. Matches check the date, amount and account.</p>${controls}`,
        data => {
          const selected = entries.flatMap((entry, i) => {
            const choice = data.get('entry' + i);
            return choice ? [importEntry(entry, choice, state.categories)] : [];
          });
          if (!selected.length) throw Error('Choose at least one entry to import.');
          commit(next => { for (const t of selected) editTransaction(next, t); }, selected.length + ' statement entries recorded.');
        }, { label: 'Import selected' });
      } catch (issue) { if (!stale()) formError(issue.message); }
    };
  }
  return {
    quick, fuel, safe, simulate, widgets, changes, undo, extras, extra, statement, 'one-off': oneOff,
    'worth-info': () => displayForm('Net worth', '<p>Money HQ adds your account balances, investments and other assets, then deducts debt. Goals and fuel reservations are already in your balances. Earlier values are estimates reconstructed from activity and corrections.</p>'),
    'log-fuel': logFuel, 'fuel-budget': () => editBudget(fuelCategory(getState())),
    transfer: () => editor('', { type: 'transfer', title: 'Transfer' }),
    day: date => {
      if (!validDate(date)) return;
      view.day = date;
      navigate('calendar');
      const detail = $('main').querySelector('.dashboard .stack .card');
      if (detail.getBoundingClientRect().top > innerHeight / 2) detail.scrollIntoView({ block: 'center' });
    },
    'day-entry': date => editor('', { date }),
    'cal-month': month => {
      if (!validDate(month + '-01') || month > '9998-12') return;
      view.day = month === today().slice(0,7) ? today() : month + '-01';
      navigate('calendar');
    },
    'report-month': month => {
      if (!validDate(month + '-01') || month > today().slice(0,7)) return;
      view.reportMonth = month;
      navigate('reports');
    },
    print: () => { if (!getState().privacy && view.tab === 'reports') window.print(); },
  };
}
