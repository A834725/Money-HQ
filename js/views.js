import { ACCOUNTS, keys, net, historySeries, today, shiftDay, shiftMonth, monthEnd,
  monthly, transactionDay, goalProgress, reserved, billOutlook, nextUnpaidBill, sum, investmentFlows,
  project, allowance, scenarioRates } from './finance.js';
import { $, escape as e, amount as money, signed, displayDate, displayMonth, labelAccount, button, card,
  page, row, empty, progress, field, select, accountOptions, grid, euroField, stat, chart } from './ui.js';

const icon = value => `<span class="account-icon" aria-hidden="true">${value}</span>`;
const month = () => today().slice(0, 7);
const add = () => button('+ Add transaction', 'transaction', 'primary');
const plots = (state, controls = '') => state.privacy ? '<p class="hint spaced">Chart hidden in privacy mode.</p>' :
  `<div class="plot"><canvas class="chart" id="chart" aria-hidden="true"></canvas>
    <input class="chart-slider" id="chart-slider" type="range" min="0" aria-label="Select chart point">
    <div class="plot-footer"><div class="chart-point" id="chart-point" aria-live="polite"></div>${controls}</div></div>`;
const graph = (points, state, report) => state.privacy ? undefined :
  chart($('chart'), $('chart-slider'), points, points.length - 1, point => {
    $('chart-point').innerHTML = report(point);
    $('chart-slider').setAttribute('aria-valuetext', [...$('chart-point').children].map(el => el.textContent).join(', '));
  });

export function transactions(state, entries, editing = true) {
  const marks = { pay: '↓', income: '↓', expense: '↑', transfer: '⇄', adjustment: '±' };
  return entries.map(t => {
    const title = t.portfolioResult ? (t.type === 'income' ? 'Portfolio income' : 'Portfolio expense') : ({ pay: 'Pay cheque', expense: e(t.category), income: 'Income', transfer: 'Transfer', adjustment: 'Balance adjustment' })[t.type];
    const account = t.type === 'pay' ? 'Payday allocation' : e(labelAccount(t.account)) +
      (t.to ? ' → ' + e(labelAccount(t.to)) : '');
    const recorded = t.type === 'pay' ? sum(Object.values(t.parts)) : t.amount;
    const amount = t.type === 'transfer' ? money(state, recorded) : signed(state, t.type === 'expense' ? -recorded : recorded);
    const edit = editing ? button('Edit', 'transaction', 'text-button', t.id,
      'Edit ' + (t.type === 'expense' ? t.category : title.toLowerCase()) + ' on ' + displayDate(t.date)) : '';
    return `<div class="row list-row transaction" data-type="${t.type}">${icon(marks[t.type])}
      <div class="grow"><b>${title}</b><small>${displayDate(t.date)} · ${account}${t.note ? ' · ' + e(t.note) : ''}</small></div>
      <div class="transaction-value"><b class="amount">${amount}</b>${edit}</div></div>`;
  }).join('') || empty('No transactions to show.');
}
const transactionOrder = new WeakMap();
export function ordered(state) {
  if (!transactionOrder.has(state)) {
    transactionOrder.set(state, [...state.transactions].sort((a, b) => transactionDay(b).localeCompare(transactionDay(a))));
  }
  return transactionOrder.get(state);
}

