import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Fastify from 'fastify';
import { CredentialStore } from '../src/glint-ai/credentials.js';
import { registerGlintAi } from '../src/glint-ai/routes.js';

test('keys, sessions and independent daily quotas survive restarts and reset at UTC midnight', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'glint-ai-test-'));
  let clock = Date.parse('2026-12-15T23:59:00Z');
  const now = () => clock;
  try {
    let store = new CredentialStore(dir, now);
    const a = store.generateKey(2), b = store.generateKey(1);
    assert.equal(store.verifyKey(a.raw).id, a.id);
    assert.equal(store.verifyKey('glint_ai_' + 'a'.repeat(43)), null);
    const session = store.createSession(a.id);
    assert.equal(store.session(session).id, a.id);
    const expiring = store.createSession(b.id, 1000);
    clock += 1001;
    assert.equal(store.session(expiring), null);
    assert.equal(store.reserve(a.id), true);
    assert.equal(store.reserve(a.id), true);
    assert.equal(store.reserve(a.id), false);
    assert.equal(store.reserve(b.id), true);
    assert.equal(store.usage(b.id).remaining, 0);
    store.close();
    store = new CredentialStore(dir, now);
    assert.equal(store.usage(a.id).used, 2);
    assert.equal(store.session(session).id, a.id);
    clock = Date.parse('2026-12-16T00:00:01Z');
    assert.equal(store.usage(a.id).used, 0);
    assert.equal(store.reserve(a.id), true);
    assert.equal(store.usage(a.id).remaining, 1);
    assert.equal(store.revokeKey(a.id), true);
    assert.equal(store.session(session), null);
    assert.equal(store.reserve(a.id), false);
    store.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('concurrent writers cannot overrun a key quota', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'glint-ai-concurrency-'));
  const a = new CredentialStore(dir), b = new CredentialStore(dir);
  try {
    const key = a.generateKey(100);
    const results = await Promise.all(Array.from({ length: 160 }, (_, i) =>
      Promise.resolve().then(() => (i % 2 ? a : b).reserve(key.id))));
    assert.equal(results.filter(Boolean).length, 100);
    assert.equal(a.usage(key.id).remaining, 0);
  } finally { a.close(); b.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('inference refuses missing, invalid and revoked sessions before model loading', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'glint-ai-http-'));
  const store = new CredentialStore(dir);
  let modelCalls = 0;
  const manager = { active: 0, status: () => ({ state: 'not-loaded' }),
    ensureModel: async () => { modelCalls++; } };
  const app = Fastify();
  registerGlintAi(app, { store, manager });
  const origin = 'http://localhost:8081';
  const headers = { origin, host: 'localhost:8081', 'content-type': 'application/json' };
  try {
    const payload = { messages: [{ role: 'user', content: 'Hello' }] };
    const noSession = await app.inject({ method: 'POST', url: '/glint-ai/inference', headers, payload });
    assert.equal(noSession.statusCode, 401);
    assert.equal(modelCalls, 0);
    const wrong = await app.inject({ method: 'POST', url: '/glint-ai/connect', headers, payload: { key: 'wrong' } });
    assert.equal(wrong.statusCode, 401);
    const key = store.generateKey();
    const connected = await app.inject({ method: 'POST', url: '/glint-ai/connect', headers, payload: { key: key.raw } });
    assert.equal(connected.statusCode, 200);
    const cookie = connected.headers['set-cookie'].split(';')[0];
    const status = await app.inject({ method: 'GET', url: '/glint-ai/session', headers: { cookie } });
    assert.equal(status.json().usage.remaining, 100);
    store.revokeKey(key.id);
    const revoked = await app.inject({ method: 'POST', url: '/glint-ai/inference', headers: { ...headers, cookie }, payload });
    assert.equal(revoked.statusCode, 401);
    assert.equal(modelCalls, 0);
  } finally { await app.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('authorized streamed inference consumes one quota unit and the next request gets 429', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'glint-ai-stream-'));
  const store = new CredentialStore(dir);
  let generations = 0;
  const manager = { active: 0, status: () => ({ state: 'ready' }), ensureModel: async () => {},
    generate: async (_messages, { onTextChunk }) => { generations++; onTextChunk('Hello'); return 'Hello'; } };
  const app = Fastify();
  registerGlintAi(app, { store, manager });
  const headers = { origin: 'http://localhost:8081', host: 'localhost:8081',
    'content-type': 'application/json' };
  try {
    const key = store.generateKey(1);
    const login = await app.inject({ method: 'POST', url: '/glint-ai/connect', headers, payload: { key: key.raw } });
    const cookie = login.headers['set-cookie'].split(';')[0];
    assert.equal(cookie.includes(key.raw), false);
    const request = { method: 'POST', url: '/glint-ai/inference', headers: { ...headers, cookie },
      payload: { messages: [{ role: 'user', content: 'Say hello' }] } };
    const first = await app.inject(request);
    assert.equal(first.statusCode, 200);
    assert.match(first.body, /Hello/);
    assert.match(first.body, /\[DONE\]/);
    assert.equal(store.usage(key.id).remaining, 0);
    const second = await app.inject(request);
    assert.equal(second.statusCode, 429);
    assert.equal(generations, 1);
    const crossSite = await app.inject({ ...request, headers: { ...headers, cookie, origin: 'https://evil.example' } });
    assert.equal(crossSite.statusCode, 403);
  } finally { await app.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('server startup initializes the model in the background without consuming a key quota', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'glint-ai-startup-'));
  const store = new CredentialStore(dir);
  const key = store.generateKey(1);
  let started = 0;
  const manager = { status: () => ({ state: 'loading' }),
    ensureModel: async () => { started++; } };
  const app = Fastify();
  registerGlintAi(app, { store, manager });
  try {
    await app.listen({ host: '127.0.0.1', port: 0 });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(started, 1);
    assert.equal(store.usage(key.id).used, 0);
  } finally { await app.close(); rmSync(dir, { recursive: true, force: true }); }
});
