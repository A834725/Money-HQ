const BASE = self.registration.scope;
const PREFIX = 'money-hq-shell:' + BASE + ':';
const CACHE = PREFIX + '2.0.0';
const FILES = [
  './', './index.html', './styles.css', './manifest.webmanifest', './icon-192.png', './icon-512.png',
  './js/app.js', './js/finance.js', './js/storage.js', './js/ui.js', './js/views.js',
];
const INDEX = new URL('./index.html', BASE).href;
const shell = new Set(FILES.slice(1).map(path => new URL(path, BASE).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll(FILES.map(path => new Request(new URL(path, BASE), { cache: 'reload' })))));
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
self.addEventListener('activate', event => event.waitUntil(cleanOldCaches()));
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(BASE)) return;
  const url = new URL(request.url);
  const path = url.origin + url.pathname;
  const asset = request.mode === 'navigate' && (path === BASE || path === INDEX) ? INDEX : path;
  if (!shell.has(asset)) return;
  event.respondWith(caches.open(CACHE).then(cache => cache.match(asset)).then(response => response || fetch(request)));
});
