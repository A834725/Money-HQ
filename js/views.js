import { ACCOUNTS, keys, net, history, today, shiftDay, shiftMonth, daysBetween, monthEnd,
  monthly, goalProgress, reserved, upcomingBills, sum, investmentFlows, project } from './finance.js';
import { $, escape as e, amount as money, signed, displayDate, displayMonth, labelAccount, button, card,
  page, row, empty, progress, field, select, accountOptions, grid, euroField, stat, chart } from './ui.js';

const icon = value => `<span class="account-icon" aria-hidden="true">${value}</span>`;
const month = () => today().slice(0, 7);
const add = () => button('+ Add transaction', 'transaction', 'primary');
const plots = `<canvas class="chart" id="chart" aria-hidden="true"></canvas>
  <input class="chart-slider" id="chart-slider" type="range" min="0" aria-label="Select chart point">
  <div class="hero-foot" id="chart-point" aria-live="polite"></div>`;
const graph = (points, state, report) =>
  chart($('chart'), $('chart-slider'), points, points.length - 1, point => {
    $('chart-point').innerHTML = report(point);
    $('chart-slider').setAttribute('aria-valuetext', $('chart-point').textContent.trim().replace(/\s+/g, ' '));
  }, state.privacy);

export function transactions(state, entries, editing = true) {
  return entries.map(t => {
    const title = ({ pay: 'Pay cheque', expense: e(t.category), income: 'Income', transfer: 'Transfer', adjustment: 'Balance adjustment' })[t.type];
    const account = t.type === 'pay' ? 'Payday allocation' : e(labelAccount(t.account)) +
      (t.to ? ' → ' + e(labelAccount(t.to)) : '');
    const amount = t.type === 'transfer' ? money(state, t.amount) : signed(state, t.type === 'expense' ? -t.amount : t.amount);
    const edit = editing && t.type !== 'adjustment' ? button('Edit', 'transaction', 'text-button', t.id) : '';
    return row(title, `<b>${amount}</b> ${edit}`, `${displayDate(t.date)} · ${account}${t.note ? ' · ' + e(t.note) : ''}`);
  }).join('') || empty('No transactions to show.');
}
export const ordered = state => [...state.transactions].sort((a, b) => b.date.localeCompare(a.date));

