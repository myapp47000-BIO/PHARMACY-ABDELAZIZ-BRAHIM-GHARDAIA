/* Service Worker — صيدلية عبد العزيز إبراهيم – بونورة، غرداية
 * Strategy:
 *  - App shell (HTML, manifest, config.js): network-first with cached fallback.
 *  - Same-origin static assets (CSS, JS, fonts, icons, product art): cache-first + runtime caching.
 *  - Cross-origin requests (Supabase, WhatsApp, phone links…): never intercepted.
 * Bump CACHE_VERSION whenever precached files change so clients pick up the new shell.
 */
const CACHE_VERSION = 'v1.6.9';
const CACHE_PREFIX = 'pharm-abdelaziz-';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;

const PRECACHE = [
  'index.html',
  'login.html',
  'admin.html',
  'manifest.json',
  'config.js',

  'css/base.css',
  'css/store.css',
  'css/admin.css',

  'js/store.js',
  'js/login.js',
  'js/admin.js',
  'js/account.js',
  'js/backend.js',
  'js/i18n.js',
  'js/icons.js',
  'js/pwa.js',
  'js/seed.js',
  'js/utils.js',
  'js/vendor/supabase.js',

  'assets/favicon.svg',
  'assets/logo.svg',
  'assets/icons/apple-touch-icon.png',
  'assets/icons/favicon-32.png',
  'assets/icons/favicon.ico',
  'assets/icons/icon-152.png',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon.svg',
  'assets/icons/maskable-512.png',
  'assets/patterns/mzab-light.svg',
  'assets/patterns/mzab-teal.svg',
  'assets/patterns/zellige-algerien.svg',

  'assets/fonts/ibm-plex-arabic-400.woff2',
  'assets/fonts/ibm-plex-arabic-500.woff2',
  'assets/fonts/ibm-plex-arabic-600.woff2',
  'assets/fonts/ibm-plex-arabic-700.woff2',
  'assets/fonts/ibm-plex-latin-400.woff2',
  'assets/fonts/ibm-plex-latin-500.woff2',
  'assets/fonts/ibm-plex-latin-600.woff2',
  'assets/fonts/ibm-plex-latin-700.woff2',
  'assets/fonts/readex-arabic.woff2',
  'assets/fonts/readex-latin.woff2',

  'assets/products/placeholder.svg',
  'assets/products/creme-hydratante.svg',
  'assets/products/creme-mains.svg',
  'assets/products/fer-acide-folique.svg',
  'assets/products/fluide-solaire-spf50.svg',
  'assets/products/gel-hydroalcoolique.svg',
  'assets/products/gel-lavant.svg',
  'assets/products/gel-nettoyant-purifiant.svg',
  'assets/products/glucometre.svg',
  'assets/products/huile-capillaire.svg',
  'assets/products/magnesium-b6.svg',
  'assets/products/nebuliseur-compact.svg',
  'assets/products/omega-3.svg',
  'assets/products/oxymetre-pouls.svg',
  'assets/products/pansements-impermeables.svg',
  'assets/products/serum-physiologique.svg',
  'assets/products/tensiometre-electronique.svg',
  'assets/products/thermometre-digital.svg',
  'assets/products/trousse-premiers-secours.svg',
  'assets/products/vitamine-c-1000.svg',
  'assets/products/vitamine-d3.svg',

  'assets/screenshots/home-wide.png',
  'assets/screenshots/home-narrow.png',
  'assets/screenshots/verify-wide.png',
  'assets/screenshots/catalog-narrow.png',
];

const scopeUrl = () => self.registration.scope;
const toUrl = (path) => new URL(path, scopeUrl()).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Fetch each entry independently so one missing optional file never blocks installation.
    await Promise.all(PRECACHE.map(async (path) => {
      const url = toUrl(path);
      try {
        const response = await fetch(new Request(url, { cache: 'reload' }));
        if (response && response.ok) await cache.put(url, response);
      } catch (err) {
        // Offline or missing file: keep installing with whatever is available.
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
  if (event.data === 'CLEAR_RUNTIME_CACHE') {
    event.waitUntil(caches.delete(CACHE_NAME).then(() => caches.open(CACHE_NAME)).then(() => undefined));
  }
});

async function networkFirst(request, { fallbackPath } = {}) {
  const url = new URL(request.url);
  const cacheKey = toUrl(url.pathname);
  const cache = await caches.open(CACHE_NAME);

  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) {
      // Store HTML/config under their clean path so query strings do not bloat the cache.
      cache.put(cacheKey, fresh.clone()).catch(() => {});
    }
    return fresh;
  } catch (err) {
    const cached = (await cache.match(request, { ignoreSearch: true })) || (await cache.match(cacheKey));
    if (cached) return cached;
    if (fallbackPath) {
      const fallback = await cache.match(toUrl(fallbackPath));
      if (fallback) return fallback;
    }
    return new Response(
      '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>غير متصل</title><body style="font-family:Tahoma,sans-serif;background:#F8FAFC;color:#0F172A;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:24px"><div><h1 style="color:#0F766E">أنتم غير متصلين بالإنترنت</h1><p>تعذّر تحميل الصفحة من الذاكرة المؤقتة. أعد المحاولة بعد عودة الاتصال.</p></div></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    );
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok && fresh.type === 'basic') {
      cache.put(request, fresh.clone()).catch(() => {});
    }
    return fresh;
  } catch (err) {
    const loose = await cache.match(request, { ignoreSearch: true });
    if (loose) return loose;
    if (request.destination === 'image') {
      const placeholder = await cache.match(toUrl('assets/products/placeholder.svg'));
      if (placeholder) return placeholder;
    }
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Only same-origin static assets are handled here; Supabase & external links go straight to the network.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;
  if (request.headers.has('range')) return;

  const isHtml = request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html');
  if (isHtml) {
    const fallbackPath = url.pathname.endsWith('/admin.html')
      ? 'admin.html'
      : url.pathname.endsWith('/login.html')
        ? 'login.html'
        : 'index.html';
    event.respondWith(networkFirst(request, { fallbackPath }));
    return;
  }

  if (url.pathname.endsWith('/config.js') || url.pathname.endsWith('/manifest.json')) {
    event.respondWith(networkFirst(request));
    return;
  }

  event.respondWith(cacheFirst(request));
});
