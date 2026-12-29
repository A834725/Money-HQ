import { validDate, today, transactionDay, cents, impact, uid, sources } from './finance.js';

// Read a comma-delimited statement locally, including bank descriptions with quoted newlines.
function rows(source) {
  const csv = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n';
  const lines = [];
  let line = [], cell = '', quoted = false, closed = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (csv[i + 1] === '"') { cell += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === ',' || c === '\n') {
      line.push(cell.trim());
      cell = '';
      closed = false;
      if (c === '\n') {
        if (line.some(Boolean)) lines.push(line);
        line = [];
      }
    } else if (closed) {
      if (c.trim()) throw Error('Unexpected text after a quoted CSV field.');
    } else if (c === '"' && !cell) quoted = true;
    else if (c === '"') throw Error('Invalid quotes in the CSV.');
    else cell += c;
    if (lines.length > 501 || line.length > 100) throw Error('Import at most 500 entries and 100 columns at a time.');
  }
  if (quoted) throw Error('Unclosed quote in the CSV.');
  return lines;
}
function bankDay(input) {
  const day = input.split(/[T ]/)[0];
  const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(day);
  return parts ? [parts[3], parts[2].padStart(2, '0'), parts[1].padStart(2, '0')].join('-') : day;
}
export function previewStatement(source, state, account, date = today()) {
  const [header, ...records] = rows(source);
  if (!records.length) throw Error('The file has no statement rows.');
  const columns = header.map(h => h.toLowerCase());
  const find = (...names) => names.map(n => columns.indexOf(n)).find(i => i >= 0);
  const day = find('completed date', 'date', 'transaction date', 'started date');
  const amount = find('amount', 'amount eur', 'amount (eur)');
  const description = find('description', 'details', 'note', 'transaction description');
  const currency = find('currency'), status = find('state', 'status'), fee = find('fee');
  if (columns.includes('bank of ireland split eur')) throw Error('Use a JSON backup to restore Money HQ. This tool is for bank statements.');
  if ([amount, day, description].includes(undefined)) throw Error('Use a CSV with Date, Description and a signed Amount in euros.');
  const seen = new Set(state.transactions.map(t => transactionDay(t) + '/' + impact(t)[account]));
  const known = new Set();
  return records.map((columns, i) => {
    const fail = reason => ({ error: 'Row ' + (i + 2) + ' · ' + reason });
    if (columns.length !== header.length) return fail('Unexpected column count');
    if (currency !== undefined && columns[currency].toUpperCase() !== 'EUR') return fail('Requires EUR');
    if (status !== undefined && !/^(completed|settled|posted|booked)$/i.test(columns[status])) return fail('Unsettled or unknown status');
    const value = bankDay(columns[day]);
    if (!validDate(value) || value > date) return fail('Invalid or future date');
    const note = columns[description];
    if (note.length > 300) return fail('Description too long');
    let signed;
    try {
      if (fee !== undefined && columns[fee] && cents(columns[fee]) !== 0) return fail('Check fee manually');
      signed = cents(columns[amount]);
    } catch { return fail('Invalid amount'); }
    if (!signed) return fail('Zero amount');
    const key = value + '/' + signed;
    const duplicate = seen.has(key) || known.has(key);
    known.add(key);
    const t = { id: uid(), date: value, note, account, amount: Math.abs(signed), type: signed < 0 ? 'expense' : 'income' };
    return { t, duplicate };
  });
}
export function importEntry(entry, choice, categories) {
  if (!entry?.t || !choice) throw Error('Review the selected row.');
  if (entry.t.type === 'expense') {
    if (!categories.includes(choice)) throw Error('Choose an expense category.');
    return { ...entry.t, category: choice };
  }
  if (!Object.hasOwn(sources, choice)) throw Error('Choose a one-off income source.');
  return { ...entry.t, source: choice };
}
