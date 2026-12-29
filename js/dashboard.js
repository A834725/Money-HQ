import { ACCOUNTS, today, shiftDay, shiftMonth, monthly, historySeries, net, isDebt,
  priorityGoals, goalPace, availableForGoal, spendingPlan, transactionDay } from './finance.js';
import { $, escape as e, glyph, button, card, amount as money, displayDate, displayMonth, signed, row, progress,
  stat, empty, labelAccount } from './ui.js';

const symbols = { boi: 'bank', revolut: 'card', vault: 'shield', t212: 'chart' };
const bankMark = key => `<span class="account-icon">${glyph(symbols[key] || 'wallet')}</span>`;
export function accountSummary(state) {
  const account = k => {
    const extra = state.extras.find(x => x.id === k);
    const description = { bank: 'Bank account', loan: 'Liability', asset: 'Asset' }[extra?.kind];
    return `<div class="account list-row" data-account="${k}">${bankMark(k)}
      <div class="grow"><b>${e(labelAccount(k, state))}</b><small>${description || ACCOUNTS[k][1]}</small></div>
      <b class="amount">${money(state, state.balances[k])}</b></div>`;
  };
  return card('Accounts', Object.keys(state.balances).filter(k => !isDebt(k)).map(account).join('') +
    state.extras.filter(x => isDebt(x.id)).map(x => account(x.id)).join('') +
    row('Outstanding debt', money(state, state.balances.debt)), button('Edit balances', 'balances', 'text-button'));
}

export function goalSummary(state, goal) {
  const p = goalPace(goal);
  const gap = availableForGoal(state, goal.account) < 0;
  return `<button type="button" class="goal-summary" data-action="${p.remaining ? 'contribution' : 'contributions'}" data-id="${e(goal.id)}">
    <span class="account-icon goal-${goal.icon}">${glyph(goal.icon)}</span>
    <span class="grow"><b>${e(goal.name)}</b><small>${money(state, p.saved)} of ${money(state, goal.target)}</small>
    ${state.privacy ? '' : progress(100 * p.saved / goal.target, 'Goal progress')}</span>
    ${state.privacy ? '' : `<b>${gap ? 'Check balance' : Math.floor(100 * p.saved / goal.target) + '%'}</b>`}</button>`;
}

