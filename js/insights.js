import { history, today, shiftDay, shiftMonth, monthEnd, daysBetween, monthly, transactionDay,
  sum, split, spendingPlan, goalProgress, validDate, availableForGoal, LIMIT } from './finance.js';
import { payHistory, goalFunds } from './cycle.js';
import { $, amount as money, signed, escape as e, displayDate, displayMonth, button, stat, card, row, progress,
  glyph, select, dateField, field, grid, euroField } from './ui.js';

export function recapData(s, period, date = today()) {
  const annual = period.length === 4;
  const start = period + (annual ? '-01-01' : '-01');
  if (!validDate(start) || start > date) throw Error('Choose a past or current period.');
  const until = annual ? period + '-12-31' : monthEnd(start);
  const end = until < date ? until : date;
  const months = Array.from({length:annual ? Number(end.slice(5,7)) : 1}, (_,i) => {
    const id = shiftMonth(start,i).slice(0,7);
    return { id,...monthly(s,id,end) };
  });
  const total = field => sum(months.map(m => m[field]));
  const income = total('income'), outgoings = total('spending'), paidBack = total('reimbursements');
  const categories = new Map(), spendDays = new Set();
  let largest = null;
  for (const t of s.transactions) {
    if (t.type !== 'expense' || transactionDay(t) < start || transactionDay(t) > end) continue;
    spendDays.add(transactionDay(t));
    categories.set(t.category,(categories.get(t.category) || 0) + t.amount);
    if (!largest || t.amount > largest.amount) largest = t;
  }
  const [before, after] = history(s,[shiftDay(start,-1),end]);
  const contributions = sum(s.goals.flatMap(g => g.contributions.filter(c => c.date >= start && c.date <= end).map(c => c.amount)));
  return { start,end, income, outgoings, paidBack, wages:total('wages'), flow:income+paidBack-outgoings,
    best:months.slice().sort((a,b)=>b.wages-a.wages)[0], top:[...categories].sort((a,b)=>b[1]-a[1])[0],
    largest, days:spendDays.size, contributions, closing:after.amount, change:after.amount-before.amount,
    saved:total('savings'), invested:total('invested') };
}

export function wrapped(s, period, displayForm) {
  if (s.privacy) return;
  const r = recapData(s,period), show = v => money(s,v);
  const title = period.length === 4 ? period : displayMonth(period);
  const slides = [
    ['down','Money in',show(r.income),`${show(r.wages)} from wages. ${show(r.paidBack)} in reimbursements is tracked separately.`,
      r.best.wages && period.length === 4 ? 'Highest wages · ' + displayMonth(r.best.id) : 'Recorded income'],
    ['bag','Spending',show(r.outgoings),r.top ? `${e(r.top[0])} was your largest category at ${show(r.top[1])}. Your biggest purchase was ${show(r.largest.amount)} on ${displayDate(r.largest.date)}.` : 'No purchases recorded.',
      r.days + ' days with expenses'],
    ['target','Added to goals',show(r.contributions),`Net flow into BOI and the vault was ${signed(s,r.saved)}. Goal contributions use money in those accounts.`,
      'Current goals'],
    ['chart','Net invested',signed(s,r.invested),`Your income and repayments exceeded spending by ${show(r.flow)}.`,
      'Trading 212'],
    ['wallet','Closing net worth',show(r.closing),`A change of ${signed(s,r.change)} based on your entries and balance corrections.`,displayDate(r.end)],
  ];
  if (r.flow <= 0) slides[3][3] = r.flow ? `Spending exceeded income and repayments by ${show(-r.flow)}.` : 'Income and repayments matched spending.';
  let index = 0;
  displayForm('Money HQ Wrapped', '<div id="wrapped" aria-live="polite"></div><p class="hint spaced">Uses recorded activity only. A partial period may leave gaps.</p>');
  const container = $('wrapped');
  const showSlide = () => {
    const [icon,label,value,caption,kicker] = slides[index];
    container.innerHTML = `<section class="recap recap-${index}">
      <div class="row"><b>${title}</b><span>${index+1} / ${slides.length}</span></div>
      <div class="slide-count">${slides.map((_,i)=>`<i class="${i<=index?'seen':''}"></i>`).join('')}</div>
      <div class="recap-icon">${glyph(icon,38)}</div>
      <h3>${label}</h3><div class="recap-value">${value}</div>
      <p>${caption}</p><small>${kicker}</small></section>
      <div class="row spaced"><button type="button" class="secondary" id="prev-recap" ${index ? '' : 'disabled'}>Previous</button>
      <button type="button" class="primary" id="next-recap">${index+1 < slides.length ? 'Next' : 'Done'}</button></div>`;
    $('prev-recap').onclick = () => { if (index > 0) { index--; showSlide(); } };
    $('next-recap').onclick = () => { if (index+1 === slides.length) $('dialog').close(); else { index++; showSlide(); } };
  };
  let swipe;
  container.onpointerdown = e => { swipe = e.target.closest('.recap') && [e.clientX,e.clientY]; };
  container.onpointercancel = () => { swipe = null; };
  container.onpointerup = e => {
    if (!swipe || Math.abs(e.clientY - swipe[1]) > 50 || Math.abs(e.clientX - swipe[0]) < 48) return;
    index = Math.max(0,Math.min(slides.length-1, index + (e.clientX < swipe[0] ? 1 : -1)));
    swipe = null;
    showSlide();
  };
  showSlide();
}

