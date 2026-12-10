import { format, euros, ACCOUNTS, keys } from './finance.js';

export const $ = id => document.getElementById(id);
export const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const amount = (state, value) => state.privacy ? '€••••' : format.format(value / 100);
export const signed = (state, value) => (value > 0 && !state.privacy ? '+' : '') + amount(state, value);
const dateFormat = new Intl.DateTimeFormat('en-IE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('en-IE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const displayDate = date => dateFormat.format(new Date(date.slice(0, 10) + 'T12:00Z'));
export const displayMonth = month => monthFormat.format(new Date(month + '-01T12:00Z'));
export const labelAccount = key => ACCOUNTS[key]?.[0] || 'Outstanding debt';
export const button = (label, action, style = 'secondary', id = '') =>
  `<button type="button" class="${style}" data-action="${action}" data-id="${escape(id)}">${label}</button>`;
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
export const dateField = (label, name, value = '', extra = '') =>
  field(label, name, value, `type="date" min="1900-01-01" ${extra}`);
export const stat = (label, value, detail = '') =>
  `<div class="stat"><small>${label}</small><strong>${value}</strong>${detail ? `<small>${detail}</small>` : ''}</div>`;

export function chart(canvas, range, data, selected, report, hidden) {
  function draw(index) {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    if (canvas.width !== Math.round(width * devicePixelRatio) || canvas.height !== Math.round(height * devicePixelRatio)) {
      canvas.width = Math.round(width * devicePixelRatio);
      canvas.height = Math.round(height * devicePixelRatio);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    report(data[index]);
    if (hidden) return;
    ctx.strokeStyle = '#ffffff22';
    for (const y of [16, height / 2, height - 15]) {
      ctx.beginPath(); ctx.moveTo(6, y); ctx.lineTo(width - 6, y); ctx.stroke();
    }
    const amounts = data.map(point => point.amount);
    const min = Math.min(...amounts), max = Math.max(...amounts);
    const points = amounts.map((n, i) => [
      data.length === 1 ? width / 2 : 8 + i * (width - 16) / (data.length - 1),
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
      gradient.addColorStop(0, '#a9e3b14d'); gradient.addColorStop(1, '#a9e3b100');
      ctx.fillStyle = gradient; ctx.fill();
    }
    drawLine(); ctx.strokeStyle = '#a9e3b1'; ctx.lineWidth = 2.5; ctx.stroke();
    const [x, y] = points[index];
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, height - 8);
    ctx.strokeStyle = '#a9e3b15b'; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fillStyle = '#d7f6d8'; ctx.fill();
  }
  range.max = data.length - 1;
  range.value = selected;
  range.addEventListener('input', () => draw(Number(range.value)));
  canvas.addEventListener('click', event => {
    range.value = Math.max(0, Math.min(data.length - 1,
      Math.round(event.offsetX / canvas.clientWidth * (data.length - 1))));
    draw(Number(range.value));
  });
  const observer = new ResizeObserver(() => draw(Number(range.value)));
  observer.observe(canvas);
  draw(selected);
  return () => observer.disconnect();
}
