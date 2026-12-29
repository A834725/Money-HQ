import { history, today, shiftDay, shiftMonth, monthEnd, monthly, transactionDay, sum, impact,
  sources, billOccurrences, isFuel, net } from './finance.js';
import { $, escape as e, amount as money, signed, displayDate, displayMonth, button, card,
  page, row, empty, stat, glyph, insightTabs, progress } from './ui.js';
import { ordered, transactions } from './views.js';
import { goalFunds } from './cycle.js';

const currentMonth = () => today().slice(0, 7);
const ym = (month, i) => shiftMonth(month + '-01', i).slice(0, 7);
function picker(month, action, future = false) {
  const change = (n, name) => button(glyph(name), action, 'bare', ym(month, n), (n < 0 ? 'Previous' : 'Next') + ' month');
  return `<div class="month-pick">${month > '1900-01' ? change(-1, 'left') : '<span></span>'}
    <label>${displayMonth(month)}<input aria-label="Select month" id="${action}" type="month" min="1900-01"
    max="${future ? '9998-12' : currentMonth()}" value="${month}"></label>
    ${month < (future ? '9998-12' : currentMonth()) ? change(1, 'right') : '<span></span>'}</div>`;
}

export function calendarEvents(state, month) {
  const first = month + '-01', last = monthEnd(first);
  const items = new Map();
  function add(date, event) {
    if (!date?.startsWith(month)) return;
    if (!items.has(date)) items.set(date, []);
    items.get(date).push(event);
  }
  for (const t of ordered(state)) add(transactionDay(t), {
    type: ['pay', 'income'].includes(t.type) ? 'in' : t.type === 'expense' ? 'out' : 'move', t,
  });
  for (const b of state.recurring) {
    const paid = new Set(b.paid);
    for (const due of billOccurrences(b, first, last)) {
      add(due, { type: 'due', billId:b.id, date:due, label: b.name, detail: paid.has(due) ? 'Paid' : 'Bill due', amount: b.amount });
    }
  }
  for (const g of state.goals) {
    if (g.deadline) add(g.deadline, { type: 'due', label: g.name, detail: 'Goal deadline', amount: g.target });
  }
  for (const x of state.events || []) {
    add(x.start, { type: 'due', label: x.name, detail: x.start === x.end ? 'Event budget' : 'Event starts', amount: x.limit });
    if (x.start !== x.end) add(x.end, { type: 'due', label: x.name, detail: 'Event ends' });
  }
  const pay = state.preferences.nextPay;
  if (pay && !state.transactions.some(t => t.type === 'pay' && transactionDay(t) === pay)) {
    add(pay, { type: 'due', label: 'Expected payday', detail: 'Planned' });
  }
  return items;
}
export function calendar(state, view) {
  const date = view.day || today();
  const month = date.slice(0, 7);
  const events = calendarEvents(state, month);
  const first = month + '-01';
  const skip = (new Date(first).getUTCDay() + 6) % 7;
  const count = Number(monthEnd(first).slice(-2));
  const grid = Array.from({ length: count }, (_, i) => {
    const day = shiftDay(first, i), items = events.get(day) || [];
    const marks = [...new Set(items.map(item => item.type))].map(k => `<i class="dot ${k}"></i>`).join('');
    return `<button type="button" data-action="day" data-id="${day}" aria-pressed="${date === day}"
      aria-label="${displayDate(day)}, ${items.length} events" class="${day === today() ? 'now' : ''}">${i + 1}
      <span>${marks}</span></button>`;
  }).join('');
  const details = entries => {
    const tx = entries.filter(x => x.t).map(x => x.t);
    return entries.filter(x => !x.t).map(item =>
      item.billId && item.detail === 'Bill due'
        ? row(e(item.label),button('Log payment','pay-bill','text-button',JSON.stringify([item.billId,item.date])),money(state,item.amount) + ' · Bill due')
        : row(e(item.label), item.amount ? money(state, item.amount) : '', item.detail)).join('') +
      (tx.length ? transactions(state, tx) : '');
  };
  const deadlines = [...events].sort(([a],[b]) => a.localeCompare(b))
    .filter(([, values]) => values.some(x => !x.t)).map(([day, values]) =>
      button(`<b>${displayDate(day)}</b><span>${values.filter(x => !x.t).map(x => e(x.label)).join(' · ')}</span>`,
        'day', 'agenda', day)).join('');
  $('main').innerHTML = page('Calendar', 'Recorded activity and upcoming dates', button('Today', 'day', 'secondary', today()),
    insightTabs('calendar') + `<div class="dashboard"><section class="card">${picker(month, 'cal-month', true)}
    <div class="calendar">${['M','T','W','T','F','S','S'].map(x => `<small>${x}</small>`).join('')}${'<span></span>'.repeat(skip)}${grid}</div>
    <div class="key"><i class="dot in"></i>Income<i class="dot out"></i>Spent<i class="dot move"></i>Other<i class="dot due"></i>Planned</div></section>
    <div class="stack">${card(displayDate(date), details(events.get(date) || []) || empty('No entries on this date.'),
      date <= today() ? button('Add', 'day-entry', 'text-button', date) : '')}
    ${card('Dates this month', deadlines || empty('No scheduled payments or deadlines.'))}</div></div>`);
}