// A descriptive check against the user's own settings. Missing measures
// remain unscored and never become perfect scores by default.
export function planScore(s,date = today()) {
  const pattern = payHistory(s,date), plan = spendingPlan(s,date);
  const paid = new Map();
  for (const t of s.transactions) {
    if (t.type !== 'pay' || transactionDay(t)>date) continue;
    const day = transactionDay(t);
    paid.set(day,paid.get(day) || t.parts.boi + t.parts.vault + t.parts.t212 > 0);
  }
  const paydays = [...paid.keys()].sort().slice(-8);
  const emergency = s.goals.filter(g=>g.kind==='emergency');
  const target = sum(emergency.map(g=>g.target));
  const held = sum(emergency.map(g=>Math.min(goalFunds(s,g,date).held,g.target)));
  const totals = monthly(s,date.slice(0,7),date);
  const budget = sum(s.budgets.map(b=>b.amount));
  const excess = sum(s.budgets.map(b=>Math.max(0,(totals.categories.get(b.category)||0)-b.amount)));
  const dated = s.goals.filter(g=>g.deadline && g.kind !== 'emergency');
  const progress = dated.map(g=>({ g,...goalProgress(g,date,s.transactions) }));
  const pace = progress.filter(x=>!x.remaining || x.estimated || x.g.deadline <= date);
  const positive = n => Math.max(0,Math.min(1,n));
  const checks = [
    ['Saving regularly',25,pattern.count>=3 ? paydays.filter(d=>paid.get(d)).length/paydays.length : null,
      'Share of the last eight paydays with money allocated to BOI, the vault or investments. Needs three paydays.'],
    ['Emergency fund',25,target ? held/target : null,'Money still reserved against emergency targets.'],
    ['Budget control',20,budget ? 1-excess/budget : null,'Full marks within your monthly limits. Overruns reduce the score relative to your budget.'],
    ['Goal pace',15,pace.length ? pace.filter(x=>!x.remaining || x.estimated && x.estimated <= x.g.deadline).length/pace.length : null,
      'Share of measurable dated goals funded or on pace. Needs two contribution dates or a result.'],
    ['Upcoming bills',15,plan.due ? 1-Math.min(plan.shortfall,plan.uncovered)/plan.due : null,'Share of bills covered after your buffer, fuel and events.'],
  ].map(([label,weight,ratio,detail])=>({label,weight,ratio:ratio === null ? null : positive(ratio),detail}));
  const known = checks.filter(c=>c.ratio!==null);
  const eligible = daysBetween(s.historyStart,date)>=30 && pattern.count>=3 && known.length>=3;
  const score = eligible ? Math.round(100*sum(known.map(c=>c.weight*c.ratio))/sum(known.map(c=>c.weight))) : null;
  return {checks,score,count:known.length};
}

export function scoreCard(s) {
  if (s.privacy) return '';
  const {score,count} = planScore(s);
  return card('Plan check', `<div class="score-display"><b>${score===null ? 'Building history' : score + ' / 100'}</b>
    <small>${count} of 5 measures available</small></div>
    ${score===null ? '' : progress(score,'Plan score')}`,button('Details','score','text-button'));
}

