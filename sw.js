// BEGIN GENERATED SHELL
const REVISION = '933a1db032493f62';
const FILES = {
  './index.html': 'sha256-i0YFdznc1ii1KJWvblWNdJt/8VYPF7RW8Ugt76OZjXI=',
  './styles.css': 'sha256-K6KjIuiyYBZEkWKVXzN+3475fIPEdi9Zprk0cIfp8Wg=',
  './manifest.webmanifest': 'sha256-LKaeY1IWh14CHfrFCDr+aR05MMWWYWdleIZ9KeE4N9U=',
  './icon-192.png': 'sha256-+k99wF/cI+I9rLnlsVusfVzbMXQqVhkwD8ZAiidNvyk=',
  './icon-512.png': 'sha256-sC8qGfAmPirZ9F79WOecFp55jecoGnO0YH7jWl68UDU=',
  './js/app.js': 'sha256-T33Pn4EesjlAHAspmv3+VMXRBx4htlU0qf+93yNl8hQ=',
  './js/finance.js': 'sha256-fyvdSu+1cFPNvHHPSjHWsGdCH/2MAOVLrmhlW8T52nM=',
  './js/storage.js': 'sha256-oxiHFsemCUKXx27hkPHmrRTmFepgLNw+dp2E+0DzBKs=',
  './js/ui.js': 'sha256-6RrLJumi3lbgW43oJHAunVTakSSEXomKh+ESXp1o+2w=',
  './js/views.js': 'sha256-hIhKUnAHgqqehk6E+aBJb5ATGBllZF3WPDvVCoTKnXQ=',
  './js/dashboard.js': 'sha256-gXh58wKacl5rQmbR2QTra474wtMK39DTZ0pHfw32S4k=',
  './js/reports.js': 'sha256-6vMXHf0mrDh3kN0rPcXbznYOcIwV4+VG1u9UfrgYy0s=',
  './js/statement.js': 'sha256-hM5fatqf1QPHvndyVnrLqh4cZHGBKZtBElBDbfMJ0aQ=',
  './js/tools.js': 'sha256-aG/uDh9UDtTDEwSoeNvBskUaHVQl8+p+pmeSYet4mIo=',
  './js/cycle.js': 'sha256-lQjhpHT8/gdlYplmd8ckm2hMyeInK6kSBlVtSzyMr3I=',
  './js/review.js': 'sha256-T/FYmKyBKw0PKSaKcbdGlFe0Bc8s8/9jN47GTqk/vcQ=',
  './js/payments.js': 'sha256-URKKtKBoAXk/tdY1VA8ZmuBXuWeZZ18knYrSNgpzfdw=',
  './js/checks.js': 'sha256-mapUSMxJIUSWJoPSJmCYdfkJz1yfkrsJhMcIctpvUxQ=',
  './js/events.js': 'sha256-Uep/281NEUjJC0prAPQieY6i4Din+3pRDL8LHtYhSyo=',
  './js/insights.js': 'sha256-AyNE+T/SvFhgl+csFKCweWPIq5M5b3MPMw/uh8obCS4=',
  './js/backup.js': 'sha256-Hzz8XsodYarhHP0ZJnr7BefHEbpjf+po2vHgfvH8hd8=',
  './v4.css': 'sha256-WeEdFH/sZYxTY3AH/Mb+g3/vSWfH4Ly92sXP3+RTuAk=',
};
// END GENERATED SHELL

const BASE = self.registration.scope;
const PREFIX = 'money-hq-shell:' + BASE + ':';
const CACHE = PREFIX + REVISION;
const INDEX = new URL('./index.html', BASE).href;
const shell = new Map(Object.entries(FILES).map(([path, integrity]) => [new URL(path, BASE).href, integrity]));

const verified = url => new Request(url, { integrity: shell.get(url), cache: 'reload', redirect: 'error' });

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([...shell.keys()].map(verified))));
});
async function cleanOldCaches() {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key !== CACHE && key.startsWith(PREFIX)).map(key => caches.delete(key)));
  if (!keys.includes('money-hq-v1')) return;
  const legacy = await caches.open('money-hq-v1');
  for (const path of ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png']) {
    await legacy.delete(new URL(path, BASE).href);
  }
  if (!(await legacy.keys()).length) await caches.delete('money-hq-v1');
}
self.addEventListener('activate', event => event.waitUntil(cleanOldCaches().catch(error => {
  console.warn('Old Money HQ caches could not be retired:', error);
})));
async function serve(asset) {
  let cache;
  try {
    cache = await caches.open(CACHE);
    const cached = await cache.match(asset);
    if (cached) return cached;
  } catch {
    // When storage is unavailable, still allow a verified online response.
  }
  const response = await fetch(verified(asset));
  if (cache && response.ok) {
    try { await cache.put(asset, response.clone()); }
    catch { /* The online response still works when storage is full. */ }
  }
  return response;
}
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(BASE)) return;
  const url = new URL(request.url);
  const path = url.origin + url.pathname;
  const asset = request.mode === 'navigate' && (path === BASE || path === INDEX) ? INDEX : path;
  if (shell.has(asset)) event.respondWith(serve(asset));
});
