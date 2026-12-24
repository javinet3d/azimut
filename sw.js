const CACHE_NAME = 'azimut-sol-luna-v2.1.0';
const ESSENTIAL_ASSETS = ['./index.html', './manifest.json'];
const OPTIONAL_ASSETS = ['./icon-192.png', './icon-512.png', './icon-maskable-512.png'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    for (const url of ESSENTIAL_ASSETS) await cache.add(new Request(url, { cache: 'reload' }));
    const indexRes = await cache.match('./index.html');
    if (indexRes) await cache.put('./', indexRes.clone());
    for (const url of OPTIONAL_ASSETS) await cache.add(new Request(url, { cache: 'reload' })).catch(() => {});
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const newCache = await caches.open(CACHE_NAME);
    if (await newCache.match('./index.html')) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
    }
    await self.clients.claim();
  })());
});

function shouldSkipIntercept(url) {
  const h = url.hostname;
  if (h.includes('firestore.googleapis.com') || h.includes('identitytoolkit.googleapis.com') ||
      h.includes('securetoken.googleapis.com') || h.includes('generativelanguage.googleapis.com') ||
      h.includes('firebaseio.com') || h.includes('firebaseapp.com') || h.includes('overpass-api.de')) return true;
  if (h.includes('googleapis.com') && !h.includes('fonts.googleapis.com')) return true;
  return url.origin !== self.location.origin && !h.includes('gstatic.com') && !h.includes('fonts.googleapis.com');
}

async function sanitizeRedirected(res) {
  if (!res || !res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (shouldSkipIntercept(new URL(req.url))) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = (await cache.match('./index.html', { ignoreSearch: true })) || (await cache.match('./', { ignoreSearch: true })) || (await cache.match('index.html', { ignoreSearch: true }));
      const refresh = fetch(req).then(async (r) => {
        if (r && r.status === 200 && !r.redirected) { await cache.put('./index.html', r.clone()); await cache.put('./', r.clone()); }
        return r;
      }).catch(() => null);
      if (cached) { event.waitUntil(refresh); return sanitizeRedirected(cached); }
      const net = await refresh;
      return net ? sanitizeRedirected(net) : new Response('Sin conexión y sin copia en caché.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req, { ignoreSearch: true });
    const refresh = fetch(req).then(async (r) => { if (r && r.status === 200 && !r.redirected) await cache.put(req, r.clone()); return r; }).catch(() => null);
    if (cached) { event.waitUntil(refresh); return cached; }
    return (await refresh) || new Response('Recurso no disponible offline.', { status: 504 });
  })());
});