const periods = { '1M': -1, '3M': -3, '1Y': -12, 'All': null };
export function overview(state, view) {
  const end = today();
  const previousThrough = shiftMonth(end, -1);
  const recent = ordered(state);
  const oldestRecordedDay = recent.at(-1)?.date.slice(0, 10);
  const first = oldestRecordedDay && oldestRecordedDay > '1900-01-01' ? shiftDay(oldestRecordedDay, -1) :
    oldestRecordedDay || state.historyStart;
  const start = view.range === 'All' ? [first, state.historyStart].sort()[0] : shiftMonth(end, periods[view.range]);
  const points = state.privacy ? [] : historySeries(state, start, end);
  const change = state.privacy ? 0 : points.at(-1).amount - points[0].amount;
  const t = monthly(state, month(), end), last = monthly(state, previousThrough.slice(0, 7), previousThrough);
  const stats = [['Income', 'income'], ['Spending', 'spending'], ['Cash savings', 'savings'], ['Invested', 'invested']];
  const accounts = keys.map(k => `<div class="account list-row" data-account="${k}">${icon(ACCOUNTS[k][2])}
    <div class="grow"><b>${ACCOUNTS[k][0]}</b><small>${ACCOUNTS[k][1]}</small></div>
    <b class="amount">${money(state, state.balances[k])}</b></div>`).join('');
  const ranges = `<div class="chart-controls" role="group" aria-label="Chart range">${Object.keys(periods).map(p =>
    `<button type="button" data-action="range" data-id="${p}" aria-pressed="${p === view.range}">${p}</button>`).join('')}</div>`;
  const hero = `<section class="hero wealth-hero" aria-labelledby="net-worth-title"><h2 id="net-worth-title" class="eyebrow">Total net worth</h2>
    <div class="hero-value">${money(state, net(state.balances))}</div>
    ${state.privacy ? '' : `<p class="hero-change"><b>${signed(state, change)}</b><span> over this range</span></p>`}
    ${plots(state, ranges)}
    ${state.privacy ? '' : '<p class="hint chart-note">Estimated from recorded activity and balance adjustments.</p>'}</section>`;
  const summary = card('This month', `<p class="hint month-context">Compared with the same point last month</p>
    <div class="stat-grid month-stats">${stats.map(([label, key]) => stat(label, money(state, t[key]), signed(state, t[key] - last[key]))).join('')}</div>`);
  const goals = state.goals.slice(0, 3).map(goal => {
    const saved = goalProgress(goal, end).saved;
    return `<div class="goal-summary">${row(e(goal.name), money(state, saved), `of ${money(state, goal.target)}`)}
      ${state.privacy ? '' : progress(100 * saved / goal.target, 'Goal progress')}</div>`;
  }).join('');
  $('main').innerHTML = page('Overview', displayMonth(month()), add(),
    `<div class="dashboard overview-grid">${hero}
    <div class="overview-accounts">${card('Your accounts', accounts + row('Outstanding debt', money(state, state.balances.debt)), button('Edit balances', 'balances', 'text-button'))}</div>
    <div class="overview-month">${summary}</div>
    <div class="overview-goals">${card('Savings goals', goals || empty('No goals yet.'), button('View goals', 'goals', 'text-button'))}</div>
    <div class="overview-recent">${card('Recent activity', transactions(state, recent.slice(0, 4), false), button('View all', 'activity', 'text-button'))}</div></div>`);
  return graph(points, state, p => `<span>${displayDate(p.date)}</span><b>${money(state, p.amount)}</b>`);
}

export function activity(state, view) {
  $('main').innerHTML = page('Activity', 'Search and manage your recorded transactions.', add(),
    `<div class="stack"><section class="card"><div class="filters" id="filters">
    ${field('Search', 'search', view.filters.search, 'type="search" placeholder="Category, note or type"')}
    ${select('Account', 'account', [['', 'All accounts'], ...accountOptions, ['debt', 'Outstanding debt']], view.filters.account)}
    ${field('From', 'from', view.filters.from, 'type="date"')}${field('To', 'to', view.filters.to, 'type="date"')}</div></section>
    ${card('Transactions', '<div id="transaction-list"></div>', button('Export CSV', 'csv', 'text-button'))}</div>`);
  filterActivity(state, view);
}
export function filterActivity(state, view) {
  const { search, account, from, to } = view.filters;
  const query = search.trim().toLocaleLowerCase('en-IE');
  const results = ordered(state).filter(t => {
    const date = transactionDay(t);
    return (!from || date >= from) && (!to || date <= to) &&
      (!account || t.account === account || t.to === account || (t.parts && t.parts[account])) &&
      (!query || [t.type, t.type === 'pay' ? 'pay cheque' : '', t.portfolioResult ? 'portfolio' : '', t.category, t.note, t.account && labelAccount(t.account),
        t.to && labelAccount(t.to)].join(' ').toLocaleLowerCase('en-IE').includes(query));
  });
  const list = $('transaction-list');
  if (from && to && from > to) {
    list.innerHTML = empty('Choose an end date on or after the start date.');
    return;
  }
  const visible = results.slice(0, view.activityLimit);
  list.innerHTML = transactions(state, visible) + (visible.length < results.length ?
    `<div class="row spaced"><span class="hint">${visible.length} of ${results.length} transactions</span>
      ${button('Show more', 'more-transactions')}</div>` : '');

}

