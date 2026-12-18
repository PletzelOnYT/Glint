importScripts('/controller/controller.sw.js');

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  event.respondWith((async () => {
    if (!$scramjetController.shouldRoute(event)) return fetch(event.request);
    const response = await $scramjetController.route(event);
    if (event.request.mode !== 'navigate') return response;
    const headers = new Headers(response.headers);
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    return new Response(response.body, {
      status: response.status, statusText: response.statusText, headers
    });
  })());
});
