// Ledger service worker: keeps the app's own files on the phone so it opens offline.
// The page is served from the cache at once and refreshed from the network in the background (stale-while-revalidate),
// so a launch never waits on the network; a newer copy takes effect on the next launch. With nothing cached yet it
// waits for the network. Data requests to the sheet are never cached here.
// When the refresh stores a page that differs from the one it had, the worker notes the time under './__changed' (in this app's cache)
// and tells every open window ({type:'update'}); the page shows a quiet "Update ready" toast with a Reload button and never reloads by itself.
// An app that was suspended can miss that message, so the page also asks on every return to the foreground ({type:'check'}): the worker
// fetches the page again, compares, and answers with the time of the last change; the page shows the toast only if that is later than its own start.
const CACHE = 'ledger-v2.0.1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
  './fonts/inter-latin-400-normal.woff2', './fonts/inter-latin-500-normal.woff2', './fonts/inter-latin-600-normal.woff2', './fonts/inter-latin-700-normal.woff2',
  './fonts/space-grotesk-latin-700-normal.woff2'];

self.addEventListener('install', e => {
  // cache: 'reload' skips the browser's HTTP cache, which GitHub Pages lets hold files for 10 minutes
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  // Delete only this app's old caches: the other apps on this site keep theirs.
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('ledger-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const MARK = './__changed';
/** Fetch the page afresh and store it. When it differs from the stored copy, note the time and tell every open window. Resolves to the response, or null offline. */
async function refreshPage(cache, path) {
  try {
    const res = await fetch(path, { cache: 'no-store' });
    if (!res.ok) return res;
    const old = await cache.match('./index.html');
    const changed = old ? (await old.clone().text()) !== (await res.clone().text()) : false;
    await cache.put('./index.html', res.clone());
    if (changed) {
      await cache.put(MARK, new Response(String(Date.now())));
      (await self.clients.matchAll({ type: 'window' })).forEach(c => c.postMessage({ type: 'update', at: Date.now() }));
    }
    return res;
  } catch (e) { return null; }
}

self.addEventListener('message', e => {
  if (!e.data || e.data.type !== 'check') return;
  const from = e.source;
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await refreshPage(cache, new URL('./index.html', self.location).pathname);
    const m = await cache.match(MARK), at = m ? Number(await m.text()) : 0;
    if (at && from) from.postMessage({ type: 'update', at });
  })());
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    // Cached page first; the refresh below keeps the worker alive until the new copy is stored.
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match('./index.html');
      const net = refreshPage(cache, url.pathname);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || new Response('Offline', { status: 503 });
    })());
    return;
  }
  // Icons and manifest: cached copy first, refreshed in the background.
  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(e.request);
    const net = fetch(e.request, { cache: 'no-store' }).then(res => { if (res.ok) cache.put(e.request, res.clone()); return res; }).catch(() => null);
    return hit || (await net) || new Response('Offline', { status: 503 });
  }));
});