export function goals(state) {
  const date = today();
  const earmarked = Object.fromEntries(['boi', 'vault'].map(k => [k, reserved(state, k, date)]));
  $('main').innerHTML = page('Savings goals', 'Reserve money already held in your savings accounts.', button('+ New goal', 'goal', 'primary'),
    `<div class="stack">${card('Available to reserve', ['boi', 'vault'].map(k => {
      const remaining = state.balances[k] - earmarked[k];
      return row(labelAccount(k), money(state, Math.max(0, remaining)),
        remaining < 0 && earmarked[k] && !state.privacy ? 'Reservations exceed this balance by ' + money(state, -remaining) : money(state, earmarked[k]) + ' reserved');
    }).join(''))}
    ${state.goals.map(g => {
      const p = goalProgress(g, date);
      const shortfall = earmarked[g.account] > state.balances[g.account];
      const status = state.privacy ? '' : !p.remaining ? (shortfall ? 'Reserved · account shortfall' : 'Target reserved') :
        g.deadline && g.deadline < date ? 'Overdue' : g.deadline === date ? 'Due today' :
        p.monthly === null ? 'No deadline' : money(state, p.monthly) + ' per month';
      return card(e(g.name), `<p class="hint">${g.kind === 'emergency' ? 'Emergency fund · ' : ''}${labelAccount(g.account)}${g.deadline ? ' · Due ' + displayDate(g.deadline) : ''}</p>
        <div class="row spaced"><b>${money(state, p.saved)} of ${money(state, g.target)}</b><span class="hint">${status}</span></div>
        ${state.privacy ? '' : progress(p.saved / g.target * 100, 'Goal progress')}
        ${state.privacy ? '' : `<p class="hint spaced">${p.estimated && p.remaining ? 'Estimated finish at recorded pace ' + displayDate(p.estimated) :
        p.remaining ? 'Completion estimate requires a reliable contribution history.' : shortfall ? 'Available cash may not cover all goals linked to this account.' : ''}</p>`}
        <div class="actions spaced">${button('Add contribution', 'contribution', 'primary', g.id)}${button('Contributions', 'contributions', 'secondary', g.id)}</div>`, button('Edit', 'goal', 'text-button', g.id));
    }).join('') || card('Your goals', empty('Create a goal for an emergency fund, a purchase or any other savings target.'))}</div>`);
}

export function spending(state, view) {
  const selected = view.spendMonth || month();
  const first = selected + '-01';
  const date = today();
  const isCurrent = selected === date.slice(0, 7);
  const previous = shiftMonth(first, -1).slice(0, 7);
  const previousThrough = isCurrent ? shiftMonth(date, -1) : monthEnd(previous);
  const current = monthly(state, selected, isCurrent ? date : monthEnd(first));
  const last = monthly(state, previous, previousThrough);
  const actual = [...current.categories].sort((a, b) => b[1] - a[1]);
  const { overdue, upcoming: upcomingExpenses } = billOutlook(state.recurring, date);
  const overdueByBill = new Map();
  for (const bill of overdue) overdueByBill.set(bill.id, (overdueByBill.get(bill.id) || 0) + 1);
  const trendMonths = Array.from({ length: 6 }, (_, i) => shiftMonth(first, i - 5).slice(0, 7))
    .filter(m => m >= '1900-01');
  const trend = trendMonths.map(m => monthly(state, m).spending);
  const peak = Math.max(...trend, 1);
  const next = shiftMonth(first, 1).slice(0, 7);
  const { daily, upcoming } = allowance(state.budgets, current.spending, date);
  const allowances = state.budgets.length && isCurrent
    ? `<div class="stat-grid">${stat('Daily allowance', money(state, daily))}
      ${stat('Next 7 days within month', money(state, upcoming))}</div>
      <p class="hint spaced">Remaining pooled monthly budget after all recorded spending, spread over the days left. Individual category limits still apply.</p>`
    : empty(state.budgets.length ? 'Allowances are shown for the current month.' : 'Set category budgets to see allowances.');
  $('main').innerHTML = page('Spending', 'Track where your money goes and what’s due next.', '',
    `<div class="dashboard"><div class="stack">${card('Monthly spending', `${field('Month', 'spendMonth', selected, `type="month" id="spend-month" min="1900-01" max="${month()}"`)}
    <div class="actions spaced month-actions">
      ${previous >= '1900-01' ? button('Previous month', 'spend-month', 'secondary', previous) : ''}
      ${!isCurrent ? button('Next month', 'spend-month', 'secondary', next) : ''}
      ${!isCurrent ? button('This month', 'spend-month', 'text-button', month()) : ''}</div>
    <div class="stat-grid spaced">${stat('Spent', money(state, current.spending))}${stat(isCurrent ? 'Change vs same point last month' : 'Change vs previous month', signed(state, current.spending - last.spending))}</div>
    ${actual.map(([category, value]) => `<div class="details">${row(e(category), button('Details', 'category-detail', 'text-button', category), money(state, value) + (state.privacy ? '' : ' · ' + Math.round(current.spending ? 100 * value / current.spending : 0) + '%'))}
    ${state.privacy ? '' : progress(current.spending ? 100 * value / current.spending : 0, 'Share of spending')}</div>`).join('') || empty('No spending recorded this month.')}`)}
    ${card('Six-month trend', `<div class="trend-list">${trendMonths.map((m, i) => `<button type="button" class="trend-month" data-action="spend-month" data-id="${m}" aria-pressed="${m === selected}">
      <span>${displayMonth(m)}</span><b class="amount">${money(state, trend[i])}</b>
      ${state.privacy ? '' : progress(100 * trend[i] / peak, 'Relative monthly spending')}</button>`).join('')}</div>`)}</div>
    <div class="stack">${card('Spending allowance', allowances)}
    ${card('Category budgets', state.budgets.map(b => {
      const spent = current.categories.get(b.category) || 0;
      return `<div class="details">${row(e(b.category), button('Edit', 'budget', 'text-button', b.category),
        money(state, spent) + ' of ' + money(state, b.amount) + (!state.privacy && spent > b.amount ? ' · Over budget' : ''))}
        ${state.privacy ? '' : progress(100 * spent / b.amount, 'Budget used')}</div>`;
    }).join('') || empty('No category budgets yet.'), button('Add', 'budget', 'text-button'))}
    ${card('Recurring expenses', state.recurring.map(b => {
      const due = nextUnpaidBill(b, date);
      const late = overdueByBill.get(b.id);
      return row(e(b.name), button('Payments', 'bill-payments', 'text-button', b.id) + button('Edit', 'bill', 'text-button', b.id),
        `${money(state, b.amount)} · ${b.frequency} · ${due ? 'Next unpaid ' + displayDate(due) : 'No later due date'}` +
        (late ? ` · ${late} overdue` : ''));
    }).join('') + `<div class="bill-totals spaced">${row('Due in the next 30 days', money(state, sum(upcomingExpenses.map(b => b.amount))))}
      ${overdue.length ? row('Overdue in the past 30 days', money(state, sum(overdue.map(b => b.amount)))) : ''}</div>`, button('Add', 'bill', 'text-button'))}</div></div>`);
}

