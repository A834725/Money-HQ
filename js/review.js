import { scoreCard } from './insights.js';
import { today, shiftDay } from './finance.js';
import { payHistory, reviewData } from './cycle.js';
import { $, amount as money, signed, escape as e, displayDate, glyph, row, card, button, stat, empty, page,
  insightTabs } from './ui.js';

const weekday = new Intl.DateTimeFormat('en-IE', { weekday: 'short', timeZone: 'UTC' });
const shortDay = day => weekday.format(new Date(day + 'T12:00Z'));

// Draw only actual observations. All chart values come from the integer ledger.
export function weekBars(days) {
  const max = Math.max(1, ...days.map(d => d.spent));
  return `<svg class="week-bars" width="70" height="32" viewBox="0 0 70 32" aria-hidden="true">${days.map((d,i) => {
    const height = d.spent ? Math.max(4, Math.round(30*d.spent/max)) : 3;
    return `<rect x="${i*10}" y="${31-height}" rx="3" width="7" height="${height}" opacity="${d.spent ? 1 : .22}"/>`;
  }).join('')}</svg>`;
}

export function wagePattern(s) {
  const h = payHistory(s);
  if (!h.count || s.privacy) return '';
  const period = h.interval ? `Median gap of ${h.interval} days` : 'Add three paydays to see the typical gap';
  return `<div class="wage-pattern">
    ${row('Typical pay', money(s, h.typical), `Median of ${h.count} recorded payday${h.count === 1 ? '' : 's'} · wages only`)}
    ${row('Last payday', displayDate(h.last), period)}
    ${h.estimate ? row('Next estimate',displayDate(h.estimate),'Based on recent gaps') : ''}
  </div>`;
}

const bounds = (first, last) => displayDate(first).replace(/ \d{4}$/, '') + ' – ' + displayDate(last);
export function review(s, view) {
  const previous = document.querySelector('.days-30');
  const days = view.reviewDays || 7;
  const end = view.reviewEnd || today();
  const r = reviewData(s, days, end);
  const show = n => money(s, n);
  const diff = r.spent - r.previous;
  const values = r.daily;
  const high = Math.max(1, ...values.map(d => d.spent));
  const graph = s.privacy ? empty('Spending details are hidden.') : `<div class="day-bars days-${days}">${values.map(d => {
    const height = d.spent ? Math.max(4, 100 * d.spent / high) : 1;
    const day = days === 7 ? shortDay(d.day) : Number(d.day.slice(-2));
    return `<button type="button" class="day-bar" data-action="review-date" data-id="${d.day}"
      aria-label="${displayDate(d.day)} · ${show(d.spent)}" aria-pressed="${view.reviewDay === d.day}">
      <svg viewBox="0 0 25 100" preserveAspectRatio="none" aria-hidden="true">
        <rect width="25" height="100" rx="6" class="rail"/>
        <rect width="25" y="${100-height}" height="${height}" rx="${Math.min(6,height/2)}"/></svg>
        <small>${day}</small></button>`;
  }).join('')}</div>`;
  const selected = values.find(d => d.day === view.reviewDay);
  const query = (from, to, category = '') => JSON.stringify([from,to,category]);
  const detail = !s.privacy && selected ? button(`<span>${displayDate(selected.day)} · ${selected.count} expense${selected.count === 1 ? '' : 's'}</span><b>${show(selected.spent)} ${glyph('right',16)}</b>`,
    'review-activity', 'review-detail', query(selected.day,selected.day)) : '';
  const ranked = r.ranked.map(([category, value], i) => button(
    `<span class="rank-line"><b>${e(category)}</b><span>${show(value)} ${glyph('right',16)}</span></span>
    ${s.privacy ? '' : `<progress class="rank-bar colour-${i%4}" max="${r.spent || 1}" value="${value}"></progress>`}`,
    'review-activity','rank-item',query(r.start,end,category))).join('');
  const period = `<div class="segmented" role="group" aria-label="Period">${[7,30].map(n =>
    `<button type="button" aria-pressed="${days===n}" data-action="review-days" data-id="${n}">${n} days</button>`).join('')}</div>`;
  const comparison = s.privacy ? '' : r.previous || r.spent
    ? `${signed(s,diff)} against the previous ${days} days` : 'No expenses recorded in either period';
  const skip = n => {
    const to = shiftDay(end,n);
    return button(glyph(n < 0 ? 'left' : 'right'), 'review-end','bare',to > today() ? today() : to, n < 0 ? 'Previous period' : 'Next period');
  };
  const nav = `<div class="review-nav">${r.start > '1900-02-01' ? skip(-days) : '<span></span>'}
    <b>${bounds(r.start,end)}</b>${end < today() ? skip(days) : '<span></span>'}</div>`;
  const tip = s.privacy || !r.ranked.length ? '' : `<aside class="insight">${glyph('chart')}
    <p>${e(r.ranked[0][0])} was your largest category at ${Math.round(100*r.ranked[0][1]/r.spent)}% of spending.
    You recorded no expenses on ${r.noSpend} of ${days} days.</p></aside>`;
  const scroll = selected && previous ? previous.scrollLeft : null;
  $('main').innerHTML = page('Review', 'Explore your spending over time.', end === today() ? '' : button('Today','review-end','secondary',today()),
    insightTabs('review') + `<div class="dashboard"><div class="stack">
      <section class="card review-card">${nav}<div class="row"><h2>Spent</h2>${period}</div>
      <div class="review-number">${show(r.spent)}</div><p class="hint">${comparison}</p>${graph}${detail}
      ${s.privacy ? '' : '<p class="hint">Tap a bar for daily spending. Comparisons use your recorded entries.</p>'}</section>
      ${card('Money in and out', `<div class="stat-grid">${stat('Wages',show(r.wages))}${stat('Other income',show(r.other))}
        ${stat('Outgoings',show(r.spent))}${stat('Net flow',signed(s,r.retained))}</div>${row('Reimbursements',show(r.reimbursements),'Included in net flow only')}`,
        button('See expenses','review-activity','text-button',query(r.start,end)))}
    </div><div class="stack">${card('By category',ranked || empty('No recorded expenses in this period.'))}${tip}${scoreCard(s)}
      ${s.privacy ? '' : card('Pay history', wagePattern(s) || empty('Log wages on Payday to see your pattern.'),
        button('Payday','payday','text-button'))}</div></div>`);
  const chart = document.querySelector('.days-30');
  if (chart) chart.scrollLeft = scroll ?? chart.scrollWidth;
}
