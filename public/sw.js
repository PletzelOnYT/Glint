importScripts('/controller/controller.sw.js');

const CACHE_VERSION = 'glint-v30';
const STATIC_CACHE = `${CACHE_VERSION}-static`;

// Do not precache the whole browser engine during service-worker installation.
// In Colab, each request passes through a remote port proxy, and precaching the
// Scramjet WASM plus dozens of scripts can delay activation for minutes.
// Static assets are cached on first use by handleRequest() below.
const STATIC_ASSETS = new Set(['/', '/index.html']);

const AD_DOMAINS = new Set([
  'effectivegatecpm.com',
  'weirdopt.com',
  'wayfarerorthodox.com',
  'preferencenail.com',
  'kettledroopingcontinuation.com'
]);

if (navigator.userAgent.includes('Firefox')) {
  Object.defineProperty(globalThis, 'crossOriginIsolated', {
    value: true,
    writable: true
  });
}

self.addEventListener('install', (event) => {
  // Activate immediately. Large assets (including Scramjet WASM) are fetched
  // only when actually needed and cached asynchronously by the fetch handler.
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  // Take control immediately. Removing old caches is housekeeping and must
  // not delay the first usable Glint page.
  event.waitUntil(self.clients.claim());
});

let oldCacheCleanupPromise = null;

function cleanupOldCaches() {
  if (!oldCacheCleanupPromise) {
    oldCacheCleanupPromise = caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter((name) =>
            (name.startsWith('glint-') || name.startsWith('pletzelgo-')) &&
            name !== STATIC_CACHE
          )
          .map((name) => caches.delete(name))
      )
    ).catch((error) => {
      oldCacheCleanupPromise = null;
      throw error;
    });
  }
  return oldCacheCleanupPromise;
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'glint:activate') {
    event.waitUntil(self.skipWaiting());
  } else if (event.data?.type === 'glint:claim-clients') {
    event.waitUntil(self.clients.claim());
  }
});

function isStaticAsset(url) {
  return /\.(css|js|mjs|wasm|png|jpg|jpeg|gif|ico|woff2?|ttf|svg)$/i.test(url.pathname) ||
    /^\/models\/(glinter-model|queries|topics|simple-topics|topic-popularity)\.json$/.test(url.pathname) ||
    STATIC_ASSETS.has(url.pathname);
}

async function handleRequest(event) {
  const url = new URL(event.request.url);

  // MiniSearch runs as a native same-origin page. Its bundled client and API
  // must never pass through Scramjet's external-site routing.
  if (url.origin === self.location.origin &&
      (url.pathname.startsWith('/minisearch/') ||
       ['/api/config', '/api/validate-access-key', '/search/text', '/search/images',
        '/status', '/thumbnail', '/page-content', '/inference'].includes(url.pathname))) {
    return fetch(event.request);
  }

  // Model ranges and compressed assets must reach the app server unchanged.
  // Scramjet may otherwise treat .gz/.bin requests as proxied navigation.
  if (url.origin === self.location.origin && url.pathname.startsWith('/models/') &&
      event.request.method === 'GET') return fetch(event.request);

  if (
    url.origin === self.location.origin &&
    url.pathname.startsWith('/images/search-engines/')
  ) {
    const cache = await caches.open(STATIC_CACHE);
    const cached = await cache.match(event.request);
    if (cached) return cached;

    const response = await fetch(event.request);
    if (response.ok) event.waitUntil(cache.put(event.request, response.clone()));
    return response;
  }

  if (
    AD_DOMAINS.has(url.hostname) ||
    [...AD_DOMAINS].some((domain) => url.hostname.includes(domain))
  ) {
    return fetch(event.request);
  }

  if (
    event.request.url.includes('favicon.ico') ||
    event.request.url.includes('apple-touch-icon') ||
    event.request.destination === 'favicon'
  ) {
    try {
      if ($scramjetController.shouldRoute(event)) {
        const response = await $scramjetController.route(event);
        if (
          response.ok &&
          response.headers.get('content-type')?.startsWith('image/')
        ) {
          return response;
        }
      }

      const directResponse = await fetch(event.request);
      if (
        directResponse.ok &&
        directResponse.headers.get('content-type')?.startsWith('image/')
      ) {
        return directResponse;
      }
    } catch (error) {
      console.warn('Favicon request failed:', error);
    }

    return new Response(null, { status: 404 });
  }

  if ($scramjetController.shouldRoute(event)) {
    return $scramjetController.route(event);
  }

  if (isStaticAsset(url) && event.request.method === 'GET') {
    const cache = await caches.open(STATIC_CACHE);
    const cached = await cache.match(event.request);

    if (cached) {
      return cached;
    }

    const response = await fetch(event.request);
    if (response.ok) {
      event.waitUntil(cache.put(event.request, response.clone()));
    }
    return response;
  }

  return fetch(event.request);
}

self.addEventListener('fetch', (event) => {
  // Clean up an old version in the background without holding up this request.
  event.waitUntil(cleanupOldCaches().catch((error) => {
    console.debug('Deferred Glint cache cleanup failed:', error);
  }));
  event.respondWith(handleRequest(event));
});