export function payday(state, view) {
  const values = view.payday;
  if (state.privacy) {
    $('main').innerHTML = page('Payday', 'Plan an allocation for any amount of income.', '',
      card('Allocation', empty('Turn off privacy mode to view or edit payday amounts.')));
    return;
  }
  $('main').innerHTML = page('Payday', 'Plan an allocation for any amount of income.', '',
    `<div class="dashboard"><div class="stack">${card('Allocation', `<form id="payday-form" class="stack"><div class="grid">
      ${field('Pay received (€)', 'amount', values.amount, 'inputmode="decimal" maxlength="15" required placeholder="0.00"')}
      ${field('Date received', 'date', values.date, `type="date" min="1900-01-01" max="${today()}" required`)}
      ${keys.map(k => field(labelAccount(k) + ' (%)', k, values.weights[k], 'type="number" min="0" max="100" step="0.01" required')).join('')}</div>
      <div id="payday-preview"></div><div class="actions">
      <button class="primary" type="submit" id="record-payday">Record pay cheque</button>
      ${button('Suggest allocation', 'suggest')}${button('Save percentages', 'save-weights')}</div>
      <p class="hint">Recording updates your Money HQ balances only. Choose Save percentages to change your defaults. Make any transfers separately in your banking apps.</p>
      <p id="payday-error" class="form-error" role="alert"></p></form>`)}</div>
    <div class="stack">${card('Allocation presets', state.presets.map(preset => row(e(preset.name),
      button('Use', 'apply-preset', 'text-button', preset.id) + button('Edit', 'preset', 'text-button', preset.id),
      keys.map(k => preset.weights[k] + '%').join(' / '))).join('') || empty('Save a set of percentages to reuse it on another payday.'), button('Save preset', 'preset', 'text-button'))}
    ${card('How suggestions work', '<p class="hint">Money HQ checks bills due in the next 30 days, unpaid bills from the past 30 days, and this month’s funding needs for dated goals. It applies available cash after existing goal reservations. The remaining pay goes to the vault first, then Bank of Ireland goals, then your default Trading 212 share and everyday spending. Edit any percentage before recording.</p><p id="suggestion-detail" class="hint spaced" aria-live="polite"></p>')}</div></div>`);
}

