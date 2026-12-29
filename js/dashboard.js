import { weekBars } from './review.js';
import { reviewData } from './cycle.js';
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
    return `<button type="button" class="account list-row" data-action="account-activity" data-id="${k}" data-account="${k}">${bankMark(k)}
      <span class="grow"><b>${e(labelAccount(k, state))}</b><small>${description || ACCOUNTS[k][1]}</small></span>
      <b class="amount">${money(state, state.balances[k])}</b>${glyph('right',15)}</button>`;
  };
  return card('Accounts', Object.keys(state.balances).filter(k => !isDebt(k)).map(account).join('') +
    state.extras.filter(x => isDebt(x.id)).map(x => account(x.id)).join('') +
    row('Outstanding debt', money(state, state.balances.debt)), button('Edit balances', 'balances', 'text-button'));
}

export function goalSummary(state, goal) {
  const p = goalPace(goal,today(),state.transactions);
  const gap = availableForGoal(state, goal.account) < 0;
  return `<button type="button" class="goal-summary" data-action="${p.remaining ? 'contribution' : 'contributions'}" data-id="${e(goal.id)}">
    <span class="account-icon goal-${goal.icon}">${glyph(goal.icon)}</span>
    <span class="grow"><b>${e(goal.name)}</b><small>${money(state, p.saved)} of ${money(state, goal.target)}</small>
    ${state.privacy ? '' : progress(100 * p.saved / goal.target, 'Goal progress')}</span>
    ${state.privacy ? '' : `<b>${gap ? 'Check balance' : Math.floor(100 * p.saved / goal.target) + '%'}</b>`}</button>`;
}

