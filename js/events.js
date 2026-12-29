import { eventTotals, spendingPlan, today, uid } from './finance.js';
import { $, amount as money, escape as e, displayDate, row, card, button, progress, empty, page,
  planTabs, field, grid, euroField, dateField, select } from './ui.js';

export function eventField(s, id = '') {
  return s.events.length ? select('Event (optional)', 'eventId', [['','No event'],
    ...s.events.map(x => [x.id,x.name + ' · ' + displayDate(x.start)])], id) : '';
}

export function events(s) {
  const date = today();
  const plan = spendingPlan(s,date);
  const items = eventTotals(s,date).sort((a,b) => (a.end < date) - (b.end < date) || a.start.localeCompare(b.start));
  const content = items.map(x => {
    const status = x.end < date ? 'Ended' : x.start > date ? 'Upcoming' : 'In progress';
    const detail = displayDate(x.start) + (x.end === x.start ? '' : ' – ' + displayDate(x.end));
    const included = plan.events.some(event => event.id === x.id);
    const count = s.transactions.filter(t => t.eventId === x.id).length;
    return card(e(x.name), `<p class="hint">${status} · ${detail}</p>
      ${row('Spent',money(s,x.spent),money(s,x.limit) + ' budget')}
      ${s.privacy ? '' : progress(100*x.spent/x.limit,'Budget used')}
      ${row(x.spent > x.limit ? 'Over budget' : 'Unused',money(s,Math.abs(x.limit-x.spent)),
        included ? 'Unused budget protected in Revolut' : 'Outside the current spending plan')}
      <div class="actions spaced">${x.start <= date ? button('Log expense','event-purchase','primary',x.id) : ''}
      ${button('Expenses · ' + count,'event-list','secondary',x.id)}</div>`,button('Edit','event','text-button',x.id));
  }).join('');
  $('main').innerHTML = page('Events','Budget for a day out or a weekend away.',button('+ New event','event','primary'),
    planTabs('events') + `<div class="dashboard"><div class="stack">${content || card('Your plans',empty('Set a limit for an event. Tag its purchases as you go.'))}</div>
    <div class="stack">${card('Until payday',row('Set aside',money(s,plan.eventReserve),'Through ' + displayDate(plan.end)) +
      '<p class="hint spaced">When an event overlaps your spending plan, Money HQ protects its remaining budget in Revolut. Each tagged purchase uses that budget once. Unused money is released after the event. Fuel, goal purchases and bills stay separate.</p>',
      button('Edit plan','safe','text-button'))}</div></div>`);
}

export function eventActions({ getState, view, navigate, commit, displayForm, positive }) {
  function edit(id) {
    const s = getState(), old = s.events.find(x => x.id === id);
    displayForm(old ? 'Edit event' : 'New event', `<div class="stack">
      ${field('Event name','name',old?.name || '','required maxlength="80" placeholder="Weekend away"')}
      ${euroField('Revolut budget (€)','limit',old?.limit ?? '')}
      ${grid(dateField('Start','start',old?.start || today(),'required')+dateField('End','end',old?.end || today(),'required'))}
      <p class="hint">Only tagged Revolut expenses count towards this limit. Deleting the event keeps those purchases.</p></div>`,
      data => commit(next => {
        const name = data.get('name').trim(), start = data.get('start'), end = data.get('end');
        if (!name || start > end) throw Error('Enter a name and choose an end on or after the start.');
        const event = {id:old?.id || uid(),name,start,end,limit:positive(data.get('limit'))};
        next.events = [...next.events.filter(x => x.id !== id),event];
      }, 'Event saved.'), {remove: old ? () => commit(next => {
        next.events = next.events.filter(x => x.id !== id);
        for (const t of next.transactions) if (t.eventId === id) delete t.eventId;
      }, 'Event removed.') : undefined});
    if (!old) $('form').elements.start.oninput = () => {
      const {start,end} = $('form').elements;
      if (end.value < start.value) end.value = start.value;
    };
  }
  return {
    event:edit,
    'event-list': id => {
      const x = getState().events.find(item => item.id === id);
      view.filters = {search:'',account:'revolut',from:x.start,to:x.end,eventId:id};
      view.activityLimit = 50;
      navigate('activity');
    },
  };
}