export function planning(state, view) {
  const inv = view.planning === 'investments';
  const values = state.plans[view.planning];
  const draft = view.projectionDrafts[view.planning] || {};
  const eurosInput = (label, name) => draft[name] === undefined ? euroField(label, name, values[name]) :
    field(label, name, draft[name], 'inputmode="decimal" maxlength="15" required');
  const portfolio = state.balances.t212;
  const flows = investmentFlows(state);
  const gain = state.investmentBasis === null ? null : portfolio - state.investmentBasis - flows.contributed + flows.withdrawn;
  const planHeader = inv ? 'Compound growth' : 'Estimated net worth';
  const investments = card('Portfolio today', `<div class="stat-grid">
    ${stat('Portfolio value', money(state, portfolio))}${stat('Recorded contributions', money(state, flows.contributed))}
    ${stat('Recorded withdrawals', money(state, flows.withdrawn))}${stat('Gain / loss', gain === null ? '—' : signed(state, gain))}</div>
    <p class="hint spaced">${gain === null ? 'Set the opening net contributions to calculate gain or loss.' : 'Gain or loss uses the opening basis and recorded cash flows.'}</p>`,
    button('Set opening basis', 'basis', 'text-button'));
  $('main').innerHTML = page('Plan', 'Explore your investments and future net worth.', '',
    `<div class="plan-actions" role="group" aria-label="Planning tools">${[['investments', 'Investments'], ['forecast', 'Forecast']].map(([key, label]) =>
      `<button type="button" data-action="plan-mode" data-id="${key}" aria-pressed="${view.planning === key}">${label}</button>`).join('')}</div>
    <div class="dashboard"><div class="stack"><section class="hero"><div class="eyebrow">${planHeader} · Hypothetical</div>
    <div class="hero-value" id="projection-value"></div><p id="projection-summary" class="hint"></p>
    <p id="projection-cash" class="hint spaced" hidden></p>${plots(state)}</section>
    ${inv ? investments : card('Starting position', row('Cash less debt', money(state, net(state.balances) - portfolio)) +
      row('Portfolio value', money(state, portfolio)))}</div>
    <div class="stack">${card('Assumptions', state.privacy ? empty('Turn off privacy mode to view or edit projection amounts.') : `<form id="projection-form" class="stack" data-mode="${view.planning}">
    ${select('Time horizon', 'years', [['1', '1 year'], ['5', '5 years'], ['10', '10 years']], draft.years ?? String(values.years))}
    ${inv ? '' : select('Scenario', 'scenario', [...Object.entries(scenarioRates).map(([key, rate]) =>
      [key, `${key[0].toUpperCase() + key.slice(1)} (${rate}%)`]), ['custom', 'Custom']], draft.scenario ?? values.scenario)}
    ${grid((inv ? '' : eurosInput('Monthly income (€)', 'income') + eurosInput('Monthly spending (€)', 'spending')
      + eurosInput('Additional cash saved (€)', 'extra')) +
      eurosInput('Monthly investment (€)', 'contribution') +
      field('Annual return (%)', 'rate', draft.rate ?? values.rate, 'type="number" min="-99" max="100" step="0.1" required'))}
    <button class="primary" type="submit">Update projection</button><p class="form-error" id="projection-error" role="alert"></p></form>
    <p class="hint spaced">${inv ? 'Hypothetical growth compounds monthly. Contributions enter at month-end.'
      : 'Monthly cash change equals income minus spending, plus additional cash saved, minus investment contributions. Use additional savings only for money outside the income and spending entered above.'}
      Figures exclude inflation, taxes, fees and interest on cash or debt. A negative opening portfolio balance is held as a fixed liability.</p>`)}</div></div>`);
  const points = project({ cash: inv ? 0 : net(state.balances) - portfolio, portfolio, ...values,
    savings: inv ? values.contribution : values.income - values.spending + values.extra });
  $('projection-value').textContent = money(state, points.at(-1).amount);
  $('projection-summary').textContent = `${values.years}-year projection at ${values.rate}% annual return`;
  if (!inv && !state.privacy && values.income - values.spending + values.extra < values.contribution) {
    $('projection-cash').hidden = false;
    $('projection-cash').textContent = 'This plan reduces cash less debt by ' +
      money(state, values.spending + values.contribution - values.income - values.extra) + ' per month.';
  }
  return graph(points, state, p => `<span>${p.month === 0 ? 'Starting value' : 'Month ' + p.month}</span><b>${money(state, p.amount)}</b>`);
}
