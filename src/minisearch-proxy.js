import { request as httpRequest } from 'node:http';

const routes = [
  '/api/config', '/api/validate-access-key', '/search/text', '/search/images',
  '/status', '/thumbnail', '/page-content', '/inference'
];
const hopHeaders = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
  'te', 'trailer', 'transfer-encoding', 'upgrade'
]);

// MiniSearch's SearXNG and API stay bound to a private loopback port. The
// browser sees only Glint's origin and never receives a direct backend URL.
export function registerMiniSearchProxy(fastify, env = process.env) {
  const port = Number(env.MINISEARCH_BACKEND_PORT || 7860);
  const host = env.MINISEARCH_BACKEND_HOST || '127.0.0.1';
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('MINISEARCH_BACKEND_PORT must be a valid local TCP port.');
  }
  if (!['127.0.0.1', 'localhost', 'minisearch'].includes(host)) {
    throw new Error('MINISEARCH_BACKEND_HOST must name the private MiniSearch service.');
  }

  for (const url of routes) {
    fastify.route({
      method: ['GET', 'POST', 'HEAD'],
      url,
      onRequest(request, reply) {
        reply.hijack();
        const headers = Object.fromEntries(Object.entries(request.raw.headers)
          .filter(([name]) => !hopHeaders.has(name)));
        headers.host = `${host}:${port}`;
        const upstream = httpRequest({
          hostname: host, port, method: request.raw.method,
          path: request.raw.url, headers, timeout: 120000
        }, response => {
          if (reply.raw.destroyed) { response.destroy(); return; }
          const responseHeaders = Object.fromEntries(Object.entries(response.headers)
            .filter(([name]) => !hopHeaders.has(name)));
          reply.raw.writeHead(response.statusCode || 502, responseHeaders);
          response.pipe(reply.raw);
        });
        upstream.on('timeout', () => upstream.destroy(new Error('MiniSearch request timed out.')));
        upstream.on('error', () => {
          if (reply.raw.destroyed) return;
          if (!reply.raw.headersSent) {
            reply.raw.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store' });
            reply.raw.end(JSON.stringify({ error: 'MiniSearch backend is unavailable.' }));
          } else reply.raw.destroy();
        });
        reply.raw.on('close', () => upstream.destroy());
        request.raw.pipe(upstream);
      },
      handler() {}
    });
  }
}
