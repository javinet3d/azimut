const CACHE_NAME = 'azimut-sol-luna-v1.0.0';
const ESSENTIAL_ASSETS = [
  './index.html',
  './manifest.json'
];
const OPTIONAL_ASSETS = [
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    for (const url of ESSENTIAL_ASSETS) {
      await cache.add(new Request(url, { cache: 'reload' }));
    }
    const indexRes = await cache.match('./index.html');
    if (indexRes) {
      await cache.put('./', indexRes.clone());
    }
    for (const url of OPTIONAL_ASSETS) {
      await cache.add(new Request(url, { cache: 'reload' })).catch(() => {});
    }
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const newCache = await caches.open(CACHE_NAME);
    const hasIndex = await newCache.match('./index.html');
    if (hasIndex) {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      );
    }
    await self.clients.claim();
  })());
});

function shouldSkipIntercept(url) {
  const host = url.hostname;
  if (
    host.includes('firestore.googleapis.com') ||
    host.includes('identitytoolkit.googleapis.com') ||
    host.includes('securetoken.googleapis.com') ||
    host.includes('generativelanguage.googleapis.com') ||
    host.includes('firebaseio.com') ||
    host.includes('firebaseapp.com')
  ) {
    return true;
  }
  if (host.includes('googleapis.com') && !host.includes('fonts.googleapis.com')) {
    return true;
  }
  // No interceptar teselas externas ni orígenes ajenos salvo gstatic/fuentes
  const sameOrigin = url.origin === self.location.origin;
  const allowedRemote = host.includes('gstatic.com') || host.includes('fonts.googleapis.com');
  return !sameOrigin && !allowedRemote;
}

async function sanitizeRedirected(res) {
  if (!res || !res.redirected) return res;
  const body = await res.blob();
  return new Response(body, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (shouldSkipIntercept(url)) return;

  // Navegación: offline-first estricto
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached =
        (await cache.match('./index.html', { ignoreSearch: true })) ||
        (await cache.match('./', { ignoreSearch: true })) ||
        (await cache.match('index.html', { ignoreSearch: true }));

      const refreshPromise = fetch(req)
        .then(async (netRes) => {
          if (netRes && netRes.status === 200 && !netRes.redirected) {
            await cache.put('./index.html', netRes.clone());
            await cache.put('./', netRes.clone());
          }
          return netRes;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(refreshPromise);
        return sanitizeRedirected(cached);
      }

      const netRes = await refreshPromise;
      if (netRes) {
        return sanitizeRedirected(netRes);
      }
      return new Response('Sin conexión y sin copia en caché.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    })());
    return;
  }

  // Estáticos: cache-first + actualización en segundo plano
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req, { ignoreSearch: true });

    const refreshPromise = fetch(req)
      .then(async (netRes) => {
        if (netRes && netRes.status === 200 && !netRes.redirected) {
          await cache.put(req, netRes.clone());
        }
        return netRes;
      })
      .catch(() => null);

    if (cached) {
      event.waitUntil(refreshPromise);
      return cached;
    }

    const netRes = await refreshPromise;
    if (netRes) return netRes;

    return new Response('Recurso no disponible sin conexión.', {
      status: 504,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  })());
});
