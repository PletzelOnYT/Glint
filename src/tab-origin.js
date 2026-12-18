import { readFile } from 'node:fs/promises';
import path from 'node:path';

const TAB_HOST = /^tab-[a-f0-9]{32}\.localhost$/;
const TAB_PATHS = ['/tab-runtime/', '/js/tab-runtime.js', '/js/tab-inspector.js', '/tab-sw.js', '/scram/', '/controller/', '/epoxy/', '/devtools/eruda.js', '/~/sj/'];

function hostname(request) {
  try { return new URL(`http://${request.headers.host}`).hostname.toLowerCase(); }
  catch { return ''; }
}

export function isLocalTabHost(request) {
  return TAB_HOST.test(hostname(request));
}

export function registerTabOriginPrototype(fastify, publicDir) {
  fastify.addHook('onRequest', (request, reply, done) => {
    if (!isLocalTabHost(request)) { done(); return; }
    const pathname = request.url.split('?', 1)[0];
    if (!TAB_PATHS.some(prefix => pathname === prefix || pathname.startsWith(prefix))) {
      reply.code(404).send();
      return;
    }
    done();
  });

  fastify.get('/tab-runtime/', async (request, reply) => {
    if (!isLocalTabHost(request)) return reply.code(404).send();
    return reply.header('Cross-Origin-Resource-Policy', 'cross-origin')
      .header('Cache-Control', 'no-store')
      .type('text/html; charset=utf-8')
      .send(await readFile(path.join(publicDir, 'tab-runtime.html')));
  });
}
