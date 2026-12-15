import { CredentialStore } from './credentials.js';
import { ModelManager } from './model.js';
import { createHash } from 'node:crypto';

const cookieName = 'glint_ai_session';
const loginAttempts = new Map();

function readCookie(request) {
  const cookie = request.headers.cookie?.split(';').map(part => part.trim())
    .find(part => part.startsWith(`${cookieName}=`));
  return cookie?.slice(cookieName.length + 1) || null;
}

function sameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = request.headers.host;
    if (parsed.host !== host || !['https:', 'http:'].includes(parsed.protocol)) return false;
    if (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:' &&
        !['localhost', '127.0.0.1'].includes(parsed.hostname)) return false;
    return request.headers['sec-fetch-site'] !== 'cross-site';
  } catch { return false; }
}

function cookieHeader(token, request) {
  const secure = request.headers.origin?.startsWith('https:') ? '; Secure' : '';
  return `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/glint-ai; Max-Age=604800${secure}`;
}

export function registerGlintAi(fastify, { store = new CredentialStore(), manager = new ModelManager() } = {}) {
  let pending = 0;
  const pendingByKey = new Map();
  const pendingBySession = new Map();
  const perMinute = new Map();
  fastify.addHook('onClose', async () => store.close());
  if (process.env.GLINT_AI_AUTO_INIT !== 'false') {
    fastify.addHook('onListen', () => {
      // Initialization is outside the request path and does not delay the web
      // server. Unauthenticated HTTP requests never start or use inference.
      queueMicrotask(() => manager.ensureModel().catch(() => {
        // The status endpoint and owner CLI expose the real load error.
      }));
    });
  }

  fastify.post('/glint-ai/connect', { bodyLimit: 1024 }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!sameOrigin(request)) return reply.code(403).send({ error: 'Secure same-origin connection required.' });
    const ip = request.ip;
    const attempt = loginAttempts.get(ip) || { count: 0, until: Date.now() + 60000 };
    if (Date.now() > attempt.until) { attempt.count = 0; attempt.until = Date.now() + 60000; }
    if (++attempt.count > 10) { loginAttempts.set(ip, attempt); return reply.code(429).send({ error: 'Too many connection attempts. Try again shortly.' }); }
    loginAttempts.set(ip, attempt);
    const key = store.verifyKey(request.body?.key);
    if (!key) return reply.code(401).send({ error: 'Incorrect API key. Please check your credentials.' });
    if (key.revoked_at) return reply.code(403).send({ error: 'This API key has been revoked.' });
    const token = store.createSession(key.id);
    reply.header('Set-Cookie', cookieHeader(token, request));
    return { connected: true, keyId: key.id, usage: store.usage(key.id), server: manager.status() };
  });

  fastify.get('/glint-ai/session', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const sessionToken = readCookie(request);
    const key = store.session(sessionToken);
    if (!key) return reply.code(401).send({ error: 'Your session has expired. Please reconnect.' });
    return { connected: true, keyId: key.id, usage: store.usage(key.id), server: manager.status() };
  });

  fastify.post('/glint-ai/disconnect', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!sameOrigin(request)) return reply.code(403).send({ error: 'Access denied.' });
    store.deleteSession(readCookie(request));
    reply.header('Set-Cookie', cookieHeader('', request).replace('Max-Age=604800', 'Max-Age=0'));
    return { connected: false };
  });

  fastify.post('/glint-ai/inference', { bodyLimit: 65536 }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!sameOrigin(request)) return reply.code(403).send({ error: 'Access denied. Authentication required.' });
    const sessionToken = readCookie(request);
    const key = store.session(sessionToken);
    if (!key) return reply.code(401).send({ error: 'Access denied. Authentication required.' });
    const { messages, max_tokens: maxTokens, temperature } = request.body || {};
    if (!Array.isArray(messages) || !messages.length || messages.length > 24 ||
        messages.some(message => !['system', 'user', 'assistant'].includes(message?.role) ||
          typeof message.content !== 'string' || message.content.length > 12000) ||
        messages.reduce((length, message) => length + message.content.length, 0) > 24000 ||
        (maxTokens !== undefined && (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 4096)) ||
        (temperature !== undefined && (typeof temperature !== 'number' || temperature < 0 || temperature > 2))) {
      return reply.code(400).send({ error: 'Invalid inference request.' });
    }
    try { await manager.ensureModel(); }
    catch { return reply.code(503).send({ error: 'The Glint Server AI model is unavailable.' }); }
    if (reply.raw.destroyed) return;
    const minute = perMinute.get(key.id) || { start: Date.now(), count: 0 };
    if (Date.now() - minute.start >= 60000) { minute.start = Date.now(); minute.count = 0; }
    if (minute.count >= 20) return reply.code(429).send({ error: 'Too many AI requests. Please retry shortly.' });
    const sessionId = createHash('sha256').update(sessionToken).digest('hex');
    if (pending >= 5 || (pendingByKey.get(key.id) || 0) >= 2 || pendingBySession.has(sessionId))
      return reply.code(503).send({ error: 'The AI model is busy. Please retry shortly.' });
    pending++;
    pendingByKey.set(key.id, (pendingByKey.get(key.id) || 0) + 1);
    pendingBySession.set(sessionId, true);
    if (!store.reserve(key.id)) {
      pending--;
      pendingByKey.set(key.id, pendingByKey.get(key.id) - 1);
      pendingBySession.delete(sessionId);
      return reply.code(429).send({ error: 'Daily AI limit reached', usage: store.usage(key.id) });
    }
    minute.count++;
    perMinute.set(key.id, minute);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120000);
    let generationStarted = false;
    reply.hijack();
    try {
      if (reply.raw.destroyed) throw new Error('Inference cancelled.');
      reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
      reply.raw.on('close', () => controller.abort());
      await manager.generate(messages, { maxTokens, temperature, signal: controller.signal,
        onStart() { generationStarted = true; },
        onTextChunk(chunk) {
          if (!reply.raw.destroyed) reply.raw.write(`data: ${JSON.stringify({ choices: [{ delta: { content: chunk } }] })}\n\n`);
        } });
      if (!reply.raw.destroyed) reply.raw.end('data: [DONE]\n\n');
    } catch (error) {
      if (!generationStarted) store.refund(key.id);
      if (!reply.raw.destroyed) reply.raw.end(`data: ${JSON.stringify({ error: error.message || 'Inference failed.' })}\n\n`);
    } finally {
      clearTimeout(timeout);
      pending--;
      pendingByKey.set(key.id, pendingByKey.get(key.id) - 1);
      pendingBySession.delete(sessionId);
    }
  });
  return { store, manager };
}
