import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/js/utils/favicon.js', import.meta.url), 'utf8');
const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lWQAAAAASUVORK5CYII=', 'base64');

function createProfile(fetchIcon) {
  const requests = [];
  const window = {
    location: { href: 'http://glint.invalid/' },
    tabs: { tab1: { url: 'https://visited.example/page', title: 'Visited' } },
    scramjetFrames: { tab1: { context: {} } },
    $scramjet: { rewriteUrl: url => url },
    dispatchEvent() {},
    getOriginalUrl: url => url,
    getWebsiteName: url => new URL(url).hostname,
    saveTabsToStorage() {}
  };
  vm.runInNewContext(source, {
    window, document: { querySelector: () => null }, CSS: { escape: value => value },
    URL, AbortController, setTimeout, clearTimeout, btoa,
    Event: class {}, CustomEvent: class {},
    fetch: async url => {
      requests.push(url);
      return fetchIcon(url);
    }
  });
  return { api: window.glintFavicons, requests };
}

function frameWith(...links) {
  return { contentDocument: { readyState: 'complete', querySelectorAll: () =>
    links.map(([rel, href]) => ({ rel, getAttribute: () => href })) } };
}

test('visited-site metadata resolves a relative icon and never contacts another origin', async () => {
  const { api, requests } = createProfile(async () => new Response(tinyPng, { headers: { 'content-type': 'image/png' } }));
  await api.discover('tab1', frameWith(['shortcut icon', '/assets/site.png'],
    ['icon', 'https://tracker.example/icon.png']), 'https://visited.example/page');
  assert.deepEqual(requests, ['https://visited.example/assets/site.png']);
  assert.match(await api.get('https://visited.example/another'), /^data:image\/png;base64,/);
  assert.equal(await api.get('https://other.example/'), null);
  assert.equal(api.originOf('file:///etc/passwd'), null);
  assert.equal(api.originOf('http://127.0.0.1/private'), null);
});

test('missing icons use a fallback and are not retried on every visit', async () => {
  const { api, requests } = createProfile(async () => new Response('missing', { status: 404 }));
  const frame = frameWith(['icon', 'https://external-cdn.example/icon.png']);
  await api.discover('tab1', frame, 'https://visited.example/page');
  await api.discover('tab1', frame, 'https://visited.example/another');
  assert.deepEqual(requests, ['https://visited.example/favicon.ico']);
  assert.equal(await api.get('https://visited.example/'), null);
});

test('an unseen result actively loads its own favicon once and reuses the cache', async () => {
  const { api, requests } = createProfile(async url =>
    url === '/api/favicon?url=https%3A%2F%2Funseen.example'
      ? new Response(tinyPng, { headers: { 'content-type': 'image/png' } })
      : new Response('missing', { status: 404 }));
  const first = await api.ensure('https://unseen.example/article');
  const second = await api.ensure('https://unseen.example/other');
  assert.match(first, /^data:image\/png;base64,/);
  assert.equal(second, first);
  assert.deepEqual(requests, ['/api/favicon?url=https%3A%2F%2Funseen.example']);
});
