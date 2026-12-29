import { format, euros, ACCOUNTS, bankKeys } from './finance.js';

export const $ = id => document.getElementById(id);
export const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export function spreadsheetText(value) {
  const cleaned = value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  return /^[\s\p{Cf}]*[=+@−＝＋＠－-]|^[\t\r\n]/u.test(cleaned) ? "'" + cleaned : cleaned;
}
export const amount = (state, value) => state.privacy ? '€••••' : format.format(value / 100);
export const signed = (state, value) => (value > 0 && !state.privacy ? '+' : '') + amount(state, value);
const dateFormat = new Intl.DateTimeFormat('en-IE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('en-IE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const displayDate = date => dateFormat.format(new Date(date.slice(0, 10) + 'T12:00Z'));
export const displayMonth = month => monthFormat.format(new Date(month + '-01T12:00Z'));
export const labelAccount = (key, state) => ACCOUNTS[key]?.[0] || state?.extras.find(x => x.id === key)?.name || 'Outstanding debt';
export const button = (label, action, style = 'secondary', id = '', aria = '') =>
  `<button type="button" class="${style}" data-action="${action}" data-id="${escape(id)}"${aria ? ` aria-label="${escape(aria)}"` : ''}>${label}</button>`;
export const card = (title, content, action = '') =>
  `<section class="card"><div class="section-head"><h2>${title}</h2>${action}</div>${content}</section>`;
export const page = (title, subtitle, action, body) =>
  `<div class="page-head"><div><h1>${title}</h1><p class="subtitle">${subtitle}</p></div>${action}</div>${body}`;
export const row = (label, value, detail = '') =>
  `<div class="row list-row"><div><b>${label}</b>${detail ? `<small>${detail}</small>` : ''}</div><div class="amount">${value}</div></div>`;
export const empty = text => `<p class="empty">${text}</p>`;
export const progress = (value, label) =>
  `<progress class="progress" max="100" value="${Math.max(0, Math.min(100, value))}" aria-label="${label}"></progress>`;
export const field = (label, name, value = '', attributes = '') =>
  `<label class="field">${label}<input name="${name}" value="${escape(value)}" ${attributes}></label>`;
export const select = (label, name, options, current, extra = '') =>
  `<label class="field">${label}<select name="${name}" ${extra}>${options.map(([key, text]) =>
    `<option value="${escape(key)}"${key === current ? ' selected' : ''}>${escape(text)}</option>`).join('')}</select></label>`;
export const accountOptions = state => bankKeys(state).map(k => [k, labelAccount(k, state)]);
export const grid = content => `<div class="grid">${content}</div>`;
export const euroField = (label, name, value = '', extra = '') =>
  field(label, name, value === '' ? '' : euros(value), `inputmode="decimal" maxlength="15" required ${extra}`);
export const signedEuroField = (label, name, value = '') =>
  `<div class="signed-field">${euroField(label, name, value)}
  <button type="button" class="secondary" data-action="toggle-sign" data-id="${name}" aria-label="Change sign for ${label}">±</button></div>`;
export const dateField = (label, name, value = '', extra = '') =>
  field(label, name, value, `type="date" ${extra.includes('min=') ? '' : 'min="1900-01-01"'} ${extra}`);
export const stat = (label, value, detail = '') =>
  `<div class="stat"><small>${label}</small><strong>${value}</strong>${detail ? `<small>${detail}</small>` : ''}</div>`;

export function chart(canvas, range, data, selected, report) {
  const relative = (p, i) => p.position ?? (data.length === 1 ? 0.5 : i / (data.length - 1));
  const amounts = data.map(point => point.amount);
  const min = Math.min(...amounts), max = Math.max(...amounts);
  const accent = getComputedStyle(canvas).getPropertyValue('--chart').trim();
  let reported;
  function draw(index) {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    if (canvas.width !== Math.round(width * devicePixelRatio) || canvas.height !== Math.round(height * devicePixelRatio)) {
      canvas.width = Math.round(width * devicePixelRatio);
      canvas.height = Math.round(height * devicePixelRatio);
    }
    if (index !== reported) {
      report(data[index]);
      reported = index;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = '#ffffff18';
    ctx.setLineDash([3, 5]);
    for (const y of [16, height / 2, height - 15]) {
      ctx.beginPath(); ctx.moveTo(6, y); ctx.lineTo(width - 6, y); ctx.stroke();
    }
    ctx.setLineDash([]);
    const points = amounts.map((n, i) => [
      8 + relative(data[i], i) * (width - 16),
      max === min ? height / 2 : height - 19 - (n - min) / (max - min) * (height - 38),
    ]);
    const drawLine = () => {
      ctx.beginPath();
      points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    };
    if (points.length > 1) {
      drawLine();
      ctx.lineTo(points.at(-1)[0], height); ctx.lineTo(points[0][0], height); ctx.closePath();
      const gradient = ctx.createLinearGradient(0, 0, 0, height);
      gradient.addColorStop(0, accent + '4d'); gradient.addColorStop(1, accent + '00');
      ctx.fillStyle = gradient; ctx.fill();
    }
    drawLine(); ctx.strokeStyle = accent; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.stroke();
    const [x, y] = points[index];
    ctx.beginPath(); ctx.moveTo(x, 6); ctx.lineTo(x, height - 8);
    ctx.strokeStyle = accent + '6b'; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fillStyle = accent; ctx.fill(); ctx.strokeStyle = '#163d33'; ctx.lineWidth = 2; ctx.stroke();
  }
  range.max = data.length - 1;
  range.value = selected;
  range.disabled = data.length <= 1;
  range.addEventListener('input', () => draw(Number(range.value)));
  function scrub(event) {
    const { left, width } = canvas.getBoundingClientRect();
    const position = (event.clientX - left - 8) / Math.max(1, width - 16);
    const nearest = data.reduce((best, point, i) =>
      Math.abs(relative(point, i) - position) < Math.abs(relative(data[best], best) - position) ? i : best, 0);
    range.value = nearest;
    draw(nearest);
  }
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    canvas.setPointerCapture(event.pointerId);
    scrub(event);
  });
  canvas.addEventListener('pointermove', event => {
    if (canvas.hasPointerCapture(event.pointerId)) scrub(event);
  });
  const observer = new ResizeObserver(() => draw(Number(range.value)));
  observer.observe(canvas);
  draw(selected);
  return () => observer.disconnect();
}