const periods = { '1M': -1, '3M': -3, '1Y': -12, 'All': null };
export function overview(state, view) {
  const end = today();
  const previous = shiftMonth(end, -1).slice(0, 7);
  const recent = ordered(state);
  const oldestRecordedDay = recent.at(-1)?.date.slice(0, 10);
  const first = oldestRecordedDay && oldestRecordedDay > '1900-01-01' ? shiftDay(oldestRecordedDay, -1) :
    oldestRecordedDay || state.historyStart;
  const start = view.range === 'All' ? [first, state.historyStart].sort()[0] : shiftMonth(end, periods[view.range]);
  const span = daysBetween(start, end);
  const step = Math.max(1, Math.ceil(span / 55));
  const dates = [];
  for (let day = 0; day < span; day += step) dates.push(shiftDay(start, day));
  dates.push(end);
  const points = history(state, dates);
  const change = points.at(-1).amount - points[0].amount;
  const t = monthly(state, month()), last = monthly(state, previous);
  const stats = [['Income', 'income'], ['Spending', 'spending'], ['Cash savings', 'savings'], ['Invested', 'invested']];
  const accounts = keys.map(k => `<div class="account list-row" data-account="${k}">${icon(ACCOUNTS[k][2])}
    <div class="grow"><b>${ACCOUNTS[k][0]}</b><small>${ACCOUNTS[k][1]}</small></div>
    <b class="amount">${money(state, state.balances[k])}</b></div>`).join('');
  const hero = `<section class="hero"><div class="hero-top"><div><div class="eyebrow">Total net worth</div>
    <div class="hero-value">${money(state, net(state.balances))}</div><p class="hint">${signed(state, change)} over this range</p></div></div>
    ${plots}<div class="chart-controls" aria-label="Chart range">${Object.keys(periods).map(p =>
      `<button type="button" data-action="range" data-id="${p}" aria-pressed="${p === view.range}">${p}</button>`).join('')}</div>
    <p class="hint spaced">Estimated history from recorded activity and balance adjustments.</p></section>`;
  $('main').innerHTML = page('Overview', displayMonth(month()), add(),
    `<div class="dashboard overview-grid">${hero}
    <div class="stack overview-side">${card('Your accounts', accounts + row('Outstanding debt', money(state, state.balances.debt)), button('Edit balances', 'balances', 'text-button'))}
    ${card('This month', `<div class="stat-grid">${stats.map(([label, key]) => stat(label, money(state, t[key]),
      'vs last month ' + signed(state, t[key] - last[key]))).join('')}</div>`)}
    ${card('Savings goals', state.goals.slice(0, 3).map(g => row(e(g.name), money(state, goalProgress(g).saved))).join('')
      || empty('Set aside money for something you’re working towards.'), button('View goals', 'goals', 'text-button'))}</div>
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
    const date = t.date.slice(0, 10);
    return (!from || date >= from) && (!to || date <= to) &&
      (!account || t.account === account || t.to === account || (t.parts && t.parts[account])) &&
      (!query || [t.type, t.type === 'pay' ? 'pay cheque' : '', t.category, t.note, t.account && labelAccount(t.account),
        t.to && labelAccount(t.to)].join(' ').toLocaleLowerCase('en-IE').includes(query));
  });
  $('transaction-list').innerHTML = from && to && from > to ? empty('Choose an end date on or after the start date.') : transactions(state, results);
}

export function goals(state) {
  $('main').innerHTML = page('Savings goals', 'Reserve money already held in your savings accounts.', button('+ New goal', 'goal', 'primary'),
    `<div class="stack">${card('Available to reserve', ['boi', 'vault'].map(k => {
      const remaining = state.balances[k] - reserved(state, k);
      return row(labelAccount(k), money(state, Math.max(0, remaining)),
        remaining < 0 ? 'Reservations exceed this balance by ' + money(state, -remaining) : money(state, reserved(state, k)) + ' reserved');
    }).join(''))}
    ${state.goals.map(g => {
      const p = goalProgress(g);
      const status = !p.remaining ? 'Funded' : g.deadline && g.deadline <= today() ? 'Due now' :
        p.monthly === null ? 'No deadline' : money(state, p.monthly) + ' per month';
      return card(e(g.name), `<p class="hint">${g.kind === 'emergency' ? 'Emergency fund · ' : ''}${labelAccount(g.account)}${g.deadline ? ' · Due ' + displayDate(g.deadline) : ''}</p>
        <div class="row spaced"><b>${money(state, p.saved)} of ${money(state, g.target)}</b><span class="hint">${status}</span></div>
        ${state.privacy ? '' : progress(p.saved / g.target * 100, 'Goal progress')}
        <p class="hint spaced">${p.estimated && p.remaining ? 'Estimated finish ' + displayDate(p.estimated) : p.remaining ? 'Add contributions to estimate completion.' : 'Target reached.'}</p>
        <div class="actions spaced">${button('Add contribution', 'contribution', 'primary', g.id)}${button('Contributions', 'contributions', 'secondary', g.id)}</div>`, button('Edit', 'goal', 'text-button', g.id));
    }).join('') || card('Your goals', empty('Create a goal for an emergency fund, a purchase or any other savings target.'))}</div>`);
}

export function spending(state, view) {
  const selected = view.spendMonth || month();
  const first = selected + '-01';
  const current = monthly(state, selected), last = monthly(state, shiftMonth(first, -1).slice(0, 7));
  const actual = [...current.categories].sort((a, b) => b[1] - a[1]);
  const todayDate = today();
  const until = monthEnd(first);
  const days = Math.max(1, daysBetween(selected === month() ? todayDate : first, until) + 1);
  const budgetsTotal = sum(state.budgets.map(b => b.amount));
  const remaining = Math.max(0, budgetsTotal - current.spending);
  const bills = upcomingBills(state.recurring, todayDate, shiftDay(todayDate, 29));
  const trendMonths = Array.from({ length: 6 }, (_, i) => shiftMonth(first, i - 5).slice(0, 7));
  const trend = trendMonths.map(m => monthly(state, m).spending);
  const peak = Math.max(...trend, 1);
  const allowances = budgetsTotal && selected === month()
    ? `<div class="stat-grid">${stat('Daily allowance', money(state, Math.floor(remaining / days)))}
      ${stat('Next 7 days', money(state, Math.floor(remaining * Math.min(days, 7) / days)))}</div>
      <p class="hint spaced">Remaining monthly category budget after all recorded spending, spread over the days left.</p>`
    : empty(budgetsTotal ? 'Allowances are shown for the current month.' : 'Set category budgets to see allowances.');
  $('main').innerHTML = page('Spending', 'Track where your money goes and what’s due next.', '',
    `<div class="dashboard"><div class="stack">${card('Monthly spending', `${field('Month', 'spendMonth', selected, `type="month" id="spend-month" min="1900-01" max="${month()}"`)}
    <div class="stat-grid spaced">${stat('Spent', money(state, current.spending))}${stat('Change vs previous month', signed(state, current.spending - last.spending))}</div>
    ${actual.map(([category, value]) => `<div class="details">${row(e(category), button('Details', 'category-detail', 'text-button', category), money(state, value) + (state.privacy ? '' : ' · ' + Math.round(100 * value / current.spending) + '%'))}
    ${state.privacy ? '' : progress(100 * value / current.spending, 'Share of spending')}</div>`).join('') || empty('No spending recorded this month.')}`)}
    ${card('Six-month trend', trendMonths.map((m, i) => `<div class="details">${row(displayMonth(m),
      button('View', 'spend-month', 'text-button', m), money(state, trend[i]))}
      ${state.privacy ? '' : progress(100 * trend[i] / peak, 'Relative monthly spending')}</div>`).join(''))}</div>
    <div class="stack">${card('Spending allowance', allowances)}
    ${card('Category budgets', state.budgets.map(b => {
      const spent = current.categories.get(b.category) || 0;
      return `<div class="details">${row(e(b.category), button('Edit', 'budget', 'text-button', b.category),
        money(state, spent) + ' of ' + money(state, b.amount) + (spent > b.amount ? ' · Over budget' : ''))}
        ${state.privacy ? '' : progress(100 * spent / b.amount, 'Budget used')}</div>`;
    }).join('') || empty('No category budgets yet.'), button('Add', 'budget', 'text-button'))}
    ${card('Recurring expenses', state.recurring.map(b => {
      const due = upcomingBills([b], todayDate, shiftMonth(todayDate, 13))[0];
      return row(e(b.name), button('Edit', 'bill', 'text-button', b.id),
        `${money(state, b.amount)} · ${b.frequency} · ${due ? displayDate(due.date) : 'Future start'}`);
    }).join('') + `<p class="hint spaced">Due in the next 30 days · ${money(state, sum(bills.map(b => b.amount)))}</p>`, button('Add', 'bill', 'text-button'))}</div></div>`);
}

export function payday(state, view) {
  const values = view.payday;
  $('main').innerHTML = page('Payday', 'Plan an allocation for any amount of income.', '',
    `<div class="dashboard"><div class="stack">${card('Allocation', `<form id="payday-form" class="stack"><div class="grid">
      ${field('Pay received (€)', 'amount', values.amount, 'inputmode="decimal" maxlength="15" required placeholder="0.00"')}
      ${field('Date received', 'date', values.date, `type="date" min="1900-01-01" max="${today()}" required`)}
      ${keys.map(k => field(labelAccount(k) + ' (%)', k, values.weights[k], 'type="number" min="0" max="100" step="0.01" required')).join('')}</div>
      <div id="payday-preview"></div><div class="actions">
      <button class="primary" type="submit" id="record-payday">Record pay cheque</button>
      ${button('Suggest allocation', 'suggest')}${button('Save percentages', 'save-weights')}</div>
      <p class="hint">Recording updates your Money HQ balances only. Make any transfers separately in your banking apps.</p>
      <p id="payday-error" class="form-error" role="alert"></p></form>`)}</div>
    <div class="stack">${card('Allocation presets', state.presets.map(preset => row(e(preset.name),
      button('Use', 'apply-preset', 'text-button', preset.id) + button('Edit', 'preset', 'text-button', preset.id),
      keys.map(k => preset.weights[k] + '%').join(' / '))).join('') || empty('Save a set of percentages to reuse it on another payday.'), button('Save preset', 'preset', 'text-button'))}
    ${card('How suggestions work', '<p class="hint">Money HQ looks at bills due in the next 30 days, cash already available in your vault and monthly amounts needed for goals with deadlines. It funds those needs first, then uses your Trading 212 percentage and leaves any remainder for everyday spending. You can edit every percentage before recording.</p><p id="suggestion-detail" class="hint spaced"></p>')}</div></div>`);
}

export const scenarioRates = { conservative: 2, moderate: 5, optimistic: 8, custom: 5 };
export function planning(state, view) {
  const inv = view.planning === 'investments';
  const values = inv ? view.investment : view.forecast;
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
    `<div class="actions plan-actions">
    ${button('Investments', 'investments', inv ? 'primary' : 'secondary')}
    ${button('Forecast', 'forecast', inv ? 'secondary' : 'primary')}</div>
    <div class="dashboard"><div class="stack"><section class="hero"><div class="eyebrow">${planHeader} · Hypothetical</div>
    <div class="hero-value" id="projection-value"></div><p id="projection-summary" class="hint"></p>${plots}</section>
    ${inv ? investments : card('Starting position', row('Cash less debt', money(state, net(state.balances) - portfolio)) +
      row('Portfolio value', money(state, portfolio)))}</div>
    <div class="stack">${card('Assumptions', `<form id="projection-form" class="stack">
    ${select('Time horizon', 'years', [['1', '1 year'], ['5', '5 years'], ['10', '10 years']], String(values.years))}
    ${inv ? '' : select('Scenario', 'scenario', Object.keys(scenarioRates).map(s => [s, s[0].toUpperCase() + s.slice(1)]), values.scenario)}
    ${grid((inv ? '' : euroField('Monthly income (€)', 'income', values.income) + euroField('Monthly spending (€)', 'spending', values.spending)
      + euroField('Additional cash saved (€)', 'extra', values.extra)) +
      euroField('Monthly investment (€)', 'contribution', values.contribution) +
      field('Annual return (%)', 'rate', values.rate, 'type="number" min="-99" max="100" step="0.1" required'))}
    <button class="primary" type="submit">Update projection</button><p class="form-error" id="projection-error" role="alert"></p></form>
    <p class="hint spaced">${inv ? 'Hypothetical growth compounds monthly. Contributions enter at month-end.'
      : 'Monthly cash change equals income minus spending, plus additional cash saved, minus investment contributions. Use additional savings only for money outside the income and spending entered above.'}
      Figures exclude inflation, taxes, fees and interest on cash or debt.</p>`)}</div></div>`);
  const points = project({ cash: inv ? 0 : net(state.balances) - portfolio, portfolio, ...values,
    savings: inv ? values.contribution : values.income - values.spending + values.extra });
  $('projection-value').textContent = money(state, points.at(-1).amount);
  $('projection-summary').textContent = `${values.years}-year projection at ${values.rate}% annual return`;
  return graph(points, state, p => `<span>${p.month === 0 ? 'Starting value' : 'Month ' + p.month}</span><b>${money(state, p.amount)}</b>`);
}