const timeframes = ['1W', '1M', '3M', '6M', '1Y', 'All'];
function worth(state, view, recent, plots) {
  const end = today();
  const oldest = recent.length && transactionDay(recent.at(-1));
  const first = oldest && oldest > '1900-01-01' ? shiftDay(oldest, -1) : oldest || state.historyStart;
  const start = view.range === 'All' ? [first, state.historyStart].sort()[0] : view.range === '1W' ?
    shiftDay(end, -7) : shiftMonth(end, { '1M': -1, '3M': -3, '6M': -6, '1Y': -12 }[view.range]);
  const points = state.privacy ? [] : historySeries(state, start, end);
  const change = state.privacy ? 0 : points.at(-1).amount - points[0].amount;
  const ranges = `<div class="chart-controls" role="group" aria-label="Chart range">${timeframes.map(p =>
    `<button type="button" data-action="range" data-id="${p}" aria-pressed="${p === view.range}">${p}</button>`).join('')}</div>`;
  const hero = `<section class="card wealth-hero" aria-labelledby="net-worth-title">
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
  const goal = priorityGoals(state).find(g => goalPace(g,date,state.transactions).remaining);
  if (gap) return `Check ${e(labelAccount(gap.account))}. Reservations exceed the balance by ${amount(-available[gap.account])}.`;
  if (plan.fuel.held > plan.fuel.backed) return 'Check your fuel money. A balance has fallen below the amount you set aside.';
  if (plan.shortfall) return `Revolut needs ${amount(plan.shortfall)} more to cover the spending plan through ${displayDate(plan.end)}.`;
  if (plan.fuel.limit && plan.fuel.spent > plan.fuel.limit) return `Fuel is ${amount(plan.fuel.spent - plan.fuel.limit)} over your limit this month.`;
  if (goal) {
    const p = goalPace(goal,date,state.transactions);
    return `${amount(p.remaining)} to go for ${e(goal.name)}.${goal.deadline && goal.deadline > date ? ' Set aside ' + amount(p.weekly) + ' a week to reach it by ' + displayDate(goal.deadline) + '.' : ''}`;
  }
  if (month.income) return `Your recorded income is ${amount(Math.abs(month.income - month.spending))} ${month.spending > month.income ? 'below' : 'above'} your spending this month.`;
  return 'Set your next payday and a minimum balance to see what you can spend each day.';
}
function spendingCard(s, p, first) {
  const show = value => money(s, value);
  const fraction = p.balance > 0 ? p.free / p.balance : 0;
  const ring = s.privacy ? '' : `<span class="money-ring">
    <svg aria-hidden="true" viewBox="0 0 120 120">
    <circle cx="60" cy="60" r="52" stroke="#ffffff24"/>
    ${fraction ? `<circle cx="60" cy="60" r="52" stroke="var(--lime)" stroke-linecap="round"
      transform="rotate(-90 60 60)" stroke-dasharray="${2 * Math.PI * 52 * fraction} 330"/>` : ''}</svg>
    <b>${Math.floor(fraction*100)}%</b><small>free</small></span>`;
  const texture = `<svg class="contours" aria-hidden="true" viewBox="0 0 380 230" preserveAspectRatio="none">
    ${Array.from({ length: 19 }, (_,i) => `<path d="M ${90+i*10} 248 Q ${125+i*10} ${134+i*4} ${245+i*6} ${126+i*2} T ${329+i*7} -12" />`).join('')}</svg>`;
  const line = (label, amount, action) => button(`<span>${label} ${glyph('right',14)}</span><b>${show(amount)}</b>`,action,'reserve-line');
  const end = p.planned ? 'Through ' + displayDate(p.end).replace(/ [0-9]{4}$/,'') : '7-day plan';
  const detail = p.shortfall ? show(p.shortfall) + ' short of your plan' :
    show(p.daily) + ' a day · ' + p.days + (p.days === 1 ? ' day' : ' days');
  return `<section class="spend-card">${texture}
    <div class="cycle-head"><span>${glyph('wallet',18)} Revolut</span>
      ${button(glyph('calendar',16) + end + glyph('right',14),'safe','cycle-dates')}</div>
    <button class="safe" type="button" data-action="${first ? 'balances' : 'safe'}">
      <span class="grow"><span>Safe to spend</span><strong>${show(p.free)}</strong>
      <span class="per-day">${s.privacy ? 'Amounts hidden' : first ? 'Tap to enter your balances' : detail}</span></span>
      ${ring}</button>
    <div class="reserve-row">${line('Fuel plan',p.protectedFuel,'safe')}${line(p.eventReserve ? 'Bills & events' : 'Bills',p.uncovered+p.eventReserve,'agenda')}${line('Buffer',p.buffer,'safe')}</div>
    </section>`;
}

function spendingTiles(s, plan) {
  const f = plan.fuel, r = reviewData(s);
  const remaining = f.limit - f.spent;
  const hint = f.limit ? 'of ' + money(s,f.limit) + ' this month' :
    f.held ? money(s,f.spent) + ' spent this month' : 'This month · Set limit';
  const title = s.privacy ? 'Fuel' : f.limit ? remaining < 0 ? 'Fuel over limit' : 'Fuel left' : f.held ? 'Fuel reserved' : 'Fuel spent';
  return `<div class="spend-tiles">
    <button type="button" class="tile week-tile" data-action="review-today">
      <span>Last 7 days ${glyph('right',16)}</span>
      <strong>${money(s,r.spent)}</strong>
      <span class="mini-summary"><small>${s.privacy ? 'Hidden' : 'Spent'}</small>${s.privacy ? '' : weekBars(r.daily)}</span>
    </button>
    <button type="button" class="tile fuel" data-action="fuel">
      <span>${glyph('fuel',18)} ${title} ${glyph('right',16)}</span>
      <strong>${money(s,f.limit ? Math.abs(remaining) : f.held || f.spent)}</strong>
      <small>${s.privacy ? 'Hidden' : hint}</small>
    </button></div>`;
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
  const shortcut = (id, icon, title) => button(`<span>${glyph(icon,22)}</span>${title}`, id, 'quick-pill');
  const focus = [...plan.bills].sort((a,b) => a.date.localeCompare(b.date))[0];
  const next = focus ? button(`<span class="account-icon">${glyph('calendar')}</span>
    <span class="grow"><b>${e(focus.name)}</b><small>${focus.date < date ? 'Overdue' : 'Due'} · ${displayDate(focus.date)}</small></span>
    <b>${money(state,focus.amount)}</b>${glyph('right',16)}`,'agenda','next-bill') : '';
  $('main').innerHTML = `<div class="home-head">
    <h1>Overview</h1>${button(glyph('calendar',18) + displayDate(date), 'navigate', 'date-button', 'calendar')}</div>
    <div class="home-grid">
    <div class="stack">
      ${spendingCard(state,plan,first)}
      <div class="shortcuts">${shortcut('quick-expense','up','Expense')}${shortcut('log-fuel','fuel','Log fuel')}${shortcut('one-off','gift','One-off')}${shortcut('payday','down','Payday')}</div>
      ${spendingTiles(state, plan)}${next}
      ${show('goals', card('Savings goals', goals || empty('Choose a target and reserve money as you go.'), goals ? button('View goals', 'goals', 'text-button') : button('+ New goal', 'goal', 'text-button')))}
      ${insight ? show('insight', `<aside class="insight">${glyph('chart', 22)}<p>${insight}</p></aside>`) : ''}
      ${show('recent', card('Recent activity', transactions(state, recent.slice(0, 4), false), button('View all', 'activity', 'text-button')))}
    </div>
    <div class="stack">${hero}${show('accounts', accountSummary(state))}
      ${show('month', summary)}
      ${button(glyph('slider', 18) + ' Customise overview', 'widgets', 'text-button customise')}
    </div></div>`;
  return graph(points, state, p => `<span>${displayDate(p.date)}</span><b>${money(state, p.amount)}</b>`);
}
