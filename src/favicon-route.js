import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';

const MAX_IMAGE = 256 * 1024;
const MAX_HTML = 128 * 1024;
const CACHE_LIMIT = 256;
const cache = new Map();
const missingGoogleIcon = '59bfe9bc385ad69f50793ce4a53397316d7a875a7148a63c16df9b674c6cda64';

function publicAddress(address) {
  if (address.includes(':')) {
    const normalized = address.toLowerCase();
    return !(/^(::|::1$|fc|fd|fe[89ab]|ff)/.test(normalized) || normalized.startsWith('::ffff:')) &&
      !normalized.startsWith('2001:db8:') && !normalized.startsWith('::ffff:');
  }
  const parts = address.split('.').map(Number);
  return parts.length === 4 && parts.every(part => Number.isInteger(part) && part >= 0 && part <= 255) &&
    parts[0] !== 0 && parts[0] !== 10 && parts[0] !== 127 && parts[0] < 224 &&
    !(parts[0] === 169 && parts[1] === 254) && !(parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) &&
    !(parts[0] === 192 && parts[1] === 168) && !(parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) &&
    !(parts[0] === 192 && parts[1] === 0) && !(parts[0] === 198 && (parts[1] === 18 || parts[1] === 19));
}

async function target(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.port || !url.hostname.includes('.') || isIP(url.hostname) || url.hostname.length > 253) return null;
  const addresses = await lookup(url.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => !publicAddress(address))) return null;
  return { url, address: addresses[0] };
}

async function download(value, maxBytes) {
  let resolved;
  try { resolved = await target(value); } catch { return null; }
  if (!resolved) return null;
  const { url, address } = resolved;
  return new Promise(resolve => {
    const transport = url.protocol === 'https:' ? https : http;
    const request = transport.get(url, {
      lookup: (_host, options, callback) => options.all
        ? callback(null, [address]) : callback(null, address.address, address.family),
      headers: { 'User-Agent': 'Mozilla/5.0 Glint-Favicon/1.0', Accept: 'image/*,text/html;q=0.5' },
      timeout: 4500
    }, response => {
      if (response.statusCode !== 200 || Number(response.headers['content-length']) > maxBytes) {
        response.resume(); resolve(null); return;
      }
      const chunks = [];
      let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > maxBytes) { request.destroy(); resolve(null); }
        else chunks.push(chunk);
      });
      response.on('end', () => resolve({ bytes: Buffer.concat(chunks), type: response.headers['content-type'] || '' }));
      response.on('error', () => resolve(null));
    });
    request.on('timeout', () => request.destroy());
    request.on('error', () => resolve(null));
  });
}

function imageType(bytes) {
  if (bytes.length < 16) return null;
  if (bytes.subarray(0, 4).equals(Buffer.from([137, 80, 78, 71]))) return 'image/png';
  if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return 'image/jpeg';
  if (bytes.subarray(0, 4).toString() === 'GIF8') return 'image/gif';
  if (bytes.subarray(0, 4).equals(Buffer.from([0, 0, 1, 0]))) return 'image/x-icon';
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}

async function iconFrom(value, rejectGeneric = false) {
  const response = await download(value, MAX_IMAGE);
  if (!response) return null;
  const type = imageType(response.bytes);
  if (!type || (rejectGeneric && createHash('sha256').update(response.bytes).digest('hex') === missingGoogleIcon)) return null;
  return { bytes: response.bytes, type };
}

function metadataCandidates(html, origin) {
  const urls = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    const rel = tag.match(/\brel\s*=\s*["']([^"']+)["']/i)?.[1] || '';
    if (!/\b(?:icon|apple-touch-icon)\b/i.test(rel)) continue;
    const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    try {
      const url = new URL(href.replaceAll('&amp;', '&'), origin);
      if (url.protocol === 'https:' && !urls.includes(url.href)) urls.push(url.href);
    } catch { /* Invalid site metadata. */ }
    if (urls.length === 5) break;
  }
  return urls;
}

async function discover(origin) {
  const host = new URL(origin).hostname;
  let icon = await iconFrom(`${origin}/favicon.ico`);
  if (!icon) {
    const page = await download(`${origin}/`, MAX_HTML);
    if (page && /text\/html/i.test(page.type)) {
      for (const url of metadataCandidates(page.bytes.toString('utf8'), origin)) {
        icon = await iconFrom(url);
        if (icon) break;
      }
    }
  }
  if (!icon) icon = await iconFrom(`https://icons.duckduckgo.com/ip3/${host}.ico`);
  if (!icon) icon = await iconFrom(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`, true);
  return icon;
}

export function registerFaviconRoute(fastify) {
  fastify.get('/api/favicon', async (request, reply) => {
    let origin;
    try {
      const url = new URL(request.query.url);
      origin = url.origin;
      if (!await target(origin)) return reply.code(400).send();
    } catch { return reply.code(400).send(); }
    let entry = cache.get(origin);
    if (!entry || Date.now() > entry.expires) {
      const icon = await discover(origin);
      entry = { icon, expires: Date.now() + (icon ? 86400000 : 3600000) };
      cache.set(origin, entry);
      while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
    }
    if (!entry.icon) return reply.code(404).header('Cache-Control', 'public, max-age=3600').send();
    return reply.type(entry.icon.type).header('Cache-Control', 'public, max-age=86400')
      .header('Cross-Origin-Resource-Policy', 'same-origin').send(entry.icon.bytes);
  });
}
