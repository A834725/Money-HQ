// BEGIN GENERATED SHELL
const REVISION = '86395f9a8ab9a2d1';
const FILES = {
  './index.html': 'sha256-eJ2iQUTkAk4PU03/rXAdNR7V7T7sRk6bMS1LfZEqstY=',
  './styles.css': 'sha256-K6KjIuiyYBZEkWKVXzN+3475fIPEdi9Zprk0cIfp8Wg=',
  './manifest.webmanifest': 'sha256-LKaeY1IWh14CHfrFCDr+aR05MMWWYWdleIZ9KeE4N9U=',
  './icon-192.png': 'sha256-+k99wF/cI+I9rLnlsVusfVzbMXQqVhkwD8ZAiidNvyk=',
  './icon-512.png': 'sha256-sC8qGfAmPirZ9F79WOecFp55jecoGnO0YH7jWl68UDU=',
  './js/app.js': 'sha256-5kQZKrOdyJ4U33hIe3VjZ+nxNSZp4DcKDMadMGvF734=',
  './js/finance.js': 'sha256-dfYPfbyMUxm0Kini3B5EgowxhMwzvhvR6RE89lHHd+0=',
  './js/storage.js': 'sha256-uuOUE/nTWi2wZb0gEKe2qYCgOW21EmVmkn7gB0KcPS4=',
  './js/ui.js': 'sha256-SNgdxbP5cUC760Yb+3bbVAFTwuFPYO0juvFDymSg28w=',
  './js/views.js': 'sha256-8kyfQT82+KcqKU+JMC9jBrPDI9CyNQFavp6669K59m8=',
  './js/dashboard.js': 'sha256-y2CmiKEnrDDUTHqnXSPUxbDmUFhvRLvvkeEwqrrao/A=',
  './js/reports.js': 'sha256-aVHnU/0EIijUyv5Oc0l6zARbw/2BjMewAKbA+0qQMTQ=',
  './js/statement.js': 'sha256-hM5fatqf1QPHvndyVnrLqh4cZHGBKZtBElBDbfMJ0aQ=',
  './js/tools.js': 'sha256-4aRaenLGyTtQbebojLJbubJKWQ0pCf3H0D32ClbJS5I=',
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