const timeframes = ['1W', '1M', '3M', '1Y', 'All'];
function worth(state, view, recent, plots) {
  const end = today();
  const oldest = recent.length && transactionDay(recent.at(-1));
  const first = oldest && oldest > '1900-01-01' ? shiftDay(oldest, -1) : oldest || state.historyStart;
  const start = view.range === 'All' ? [first, state.historyStart].sort()[0] : view.range === '1W' ?
    shiftDay(end, -7) : shiftMonth(end, { '1M': -1, '3M': -3, '1Y': -12 }[view.range]);
  const points = state.privacy ? [] : historySeries(state, start, end);
  const change = state.privacy ? 0 : points.at(-1).amount - points[0].amount;
  const ranges = `<div class="chart-controls" role="group" aria-label="Chart range">${timeframes.map(p =>
    `<button type="button" data-action="range" data-id="${p}" aria-pressed="${p === view.range}">${p}</button>`).join('')}</div>`;
  const hero = `<section class="hero wealth-hero" aria-labelledby="net-worth-title">
    <div class="row"><h2 id="net-worth-title" class="eyebrow">Net worth</h2>${button(glyph('info', 20), 'worth-info', 'bare', '', 'How net worth works')}</div>
    <div class="hero-value">${money(state, net(state.balances))}</div>
    ${state.privacy ? '' : `<p class="hero-change"><b class="${change < 0 ? 'negative' : ''}">${signed(state, change)}</b> since ${displayDate(start)}</p>`}
    ${plots(state, ranges)}</section>`;
  return { hero, points };
}
function tip(state, plan, month, date) {
  if (state.privacy) return '';
  const amount = n => money(state, n);
  const available = Object.fromEntries(['vault', 'boi'].map(k => [k, availableForGoal(state, k)]));
  const gap = priorityGoals(state).find(g => available[g.account] < 0);
  const goal = priorityGoals(state).find(g => goalPace(g).remaining);
  if (gap) return `Check ${e(labelAccount(gap.account))}. Reservations exceed the balance by ${amount(-available[gap.account])}.`;
  if (plan.fuel.held > plan.fuel.backed) return 'Check your fuel money. A balance has fallen below the amount you set aside.';
  if (plan.shortfall) return `Revolut needs ${amount(plan.shortfall)} more to cover the spending plan through ${displayDate(plan.end)}.`;
  if (plan.fuel.limit && plan.fuel.spent > plan.fuel.limit) return `Fuel is ${amount(plan.fuel.spent - plan.fuel.limit)} over your limit this month.`;
  if (goal) {
    const p = goalPace(goal);
    return `${amount(p.remaining)} to go for ${e(goal.name)}.${goal.deadline && goal.deadline > date ? ' Set aside ' + amount(p.weekly) + ' a week to reach it by ' + displayDate(goal.deadline) + '.' : ''}`;
  }
  if (month.income) return `Your recorded income is ${amount(Math.abs(month.income - month.spending))} ${month.spending > month.income ? 'below' : 'above'} your spending this month.`;
  return 'Set your next payday and a minimum balance to see what you can spend each day.';
}
function spendingTiles(state, plan) {
  const f = plan.fuel;
  const remaining = f.limit - f.spent;
  const tile = (key, icon, title, amount, hint) => `<button type="button" class="tile ${key}" data-action="${key}">
    <span>${glyph(icon, 19)} ${title}${glyph('right', 16)}</span>
    <strong>${money(state, amount)}</strong><small>${state.privacy ? 'Hidden' : hint}</small></button>`;
  const fuelTile = f.limit
    ? tile('fuel', 'fuel', remaining < 0 && !state.privacy ? 'Fuel over limit' : 'Fuel left',
      Math.abs(remaining), 'of ' + money(state, f.limit) + ' this month')
    : f.held && !state.privacy
      ? tile('fuel', 'fuel', 'Fuel reserved', f.held, money(state, f.spent) + ' spent this month')
      : tile('fuel', 'fuel', 'Fuel spent', f.spent, 'This month · Set limit');
  return `<div class="spend-tiles">${tile('safe', 'wallet', 'Safe to spend', plan.free,
    plan.shortfall ? money(state, plan.shortfall) + ' short' : money(state, plan.daily) + ' / day · ' + plan.days + (plan.days === 1 ? ' day' : ' days'))}
    ${fuelTile}</div>`;
}
export function home(state, view, recent, plots, graph, transactions) {
  const date = today(), month = date.slice(0, 7), prev = shiftMonth(date, -1);
  const t = monthly(state, month, date), last = monthly(state, prev.slice(0, 7), prev);
  const plan = spendingPlan(state);
  const { hero, points } = worth(state, view, recent, plots);
  const stats = [['Income', 'income'], ['Spending', 'spending'], ['Net saved', 'savings'], ['Invested', 'invested']];
  const summary = card(displayMonth(month), `<div class="stat-grid month-stats">${stats.map(([label, key]) =>
    stat(label, money(state, t[key]), signed(state, t[key] - last[key]))).join('')}</div>
    <p class="hint spaced">Change from the same point last month</p>`, button('Report', 'navigate', 'text-button', 'reports'));
  const goals = priorityGoals(state).slice(0, 3).map(g => goalSummary(state, g)).join('');
  const insight = tip(state, plan, t, date);
  const show = (name, inner) => state.preferences.hidden.includes(name) ? '' : `<div class="overview-${name}">${inner}</div>`;
  const first = !recent.length && !Object.values(state.balances).some(Boolean);
  const extras = state.preferences.hidden.includes('accounts') && first ? button('Enter balances', 'balances') : '';
  const shortcut = (id, icon, title) => button(glyph(icon, 20) + title, id, 'quick-pill');
  $('main').innerHTML = `<div class="home-head">
    <h1>Overview</h1>${button(glyph('calendar',18) + displayDate(date), 'navigate', 'date-button', 'calendar')}</div>
    <div class="home-grid">
    <div class="stack">${hero}${spendingTiles(state, plan)}
      <div class="shortcuts">${shortcut('log-fuel','fuel','Log fuel')}${shortcut('one-off','gift','One-off') }${shortcut('payday','wallet','Payday')}</div>
      ${extras}${show('month', summary)}${show('recent', card('Recent activity', transactions(state, recent.slice(0, 4), false), button('View all', 'activity', 'text-button')))}</div>
    <div class="stack">${show('accounts', accountSummary(state))}
      ${show('goals', card('Savings goals', goals || empty('Choose a target and reserve money as you go.'), goals ? button('View goals', 'goals', 'text-button') : button('+ New goal', 'goal', 'text-button')))}
      ${insight ? show('insight', `<aside class="insight">${glyph('chart', 22)}<p>${insight}</p></aside>`) : ''}
      ${button(glyph('slider', 18) + ' Customise overview', 'widgets', 'text-button customise')}
    </div></div>`;
  return graph(points, state, p => `<span>${displayDate(p.date)}</span><b>${money(state, p.amount)}</b>`);
}
