import { eventField } from './events.js';
import { uid, euros, today, transactionDay, editTransaction, isFuel, daysBetween, spendingPlan } from './finance.js';
import { recordBill, goalFunds } from './cycle.js';
import { escape as e, $, amount as money, accountOptions, labelAccount, displayDate, row, button,
  dateField, select, euroField, field, grid, empty } from './ui.js';

export function paymentActions({ getState, commit, displayForm, positive, checkedDate, editor, view, navigate }) {
  const banks = s => accountOptions(s).filter(([k]) => k !== 't212');
  function purchase({ goal, bill, due, old, event } = {}) {
    const s = getState();
    const available = goal && goalFunds(s, goal).held;
    const desc = goal ? `Spend from <b>${e(goal.name)}</b> in ${labelAccount(goal.account)}. ${money(s, available)} still reserved. This records a purchase paid directly from this account. ${goal.kind === 'emergency' ? 'The amount used will be added to what you need to save.' : 'Your progress towards the target stays the same.'}` :
      bill ? `${e(bill.name)} · due ${displayDate(due)}. ${old ? 'Deleting this expense reopens the scheduled payment.' :
        'Saving records an expense and marks this date paid. No bank payment is sent.'}` : '';
    const preferred = bill ? 'Subscriptions' : goal ? 'Holiday' : null;
    const categories = s.categories.filter(c => !(goal || event) || !isFuel(c));
    if (goal && !categories.includes('Holiday') && goal.icon === 'plane') categories.unshift('Holiday');
    if (!categories.length) categories.push('Other');
    const choices = categories.map(c => [c,c]);
    const initial = old?.category || (preferred && categories.includes(preferred) ? preferred : categories[0]);
    const matches = bill && !old ? s.transactions.filter(t => t.type === 'expense' && !t.billId && !t.goalId && !t.eventId &&
      t.account !== 't212' && t.amount === bill.amount && Math.abs(daysBetween(transactionDay(t),due)) <= 7) : [];
    const matching = matches.length ? `<div class="match"><p class="hint">Already recorded? Link a matching expense to avoid counting it twice.</p>
      ${matches.map(t => row(e(t.category),button('Link','link-bill','text-button',JSON.stringify([bill.id,due,t.id])),
        `${displayDate(t.date)} · ${e(labelAccount(t.account,s))} · ${money(s,t.amount)}${!s.privacy && t.note ? ' · ' + e(t.note) : ''}`)).join('')}</div>` : '';
    const category = select('Category','category',choices,initial);
    const date = dateField('Date','date',old ? transactionDay(old) : event && event.end < today() ? event.end : today(), `required max="${today()}"`);
    const account = goal || event ? '' : select('Paid from','account',banks(s),old?.account || 'revolut');
    const recent = [...new Set(s.transactions.filter(t => t.type === 'expense' && categories.includes(t.category)).map(t => t.category))].slice(0,3);
    const chips = !goal && !bill && recent.length ? `<div class="category-picks">${recent.map(c => button(e(c),'choose-category','choice',c)).join('')}</div>` : '';
    // A repeat starts an editable draft. Never copy a reservation or paid marker.
    const templates = [];
    if (!goal && !bill && !event && !s.privacy) {
      for (const t of s.transactions) {
        if (t.type !== 'expense' || t.billId || t.goalId || t.eventId || t.account === 't212' ||
            isFuel(t.category) || !t.amount || t.note.length > 300 || /[\r\n]/.test(t.note)) continue;
        if (templates.some(x => x.account === t.account && x.category === t.category &&
          x.amount === t.amount && x.note === t.note)) continue;
        templates.push(t);
        if (templates.length === 5) break;
      }
    }
    const repeats = templates.length ? select('','repeat',[['','Repeat a recent expense…'],
      ...templates.map(t => [t.id,`${money(s,t.amount)} · ${t.note || t.category} · ${labelAccount(t.account,s)}`])],'','aria-label="Repeat a recent expense"') : '';
    const title = old ? 'Edit payment' : bill ? 'Log bill payment' : goal ? 'Spend from goal' : 'Log expense';
    displayForm(title, `<div class="stack">${desc ? `<p class="hint">${desc}</p>` : ''}${matching}${repeats}
      ${grid(euroField('Amount (€)','amount',old?.amount ?? bill?.amount ?? '') + date)}
      <div>${category}${chips}</div>${account}${goal || bill ? '' : eventField(s,event?.id)}
      ${field('Note','note',old?.note ?? bill?.name ?? goal?.name ?? '', 'maxlength="300" placeholder="Optional"')}
      <div id="purchase-preview" aria-live="polite"></div></div>`,
      data => commit(next => {
        const amount = positive(data.get('amount'));
        const t = { type:'expense', id:old?.id || uid(), date:checkedDate(data.get('date')), amount,
          account:goal?.account || data.get('account') || 'revolut', category:data.get('category'), note:data.get('note').trim() };
        if (old && t.date === transactionDay(old)) t.date = old.date;
        if (goal) t.goalId = goal.id;
        if (data.get('eventId')) t.eventId = data.get('eventId');
        if (!next.categories.includes(t.category)) next.categories.push(t.category);
        if (bill && !old) recordBill(next,bill.id,due,t);
        else editTransaction(next,t);
      }, old ? 'Payment updated.' : bill ? 'Expense recorded and bill marked paid.' : 'Expense saved.'),
      { label:old ? 'Save' : 'Record expense', remove:old ? () =>
        commit(next => editTransaction(next,null,old.id), 'Payment removed.') : undefined });
    const update = () => {
      const data = new FormData($('form'));
      for (const chip of document.querySelectorAll('.category-picks button')) {
        chip.setAttribute('aria-pressed',chip.dataset.id === data.get('category'));
      }
      const preview = $('purchase-preview');
      preview.textContent = '';
      if (!data.get('amount') || s.privacy) return;
      try {
        const amount = positive(data.get('amount'));
        const account = goal?.account || data.get('account') || 'revolut';
        const left = s.balances[account] + (old?.account === account ? old.amount : 0) - amount;
        preview.innerHTML = row(e(labelAccount(account,s)) + ' after',money(s,left)) +
          (goal ? row('Still reserved',money(s,available + (old?.amount || 0) - amount)) : '');
      } catch { /* Wait for a complete amount. */ }
    };
    if (templates.length) {
      const fields = $('form').elements;
      fields.repeat.onchange = () => {
        const sample = templates.find(t => t.id === fields.repeat.value);
        if (!sample) return;
        fields.repeat.value = '';
        fields.amount.value = euros(sample.amount);
        fields.account.value = sample.account;
        fields.category.value = sample.category;
        fields.note.value = sample.note;
        if (fields.eventId) fields.eventId.value = '';
        update();
      };
    }
    $('fields').oninput = update;
    update();
  }
  function payment(old) {
    const s = getState();
    const goal = s.goals.find(g => g.id === old.goalId);
    const bill = s.recurring.find(b => b.id === old.billId);
    purchase({old, goal, bill, due:old.billDue});
  }
  function agenda() {
    const s = getState(), p = spendingPlan(s);
    const due = p.bills.sort((a,b) => a.date.localeCompare(b.date));
    displayForm('Until payday',`<p class="hint">Through ${displayDate(p.end)}. Includes unpaid bills from the past 30 days. ${p.planned ? '' : 'Set your payday to change the seven-day window.'}</p>
      <div class="spaced">${row('Event budgets',money(s,p.eventReserve))}${row('Bills due',money(s,p.due))}${row('Covered by the vault',money(s,p.due - p.uncovered))}
      ${row('To cover in Revolut',money(s,p.uncovered))}</div>
      <div class="spaced">${due.map(b => row(e(b.name),button('Log payment','pay-bill','text-button',JSON.stringify([b.id,b.date])),
        `${displayDate(b.date)} · ${money(s,b.amount)}${b.date < today() ? ' · Overdue' : ''}`)).join('') || empty('No unpaid bills in this window.')}</div>
      <div class="spaced actions">${button('Add bill','bill')}${button('Events','navigate','secondary','events')}${button('Spending plan','safe')}${button('Calendar','navigate','text-button','calendar')}</div>`);
  }
  return {
    actions: {
      'quick-expense': () => purchase(),
      'event-purchase': id => purchase({ event:getState().events.find(x=>x.id===id) }),
      'choose-category': category => {
        const control = $('form').elements.category;
        control.value = category;
        control.dispatchEvent(new Event('input',{bubbles:true}));
      },
      'pay-bill': key => {
        const [id,due] = JSON.parse(key);
        const s = getState();
        const paid = s.transactions.find(t => t.billId === id && t.billDue === due);
        if (paid) return editor(paid.id);
        const bill = s.recurring.find(b => b.id === id);
        if (bill && !bill.paid.includes(due)) purchase({bill,due});
      },
      'link-bill': key => {
        const [id,due,txId] = JSON.parse(key);
        const s = getState(), t = s.transactions.find(x => x.id === txId);
        if (!t) return;
        displayForm('Link expense',`<p>Link ${e(t.category)} on ${displayDate(t.date)} to ${e(s.recurring.find(b => b.id === id).name)} due ${displayDate(due)}?</p>
          <p class="hint spaced">Your balance stays the same. Removing this expense in Activity will reopen the payment.</p>`,
        () => commit(next => recordBill(next,id,due,t,true), 'Expense linked to bill.'),{label:'Link expense'});
      },
      'spend-goal': id => {
        const goal = getState().goals.find(g => g.id === id);
        if (goal) purchase({goal});
      },
      'account-activity': id => {
        view.filters = { search:'', account:id, from:'', to:'' };
        view.activityLimit = 50;
        navigate('activity');
      },
      agenda,
    }, payment,
  };
}
