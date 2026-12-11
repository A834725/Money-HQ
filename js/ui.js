import { format, euros, ACCOUNTS, keys } from './finance.js';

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
export const labelAccount = key => ACCOUNTS[key]?.[0] || 'Outstanding debt';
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
export const accountOptions = keys.map(k => [k, labelAccount(k)]);
export const grid = content => `<div class="grid">${content}</div>`;
export const euroField = (label, name, value = '', extra = '') =>
  field(label, name, value === '' ? '' : euros(value), `inputmode="decimal" maxlength="15" required ${extra}`);
export const signedEuroField = (label, name, value = '') =>
  `<div class="signed-field">${euroField(label, name, value)}
  <button type="button" class="secondary" data-action="toggle-sign" data-id="${name}" aria-label="Change sign for ${label}">±</button></div>`;
export const dateField = (label, name, value = '', extra = '') =>
  field(label, name, value, `type="date" min="1900-01-01" ${extra}`);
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
    ctx.strokeStyle = '#ffffff24';
    for (const y of [16, height / 2, height - 15]) {
      ctx.beginPath(); ctx.moveTo(6, y); ctx.lineTo(width - 6, y); ctx.stroke();
    }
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
    ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fillStyle = '#f6fffe'; ctx.fill();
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
