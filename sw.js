const APP='detour-app-ee046e7f',CARTE='detour-carte-bd374588',FICHIERS=["./", "index.html", "style.css", "app.js", "moteur.js", "app.webmanifest", "lib/barlow-condensed-latin-600-normal.woff2", "lib/barlow-condensed-latin-700-normal.woff2", "lib/barlow-latin-500-normal.woff2", "lib/barlow-latin-600-normal.woff2", "lib/barlow-latin-700-normal.woff2", "lib/big-shoulders-display-latin-900-normal.woff2", "lib/leaflet.css", "lib/leaflet.js", "icones/180.png", "icones/192.png"];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('detour-') && k !== APP && k !== CARTE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const carte = /\/[dl]\//.test(u.pathname);
  e.respondWith((async () => {
    const c = await caches.open(carte ? CARTE : APP), ok = await c.match(e.request, { ignoreSearch: true }); if (ok) return ok;
    try { const r = await fetch(e.request); if (carte && r.ok) c.put(e.request, r.clone()).catch(() => {}); return r; }
    catch (x) { if (e.request.mode === 'navigate') { const i = await c.match('index.html'); if (i) return i; } throw x; }
  })());
});
