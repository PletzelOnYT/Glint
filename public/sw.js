importScripts('/controller/controller.sw.js');

const CACHE_VERSION = 'glint-v29';
const STATIC_CACHE = `${CACHE_VERSION}-static`;

const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/css/styles.css',
  '/css/settings.css',
  '/images/logo.png',
  '/images/favicon.png',
  '/images/search-engines/google.ico',
  '/images/search-engines/bing.ico',
  '/images/search-engines/duckduckgo.ico',
  '/images/search-engines/yahoo.ico',
  '/images/search-engines/brave.svg',
  '/images/search-engines/startpage.png',
  '/images/search-engines/ecosia.ico',
  '/js/main.js',
  '/js/settings/search-engines.js',
  '/js/settings/settings.js',
  '/js/search.js',
  '/js/search-suggestions.js',
  '/js/minisearch-integration.js',
  '/js/suggestion-guardrails.js',
  '/js/search-suggestions-worker.js',
  '/js/options.js',
  '/js/utils/url-utils.js',
  '/js/utils/favicon.js',
  '/js/utils/proxy-frames.js',
  '/js/tabs/tab-history.js',
  '/js/tabs/tab-storage.js',
  '/js/tabs/tab-dragging.js',
  '/js/tabs/tab-management.js',
  '/js/navigation/navigation.js',
  '/scram/scramjet.js',
  '/scram/scramjet.wasm',
  '/controller/controller.api.js',
  '/controller/controller.inject.js',
  '/controller/controller.sw.js',
  '/epoxy/index.mjs'
];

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
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches.keys().then((cacheNames) => Promise.all(
        cacheNames
          .filter((name) => name !== STATIC_CACHE)
          .map((name) => caches.delete(name))
      ))
    ])
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'glint:activate') {
    event.waitUntil(self.skipWaiting());
  } else if (event.data?.type === 'glint:claim-clients') {
    event.waitUntil(self.clients.claim());
  }
});

function isStaticAsset(url) {
  return /\.(css|js|mjs|png|jpg|jpeg|gif|ico|woff2?|ttf|svg)$/i.test(url.pathname) ||
    /^\/models\/(glinter-model|queries|topics|simple-topics|topic-popularity)\.json$/.test(url.pathname) ||
    STATIC_ASSETS.includes(url.pathname);
}

async function handleRequest(event) {
  const url = new URL(event.request.url);

  // Development tools are gated by the server. Never serve a stale cached
  // bundle after a deployment switches back to production mode.
  if (url.origin === self.location.origin &&
      (url.pathname === '/devtools/eruda.js' || url.pathname === '/api/devtools-config')) {
    return fetch(event.request);
  }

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
  event.respondWith(handleRequest(event));
});
