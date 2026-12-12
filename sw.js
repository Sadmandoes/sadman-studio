// Sadman Studio service worker: lets the planner open without a connection.
// App files: network first (so new deploys show up straight away), cache as fallback.
// Libraries and fonts from CDNs: cache first.
const VERSION = 'ss-v2';
const THREE = 'https://cdn.jsdelivr.net/npm/three@0.170.0/';
const SHELL = [
  './', 'index.html', 'css/style.css', 'favicon.svg', 'manifest.webmanifest',
  'js/main.js', 'js/state.js', 'js/plan.js', 'js/viewfinder.js', 'js/ui.js', 'js/catalog.js', 'js/templates.js', 'js/util.js',
  'icons/icon-192.png', 'icons/apple-touch-icon.png',
];
const CDN = [THREE + 'build/three.module.js', THREE + 'examples/jsm/controls/OrbitControls.js'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await c.addAll(SHELL);
    await Promise.all(CDN.map((u) => fetch(u, { mode: 'cors' }).then((r) => r.ok && c.put(u, r)).catch(() => {})));
    self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const cdn = url.hostname === 'cdn.jsdelivr.net' || url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com');
  if (cdn) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => {
      if (r.ok || r.type === 'opaque') { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(req, cp)); }
      return r;
    })));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(fetch(req).then((r) => {
    if (r.ok) { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(req, cp)); }
    return r;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