export function reportData(state, month) {
  const start = month + '-01', end = monthEnd(start);
  const previous = ym(month, -1);
  const [before, after] = history(state, [shiftDay(start, -1), end]);
  const through = month === currentMonth() ? today() : end;
  const totals = monthly(state, month, through);
  const last = monthly(state, previous, month === currentMonth() ? shiftMonth(through, -1) : monthEnd(previous));
  const entries = ordered(state).filter(t => t.date.startsWith(month));
  const top = entries.filter(t => t.type === 'expense').sort((a, b) => b.amount - a.amount).slice(0, 3);
  const portfolioDelta = sum(entries.map(t => impact(t).t212));
  const fuel = sum([...totals.categories].filter(([key]) => isFuel(key)).map(([, value]) => value));
  const goals = state.goals.map(g => {
    const {saved,held} = goalFunds(state,g,through);
    return { name:g.name, target:g.target, saved, held,
      added:sum(g.contributions.filter(c => c.date.startsWith(month)).map(c => c.amount)) };
  });
  return { totals, last, top, fuel, goals, portfolioDelta, change: after.amount - before.amount, closing: after.amount };
}
export function reports(state, view) {
  const month = view.reportMonth || currentMonth(), year = month.slice(0, 4);
  const { totals: t, last, top, fuel, goals, portfolioDelta, change, closing } = reportData(state, month);
  const show = value => money(state, value);
  const keep = t.income + t.reimbursements - t.spending;
  const rates = t.reimbursements ? 'Incl. repayments' : state.privacy || t.income <= 0 ? '—' : (100 * keep / t.income).toFixed(1) + '%';
  const rows = Array.from({ length: year === today().slice(0, 4) ? Number(today().slice(5, 7)) : 12 }, (_, i) => {
    const id = year + '-' + String(i + 1).padStart(2, '0');
    return { id, ...monthly(state, id) };
  });
  const peak = Math.max(...rows.flatMap(x => [x.spending,x.income]), 1);
  const annual = `<div class="stat-grid">${stat('Total income', show(sum(rows.map(x => x.income))))}
    ${stat('Total spent', show(sum(rows.map(x => x.spending))))}</div>
    <div class="trend-list spaced">${rows.map(x => `<button type="button" class="trend-month compare-month" data-action="report-month"
      data-id="${x.id}" aria-pressed="${x.id === month}">${displayMonth(x.id)}<b>${show(x.spending)} spent</b>
      ${state.privacy ? '' : progress(100 * x.spending / peak, 'Relative spending') + progress(100 * x.income / peak, 'Relative income') + `<small>${show(x.income)} in</small>`}</button>`).join('')}</div>`;
  const achieved = net(state.balances);
  const target = [100000,250000,500000,1000000,2500000,5000000,10000000].find(n => n > achieved);
  $('main').innerHTML = page('Reports', 'Income, spending and progress', state.privacy ? '' :
    button('Print / PDF', 'print', 'primary'), insightTabs('reports') +
    `<div id="report" class="dashboard"><div class="stack">
    <section class="card">${picker(month, 'report-month')}
    <div class="stat-grid">${stat('Income', show(t.income), signed(state, t.income - last.income))}
    ${stat('Spent', show(t.spending), signed(state, t.spending - last.spending))}
    ${stat('Net flow', show(keep), rates)}${stat('Net worth', show(closing), signed(state, change))}</div>
    <p class="hint spaced">Income and spending changes compare the previous month over the same period. Net flow includes reimbursements and deducts recorded spending. Net worth change includes corrections.</p></section>
    ${state.privacy ? '' : `<aside class="wrapped-invite">
      <span class="recap-mark">${glyph('chart',26)}</span>
      <h2>Money HQ Wrapped</h2><p>Your money story in five cards.</p>
      <div class="actions">${button(displayMonth(month),'wrapped','secondary',month)}${button(year,'wrapped','secondary',year)}</div></aside>`}
    ${card('Income sources', row('Wages', show(t.wages)) + [...t.sources].map(([key, value]) => row(sources[key], show(value))).join('') +
      row('Portfolio income', show(t.portfolioIncome)) + row('Reimbursements',show(t.reimbursements),'Excluded from income'))}
    ${card('Largest purchases', transactions(state, top, false) + row('Total fuel spending', show(fuel)))}
    ${card('Savings & investments', row('Net saved in BOI and vault', show(t.savings)) + row('Net invested', show(t.invested)) +
      row('Other portfolio change', signed(state, portfolioDelta - t.invested), 'Including corrections, income and fees') +
      goals.map(g => row(e(g.name), show(g.added), show(g.saved) + ' saved of ' + show(g.target) + ' · ' + show(g.held) + ' still reserved')).join(''))}
    </div><div class="stack">${card(year + ' in and out', annual)}
    ${!state.privacy && target ? card('Next milestone', row('Net worth today', show(achieved), show(target - achieved) + ' to ' + show(target)) +
      progress(100 * achieved / target, 'Net worth milestone')) : ''}</div></div>`);
}
