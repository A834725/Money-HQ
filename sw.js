// BEGIN GENERATED SHELL
const REVISION = 'fdea230f0352c4b9';
const FILES = {
  './index.html': 'sha256-x8xCldBugc44NRxHVQntieiYnW51Rtb6p6eKW3o8fKk=',
  './styles.css': 'sha256-9ZZOBnjbqDnkmdt7wPDWkBjdnf1fCYZpcTFCIabF2yw=',
  './manifest.webmanifest': 'sha256-LKaeY1IWh14CHfrFCDr+aR05MMWWYWdleIZ9KeE4N9U=',
  './icon-192.png': 'sha256-pF098QHx2tUnOsFPCznbzMjjvvfLfiE1gQBrxWntmq0=',
  './icon-512.png': 'sha256-RLUSGA4VVvXuR2XhEcXLpMDnyALQ1tdo7EYDs8MR/b4=',
  './js/app.js': 'sha256-QhPfGE9wZIMUe8Qh7UrIfdd8CrSvH+rFtD5TXitiReI=',
  './js/finance.js': 'sha256-BfY4lMtShD+OJIdUVNZxLEBDUl+MLaOCy39ZnOtDPng=',
  './js/storage.js': 'sha256-6CgYmp/yzaoa9Wz58DQ9fEch2Bshv3n9KJX0uIl1TWM=',
  './js/ui.js': 'sha256-mXAm1dtt7OlWOS+rTpDbzkZHM9na9QxTLsgBFxBJhmA=',
  './js/views.js': 'sha256-IcpUXUah0MrOGqlGr3hrxbX6YexhYRCd53IiuIhedHE=',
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
