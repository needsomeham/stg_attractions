// Offline support, so the books work at trailheads with no signal.
//  - shell cache (versioned): every page, the styles and script, site art and covers. Refilled on each deploy.
//  - media cache (kept across deploys): book pictures. Their URLs carry a content hash, so a picture is
//    only fetched again when it actually changes; pictures no longer used are pruned.
//  - fonts cache (kept): Google Fonts.
const SHELL_CACHE = 'lucas-shell-__VERSION__';
const MEDIA_CACHE = 'lucas-media';
const FONT_CACHE = 'lucas-fonts';
const SHELL = __SHELL__;
const MEDIA = new Set(__MEDIA__);
const BASE = '__BASE__';
const KEEP = new Set([SHELL_CACHE, MEDIA_CACHE, FONT_CACHE]);
const PAGE_TIMEOUT = 3000;

const bare = u => { const x = new URL(u, self.location.origin); x.search = ''; return x.href; };

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL_CACHE);
    // one failed file shouldn't stop the rest from being saved
    await Promise.allSettled(SHELL.map(async u => {
      const r = await fetch(u, { cache: 'no-cache' });
      if (r.ok) await c.put(u.includes('?') ? u : bare(u), r);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('lucas-') && !KEEP.has(k)) await caches.delete(k);
    const media = await caches.open(MEDIA_CACHE);
    for (const req of await media.keys()) {
      const u = new URL(req.url);
      if (!MEDIA.has(u.pathname + u.search)) await media.delete(req);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);

  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONT_CACHE).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  if (u.origin !== self.location.origin || !u.pathname.startsWith(BASE)) return;

  if (req.mode === 'navigate') {
    // network first, but don't make a parent stare at a blank screen on one bar of signal
    const net = fetch(req);
    e.waitUntil(net.then(async r => { if (r.ok) await (await caches.open(SHELL_CACHE)).put(bare(req.url), r.clone()); }).catch(() => {}));
    e.respondWith((async () => {
      const cached = await caches.match(bare(req.url));
      if (cached) {
        const r = await Promise.race([net.catch(() => null), new Promise(res => setTimeout(() => res(null), PAGE_TIMEOUT))]);
        return r || cached;
      }
      try { return await net; } catch { return (await caches.match(bare(BASE))) || Response.error(); }
    })());
    return;
  }

  // assets: cache first (URLs are content-hashed), then network
  e.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) return hit;
    const r = await fetch(req);
    if (r.ok) {
      const name = MEDIA.has(u.pathname + u.search) ? MEDIA_CACHE : SHELL_CACHE;
      const copy = r.clone();
      e.waitUntil(caches.open(name).then(c => c.put(req, copy)));
    }
    return r;
  })());
});