const paths = {
  overview: 'M3 10 12 3l9 7v9a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2Z',
  activity: 'M3 7h17l-4-4M21 17H4l4 4',
  plus: 'M12 5v14M5 12h14',
  target: 'M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5M12 12 21 3M17 7V3M17 7h4',
  insights: 'M4 20v-6m8 6V4m8 16V9',
  plane: 'm3 10 8-1 6-6q4-3 4 1 0 1-1 2l-5 5-1 9-2 1-2-7-5 3-2-1 3-4-4-1Z',
  shield: 'M12 2 4 5v6c0 5 4 9 8 11 4-2 8-6 8-11V5ZM8 12l3 3 5-6',
  bag: 'M4 7h16l1 14H3L4 7ZM9 10V6a3 3 0 1 1 6 0v4',
  fuel: 'M2 21h14M4 21V5q0-2 2-2h6q2 0 2 2v16M4 10h10m0 3h1q2 0 2 2v2a2 2 0 0 0 4 0V8l-4-4m4 7h-1q-2 0-2-2V6',
  wallet: 'M20 9V7H5C2 7 2 4 5 4h12v3M3 6v12q0 2 2 2h15v-4m1-5h-5a2.5 2.5 0 0 0 0 5h5Z',
  gift: 'M3 8h18v4H3ZM5 12v9h14v-9M12 8v13M12 8C1 8 5-3 12 8c7-11 11 0 0 0Z',
  bank: 'M2 9l10-6 10 6H2Zm4 3v6m6-6v6m6-6v6M3 21h18',
  card: 'M5 4h14q3 0 3 3v10q0 3-3 3H5q-3 0-3-3V7q0-3 3-3ZM2 9h20M6 15h4',
  up: 'M5 18 18 5m-10 0h10v10', down: 'M19 6 6 19m10 0H6V9',
  chart: 'M3 18l7-7 4 4 7-9M15 6h6v6',
  calendar: 'M3 5h18v16H3ZM7 3v4m10-4v4M3 10h18M8 15h1m4 0h1',
  info: 'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0Zm8 4v-5m0-3v.2',
  right: 'm9 6 6 6-6 6', left: 'm15 6-6 6 6 6',
  slider: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 0 0-4 0Zm6 10a2 2 0 1 0 4 0 2 2 0 0 0-4 0Z',
  report: 'M5 3h10l4 4v14H5ZM9 9h3m-3 4h6m-6 4h6',
  undo: 'M4 10h11a5 5 0 0 1 0 10h-4M9 5l-5 5 5 5',
};
export function glyph(name, size = 21) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name === 'home' ? 'overview' : name] || paths.wallet}"/></svg>`;
}
export function switcher(items, active) {
  return `<div class="switcher" role="group" aria-label="Sections">${items.map(([id, name]) =>
    `<button type="button" data-action="navigate" data-id="${id}" aria-pressed="${active === id}">${name}</button>`).join('')}</div>`;
}
export const planTabs = active => switcher([['goals','Goals'],['payday','Payday'],['events','Events'],['plan','Forecasts']], active);
export const insightTabs = active => switcher([['spending','Spending'],['review','Review'],['calendar','Calendar'],['reports','Reports']], active);
