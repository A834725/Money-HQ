import { sources, transactionDay, availableForGoal } from './finance.js';
import { button, amount, displayDate, escape as e, empty, labelAccount } from './ui.js';

// These are prompts to review a label. A match never changes a ledger entry.
export function labelHint(t) {
  if (t.type === 'income' && !t.portfolioResult && (!t.source || t.source === 'other')) {
    if (/\b(paid (?:me )?back|reimburs\w*|repay\w*|payback|split bill)\b/i.test(t.note)) return 'reimbursement';
    if (/\b(gifts?|present|birthday money)\b/i.test(t.note)) return 'gift';
  }
  if (t.type === 'expense' && /^other$/i.test(t.category) &&
    /\b(bets?|betting|bookies?|ladbrokes|paddy power|bet365|boylesports|sportsbook)\b/i.test(t.note)) return 'Betting';
  return '';
}

export function similarKey(t) {
  if (!['expense','income','pay','transfer'].includes(t.type)) return null;
  return JSON.stringify([transactionDay(t), t.type, t.account, t.to, t.amount]);
}
export function findChecks(s) {
  const groups = new Map(), suggestions = [];
  for (const t of s.transactions) {
    const key = similarKey(t);
    if (key) {
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(t);
    }
    const label = labelHint(t);
    if (label) suggestions.push({ id:t.id, label, t });
  }
  const duplicates = [...groups.values()].filter(group => group.length > 1 && group.some(t => !t.checked));
  return { suggestions, duplicates };
}

export function applyChecks(next, edits, verified) {
  const labels = new Map(edits.map(x => [x.id,x.label]));
  const checked = new Set(verified.flatMap(group => group.map(t => t.id)));
  for (const t of next.transactions) {
    if (checked.has(t.id)) t.checked = true;
    if (!labels.has(t.id)) continue;
    const label = labels.get(t.id);
    if (label !== labelHint(t)) throw Error('This entry changed. Reopen the review.');
    if (t.type === 'income') t.source = label;
    else {
      t.category = next.categories.find(c => c.toLowerCase() === label.toLowerCase()) || label;
      if (!next.categories.includes(t.category)) next.categories.push(t.category);
    }
  }
}

export function promptChanges(before, after) {
  const ids = new Set(before.transactions.map(t => t.id));
  const keys = new Set(before.transactions.map(similarKey));
  let duplicates = 0;
  for (const t of after.transactions) {
    if (ids.has(t.id)) continue;
    const key = similarKey(t);
    if (key && keys.has(key)) duplicates++;
    keys.add(key);
  }
  if (duplicates && !confirm('An entry with the same date, amount and account already exists. Record again?')) {
    throw Error('No changes saved. Check Activity before recording again.');
  }
  for (const account of ['boi','vault']) {
    const old = availableForGoal(before,account);
    const now = availableForGoal(after,account);
    const held = after.balances[account] - now;
    if (held > 0 && now < Math.min(0,old) &&
      !confirm(`This will leave ${labelAccount(account)} short of the money set aside for goals or fuel by ${amount(before,-now)}. Record the change anyway?`)) {
      throw Error('No changes saved. Review your reservations first.');
    }
  }
}

export function checkEntries(s,displayForm,commit) {
  if (s.privacy) return displayForm('Check entries',empty('Turn off privacy mode to review transaction notes.'));
  const checks = findChecks(s);
  const suggestions = checks.suggestions.slice(0,50);
  const duplicates = checks.duplicates.slice(0,25);
  const detail = t => `${displayDate(t.date)} · ${e(t.account ? labelAccount(t.account,s) : 'Payday')} · ${amount(s,t.amount)}`;
  const labels = suggestions.map(({t,label},i) =>
    `<label class="review-check"><input type="checkbox" name="label" value="${i}"><span class="grow">
      <b>${e(t.category || sources[t.source] || 'Income')} → ${e(sources[label] || label)}</b>
      <small>${detail(t)}</small>${e(t.note)}</span></label>`).join('');
  const matches = duplicates.map((group,i) => `<div class="match-group"><b>${group.length} entries · ${detail(group[0])}</b>
    ${group.slice(0,30).map(t => `<div class="row"><span class="grow">${e(t.note || t.category || t.type)}</span>
      ${button('Edit','transaction','text-button',t.id)}</div>`).join('')}
    ${group.length <= 30 ? `<label class="check"><input type="checkbox" name="verified" value="${i}">These are separate entries</label>` : '<p class="hint">Review the full set in Activity.</p>'}</div>`).join('');
  if (!labels && !matches) return displayForm('Check entries', empty('No label suggestions or possible duplicates to review.'));
  displayForm('Check entries',`<p class="hint">Only tick changes you recognise. Confirming labels or separate entries keeps your balances unchanged. Edit opens one entry and clears unsaved selections.</p>
    ${labels ? '<h3 class="spaced">Suggested labels</h3>' + labels : ''}
    ${matches ? '<h3 class="spaced">Possible duplicates</h3>' + matches : ''}`, data => {
    const edits = data.getAll('label').map(index => suggestions[index]);
    const verified = data.getAll('verified').map(index => duplicates[index]);
    if (!edits.length && !verified.length) throw Error('Select at least one item or close to leave everything unchanged.');
    commit(next => applyChecks(next,edits,verified), 'Review saved.');
  }, {label:'Apply selected'});
}