export function explainScore(s, displayForm) {
  if (s.privacy) return;
  const {score,checks} = planScore(s);
  displayForm('Plan check',`<p class="hint">A guide to how closely the records follow your plan. Scores appear after 30 days, three paydays and three available measures. Missing measures are excluded and the remaining weights are rescaled.</p>
    ${row('Overall',score===null ? 'Building history' : score + ' / 100')}
    ${checks.map(c=>row(e(c.label) + ' · ' + c.weight + '%',c.ratio===null ? '—' : Math.round(c.ratio*100)+'%',c.detail)).join('')}`);
}

// Scenario estimates are computed from a copy and never added to the ledger.
export function scenario(s,{end,pay,count,weekly,purchase,goalId},date=today()) {
  if (!validDate(end) || end < date || daysBetween(date,end)>365 ||
      !Number.isInteger(count) || count < 0 || count>52 || ![pay,weekly,purchase].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=LIMIT)) {
    throw Error('Use a date within one year and up to 52 paydays.');
  }
  const balances = { ...s.balances };
  const parts = pay && count ? split(pay,s.allocation) : {};
  for (const [k,v] of Object.entries(parts)) balances[k] += v*count;
  const days = daysBetween(date,end)+1;
  balances.revolut -= purchase + Math.ceil(weekly*days/7);
  const model = { ...s, balances, preferences:{...s.preferences,nextPay:end} };
  const goal = s.goals.find(g=>g.id===goalId);
  let deposit = 0;
  if (goal) {
    const bills = goal.account === 'vault' ? spendingPlan(model,date).due : 0;
    deposit = Math.max(0,Math.min(goalProgress(goal,date,s.transactions).remaining,(parts[goal.account] || 0)*count,
      availableForGoal(model,goal.account,date)-bills));
    model.goals = s.goals.map(g => g.id !== goal.id ? g : { ...g,contributions:[...g.contributions,{date,amount:deposit}] });
  }
  const plan = spendingPlan(model,date);
  return {free:plan.free,shortfall:plan.shortfall,deposit,invested:(parts.t212 || 0)*count,
    gap:goal ? goalProgress(goal,date,s.transactions).remaining-deposit : null};
}

export function whatIf(s,displayForm,positive) {
  if (s.privacy) return displayForm('What if?', '<p>Turn off privacy mode to preview amounts.</p>');
  const now = today(), pay = payHistory(s);
  const end = shiftDay(now,27);
  const show = value=>money(s,value);
  displayForm('What if?',`<div class="stack">
    <p class="hint">Try a lower wage, time off or a large purchase. This preview changes no records.</p>
    ${grid(dateField('Through','end',end,`min="${now}" max="${shiftDay(now,365)}"`) +
      field('Paydays','count',pay.interval ? Math.floor(28/pay.interval) : 0,'type="number" inputmode="numeric" min="0" max="52"') +
      euroField('Pay each (€)','pay',pay.typical || 0) + euroField('Extra purchase (€)','purchase',0))}
    ${euroField('Everyday spending per week (€)','weekly',0)}
    ${s.goals.length ? select('Put spare goal-account pay towards','goalId',[['','No goal'],...s.goals.map(g=>[g.id,g.name])],'') : ''}
    <div id="scenario-output" class="readout" aria-live="polite"></div>
    <p class="hint">Uses your saved split. The weekly amount excludes bills, fuel and events already protected by the plan. Totals assume pay arrives by the end date. A shortfall can still occur earlier. Change the number of paydays when changing the date.</p></div>`);
  function update() {
    const data = new FormData($('form')), out = $('scenario-output');
    try {
      const result = scenario(s,{end:data.get('end'),pay:positive(data.get('pay'),true),count:Number(data.get('count')),
        weekly:positive(data.get('weekly'),true),purchase:positive(data.get('purchase'),true),goalId:data.get('goalId')});
      out.innerHTML = row(result.shortfall ? 'Revolut shortfall' : 'Available at end',show(result.shortfall || result.free)) +
        row('New investments',show(result.invested)) + (result.gap===null ? '' :
          row('Added to goal',show(result.deposit),show(result.gap) + ' left to save'));
    } catch (issue) { out.textContent = issue.message; }
  }
  $('fields').oninput = update;
  update();
}
