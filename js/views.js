import { findChecks } from './checks.js';
import { goalFunds, payHistory, goalSchedule } from './cycle.js';
import { wagePattern } from './review.js';
import { sources, isFuel, priorityGoals, goalPace, availableForGoal, fuelStats, keys, net, today, shiftDay, shiftMonth, monthEnd,
  monthly, transactionDay, reserved, billOutlook, nextUnpaidBill, sum, investmentFlows,
  project, allowance, scenarioRates } from './finance.js';
import { home } from './dashboard.js';
import { planTabs, insightTabs, glyph, $, escape as e, amount as money, signed, displayDate, displayMonth, labelAccount, button, card,
  page, row, empty, progress, field, select, grid, euroField, stat, chart } from './ui.js';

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
  const marks = { pay: 'down', income: 'gift', expense: 'up', transfer: 'activity', adjustment: 'slider' };
  return entries.map(t => {
    const title = t.portfolioResult ? (t.type === 'income' ? 'Portfolio income' : 'Portfolio expense') : ({ pay: 'Pay cheque', expense: e(t.category), income: sources[t.source] || 'Income', transfer: 'Transfer', adjustment: 'Balance adjustment' })[t.type];
    const account = t.type === 'pay' ? 'Payday allocation' : e(labelAccount(t.account, state)) +
      (t.eventId ? ' · ' + e(state.events.find(x => x.id === t.eventId)?.name) : '') +
      (t.goalId ? ' · ' + e(state.goals.find(g => g.id === t.goalId)?.name) : t.billId ? ' · Bill' : '') +
      (t.to ? ' → ' + e(labelAccount(t.to, state)) : '');
    const recorded = t.type === 'pay' ? sum(Object.values(t.parts)) : t.amount;
    const amount = t.type === 'transfer' ? money(state, recorded) : signed(state, t.type === 'expense' ? -recorded : recorded);
    const edit = editing ? button('Edit', 'transaction', 'text-button', t.id,
      'Edit ' + (t.type === 'expense' ? t.category : title.toLowerCase()) + ' on ' + displayDate(t.date)) : '';
    return `<div class="row list-row transaction" data-type="${t.type}"${editing ? ` data-entry="${e(t.id)}"` : ''}>${icon(glyph(isFuel(t.category) ? 'fuel' : marks[t.type], 18))}
      <div class="grow"><b>${title}</b><small>${displayDate(t.date)} · ${account}${t.fuel ? ' · ' + money(state, t.fuel) + ' for fuel' : ''}${!state.privacy && t.note ? ' · ' + e(t.note) : ''}</small></div>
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

export function overview(state, view) {
  return home(state, view, ordered(state), plots, graph, transactions);
}

export function activity(state, view) {
  const { suggestions,duplicates } = findChecks(state);
  const count = suggestions.length + duplicates.length;
  $('main').innerHTML = page('Activity', 'Swipe left or tap Edit to change an entry.', add(),
    `<div class="stack"><section class="card"><div class="filters" id="filters">
    ${field('Search', 'search', view.filters.search, 'type="search" placeholder="Category, note or type"')}
    ${select('Account', 'account', [['', 'All accounts'], ...Object.keys(state.balances).map(k => [k, labelAccount(k, state)])], view.filters.account)}
    ${field('From', 'from', view.filters.from, 'type="date"')}${field('To', 'to', view.filters.to, 'type="date"')}</div></section>
    <div class="row"><small>${view.filters.eventId ? e(state.events.find(x => x.id === view.filters.eventId)?.name) : view.filters.expenses ? 'Expenses' + (view.filters.category ? ' · ' + e(view.filters.category) : '') : 'All activity'}</small>${button('Clear filters','clear-filters','text-button')}</div>
    <div class="actions">${button('Check entries' + (!state.privacy && count ? ' · ' + count : ''), 'checks',count && !state.privacy ? 'primary' : 'secondary')}${button('One-off income', 'one-off')}${button('Import CSV', 'statement')}${button('Change history', 'changes')}</div>
    ${card('Transactions', '<div id="transaction-list"></div>', button('Export CSV', 'csv', 'text-button'))}</div>`);
  filterActivity(state, view);
}
export function filterActivity(state, view) {
  const { search, account, from, to } = view.filters;
  const query = search.trim().toLocaleLowerCase('en-IE');
  const results = ordered(state).filter(t => {
    const date = transactionDay(t);
    return (!view.filters.eventId || t.eventId === view.filters.eventId) && (!view.filters.expenses || t.type === 'expense') && (!view.filters.category || t.category === view.filters.category) &&
      (!from || date >= from) && (!to || date <= to) &&
      (!account || t.account === account || t.to === account || (t.parts && t.parts[account])) &&
      (!query || [t.type, t.type === 'pay' ? 'pay cheque wages' : sources[t.source] || '', t.portfolioResult ? 'portfolio' : '', t.category, t.note, t.account && labelAccount(t.account, state),
        t.to && labelAccount(t.to, state)].join(' ').toLocaleLowerCase('en-IE').includes(query));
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
  const payPattern = payHistory(state);
  const earmarked = Object.fromEntries(['boi', 'vault'].map(k => [k, reserved(state, k, date)]));
  const available = Object.fromEntries(['boi', 'vault'].map(k => [k, availableForGoal(state, k, date)]));
  $('main').innerHTML = page('Savings goals', 'Reserve money already held in your savings accounts.', button('+ New goal', 'goal', 'primary'),
    `${planTabs('goals')}<div class="stack">${card('Available to reserve', ['boi', 'vault'].map(k => {
      const remaining = available[k];
      return row(labelAccount(k), money(state, Math.max(0, remaining)),
        remaining < 0 && !state.privacy ? 'Reservations exceed this balance by ' + money(state, -remaining) : money(state, earmarked[k]) + ' in goals · fuel excluded');
    }).join(''))}
    ${priorityGoals(state).map(g => {
      const p = goalPace(g, date, state.transactions);
      const funds = goalFunds(state, g, date);
      const schedule = goalSchedule(state,g,date,false,payPattern);
      const shortfall = available[g.account] < 0;
      const status = state.privacy ? '' : shortfall ? 'Account shortfall' : p.status;
      const title = `<span class="goal-label"><span class="account-icon goal-${g.icon}">${glyph(g.icon)}</span>${e(g.name)}</span>`;
      return card(title, `<p class="hint">${['', 'High', 'Normal', 'Low'][g.priority]} priority · ${g.kind === 'emergency' ? 'Emergency fund · ' : ''}${labelAccount(g.account)}${g.deadline ? ' · Due ' + displayDate(g.deadline) : ''}</p>
        <div class="row spaced"><b>${money(state, p.saved)} of ${money(state, g.target)}</b><span class="hint">${status}</span></div>
        ${!state.privacy && p.remaining && g.deadline ? `<p class="hint spaced">${money(state, p.weekly)} a week · ${money(state, p.monthly)} a month</p>` : ''}
        ${state.privacy ? '' : progress(p.saved / g.target * 100, 'Goal progress')}
        ${state.privacy ? '' : `<p class="hint spaced">${p.estimated && p.remaining ? 'Estimated finish at recorded pace ' + displayDate(p.estimated) :
        p.remaining ? 'Completion estimate requires a reliable contribution history.' : shortfall ? 'Available cash may not cover all goals linked to this account.' : ''}</p>`}
        ${!state.privacy && schedule?.count && p.remaining ? `<div class="readout spaced">
          <b>${money(state,schedule.each)} per pay</b>
          <p class="hint">${schedule.count} estimated paydays left. Saving the full ${state.allocation[g.account]}% ${labelAccount(g.account)} share of your typical pay each time would bring this goal to ${money(state,schedule.projected)}.</p></div>` : ''}
        ${funds.spent ? `<p class="hint spaced">${money(state,funds.held)} reserved · ${money(state,funds.spent)} used</p>` : ''}
        <div class="actions spaced">${p.remaining ? button('Add contribution', 'contribution', 'primary', g.id) : ''}
        ${funds.held ? button('Spend from goal','spend-goal',p.remaining ? 'secondary' : 'primary',g.id) : ''}
        ${button('Contributions', 'contributions', 'text-button', g.id)}</div>`, button('Edit', 'goal', 'text-button', g.id));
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
  const fuel = fuelStats(state, selected);
  const optional = state.budgets.filter(b => !isFuel(b.category));
  const { daily, upcoming } = allowance(optional, current.spending - fuel.spent, date);
  const allowances = optional.length && isCurrent
    ? `<div class="stat-grid">${stat('Daily allowance', money(state, daily))}
      ${stat('Next 7 days within month', money(state, upcoming))}</div>
      <p class="hint spaced">Monthly category limits minus recorded spending, spread over the days left. Fuel has its own limit.</p>`
    : empty(optional.length ? 'Allowances are shown for the current month.' : 'Set category budgets to see allowances.');
  $('main').innerHTML = page('Spending', 'Track where your money goes and what’s due next.', '',
    `${insightTabs('spending')}<div class="dashboard"><div class="stack">${card('Monthly spending', `${field('Month', 'spendMonth', selected, `type="month" id="spend-month" min="1900-01" max="${month()}"`)}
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
    <div class="stack">${card('Fuel', row(displayMonth(selected), money(state, fuel.spent), fuel.fills.length + ' fill-ups') +
      (fuel.limit && !state.privacy ? progress(fuel.spent / fuel.limit * 100, 'Fuel budget used') : '') +
      row('Monthly limit', fuel.limit ? money(state, fuel.limit) : 'Unset') + row('Set aside today', money(state, fuel.held)),
      button('Fuel details', 'fuel', 'text-button'))}
    ${card('Spending allowance', allowances, button('Safe to spend', 'safe', 'text-button'))}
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
  const history = payHistory(state);
  const choices = priorityGoals(state).filter(g => goalPace(g,today(),state.transactions).remaining).map(g => [g.id,g.name + ' · ' + labelAccount(g.account)]);
  const selectedGoal = choices.some(([id]) => id === values.goalId) ? values.goalId : '';
  const fallback = state.preferences.nextPay > today() ? state.preferences.nextPay : '';
  if (state.privacy) {
    $('main').innerHTML = page('Payday', 'Split wages across your accounts.', button('One-off', 'one-off', 'secondary'),
      planTabs('payday') + card('Allocation', empty('Turn off privacy mode to view or edit payday amounts.')));
    return;
  }
  $('main').innerHTML = page('Payday', 'Split wages across your accounts.', button('One-off', 'one-off', 'secondary'),
    `${planTabs('payday')}<div class="dashboard"><div class="stack">${card('Allocation', `<form id="payday-form" class="stack"><div class="grid">
      ${field('Pay received (€)', 'amount', values.amount, 'inputmode="decimal" maxlength="15" required placeholder="0.00"')}
      ${field('Date received', 'date', values.date, `type="date" min="1900-01-01" max="${today()}" required`)}
      ${keys.map(k => field(labelAccount(k) + ' (%)', k, values.weights[k], 'type="number" min="0" max="100" step="0.01" required')).join('')}</div>
      <div class="payday-tools actions">${button('Suggest allocation', 'suggest')}${button('Save percentages', 'save-weights')}</div>
      ${field('Next payday (optional)','nextPay',values.nextPay ?? fallback,`type="date" min="${today()}" max="${shiftDay(today(),366)}"`)}
      ${history.estimate ? button('Use ' + displayDate(history.estimate) + ' from your pay history','guess-payday','text-button') : ''}
      <div id="payday-preview" aria-live="polite"></div>
      ${choices.length ? `<div class="stack pay-goal">
        ${select('Save from this pay','goalId',[['','No goal contribution'],...choices],selectedGoal)}
        <div id="pay-reserve" hidden>${field('Reserve (€)','reserve',values.reserve || '', 'inputmode="decimal" maxlength="15"')}
        <small class="cap" id="goal-cap"></small><div class="actions">${button('Use target','pace-goal','text-button')}${button('Use max','max-goal','text-button')}</div></div></div>` : ''}
      <div id="pay-after" aria-live="polite"></div>
      <div class="actions">
      <button class="primary" type="submit" id="record-payday">Record pay cheque</button>
      </div>
      <p class="hint">Recording updates your Money HQ balances only. Choose Save percentages to change your defaults. Make any transfers separately in your banking apps.</p>
      <p id="payday-error" class="form-error" role="alert"></p></form>`)}</div>
    <div class="stack">${history.count ? card('Your pay pattern', wagePattern(state)) : ''}${card('Allocation presets', state.presets.map(preset => row(e(preset.name),
      button('Use', 'apply-preset', 'text-button', preset.id) + button('Edit', 'preset', 'text-button', preset.id),
      keys.map(k => preset.weights[k] + '%').join(' / '))).join('') || empty('Save a set of percentages to reuse it on another payday.'), button('Save preset', 'preset', 'text-button'))}
    ${card('How suggestions work', '<p class="hint">First cover your Revolut buffer, event budgets and fuel, then existing reservations and unpaid bills over the next 30 days or through your next payday if later. Goals follow in priority order, using your recent pay frequency for dated goals, monthly amounts if unknown and the full gap for undated emergency funds. Spare money brings the split back towards your saved percentages. You can reserve part of the BOI or vault allocation for one goal when recording pay.</p><p id="suggestion-detail" class="hint spaced" aria-live="polite"></p>')}</div></div>`);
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
  const basis = state.investmentBasis === null ? 0 : state.investmentBasis + flows.contributed - flows.withdrawn;
  const total = net(state.balances);
  const planHeader = inv ? 'Compound growth' : 'Estimated net worth';
  const investments = card('Portfolio today', `<div class="stat-grid">
    ${stat('Portfolio value', money(state, portfolio))}${stat('Recorded contributions', money(state, flows.contributed))}
    ${stat('Recorded withdrawals', money(state, flows.withdrawn))}${stat('Gain / loss', gain === null ? '—' : signed(state, gain))}</div>
    ${!state.privacy && total > 0 ? row('Share of net worth',(100*portfolio/total).toFixed(1)+'%') : ''}
    ${!state.privacy && basis > 0 && gain !== null ? row('Simple return',(100*gain/basis).toFixed(2)+'%','Gain divided by net capital · no time weighting') : ''}
    <p class="hint spaced">${gain === null ? 'Set the opening net contributions to calculate gain or loss.' : 'Gain or loss uses the opening basis and recorded cash flows.'}</p>`,
    button('Set opening basis', 'basis', 'text-button'));
  $('main').innerHTML = page('Plan', 'Explore your investments and future net worth.', button('What if?', 'scenario', 'secondary'),
    `${planTabs('plan')}<div class="plan-actions" role="group" aria-label="Planning tools">${[['investments', 'Investments'], ['forecast', 'Forecast']].map(([key, label]) =>
      `<button type="button" data-action="plan-mode" data-id="${key}" aria-pressed="${view.planning === key}">${label}</button>`).join('')}</div>
    <div class="dashboard"><div class="stack"><section class="hero"><div class="eyebrow">${planHeader} · Hypothetical</div>
    <div class="hero-value" id="projection-value"></div><p id="projection-summary" class="hint"></p>
    <p id="projection-cash" class="hint spaced" hidden></p>${plots(state)}</section>
    ${inv ? investments : card('Starting position', row('Other assets less debt', money(state, net(state.balances) - portfolio)) +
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
