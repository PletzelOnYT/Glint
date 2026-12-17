// Search results fetch visible sites' icons on demand and reuse a bounded local cache.
(() => {
  const DB_NAME = 'glint-favicons';
  const STORE = 'icons';
  const MAX_ENTRIES = 256;
  const MAX_BYTES = 256 * 1024;
  const MAX_CACHE_CHARS = 20 * 1024 * 1024;
  const SUCCESS_TTL = 30 * 86400000;
  const FAILURE_TTL = 86400000;
  const records = new Map();
  const inFlight = new Map();
  const pending = [];
  let activeFetches = 0;
  let db;

  function originOf(value) {
    try {
      const url = new URL(value);
      const host = url.hostname.toLowerCase();
      if (!['http:', 'https:'].includes(url.protocol) || !host.includes('.') ||
          host.includes(':') || host === 'localhost' || host.endsWith('.local') ||
          host.endsWith('.internal') || host.endsWith('.test') ||
          /^(?:0|10|127|169\.254|172\.(?:1[6-9]|2\d|3[01])|192\.168|224|25[0-5])\./.test(host)) return null;
      return url.origin;
    } catch { return null; }
  }

  const ready = new Promise(resolve => {
    if (!window.indexedDB) { resolve(); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'origin' });
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
    request.onsuccess = () => {
      db = request.result;
      const all = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      all.onsuccess = () => {
        for (const record of all.result || []) records.set(record.origin, record);
        resolve();
        window.dispatchEvent(new Event('glint:favicons-ready'));
      };
      all.onerror = () => resolve();
    };
  });

  async function save(record) {
    records.set(record.origin, record);
    const evicted = [];
    const totalChars = () => [...records.values()].reduce((sum, item) => sum + (item.dataUrl?.length || 0), 0);
    if (records.size > MAX_ENTRIES || totalChars() > MAX_CACHE_CHARS) {
      const oldest = [...records.values()].sort((a, b) => a.checkedAt - b.checkedAt);
      for (const item of oldest) {
        if (records.size <= MAX_ENTRIES && totalChars() <= MAX_CACHE_CHARS) break;
        records.delete(item.origin);
        evicted.push(item.origin);
      }
    }
    if (db) {
      try {
        const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
        store.put(record);
        for (const origin of evicted) store.delete(origin);
      } catch { /* Private browsing may deny persistence. */ }
    }
    window.dispatchEvent(new CustomEvent('glint:favicon-updated', { detail: { origin: record.origin } }));
  }

  function peek(url) {
    const origin = originOf(url);
    return origin ? records.get(origin)?.dataUrl || null : null;
  }

  async function get(url) {
    await ready;
    return peek(url);
  }

  function imageType(bytes) {
    if (bytes.length >= 8 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) return 'image/png';
    if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
    if (bytes[0] === 71 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 56) return 'image/gif';
    if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0) return 'image/x-icon';
    if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
        String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp';
    return null; // Reject HTML, SVG, scripts, and unknown formats.
  }

  function candidates(frame, pageUrl, origin) {
    const urls = [];
    try {
      for (const link of frame.contentDocument.querySelectorAll('link[rel][href]')) {
        const rel = link.rel.toLowerCase().split(/\s+/);
        if (!rel.includes('icon') && !rel.includes('apple-touch-icon')) continue;
        const url = new URL(link.getAttribute('href'), pageUrl);
        if (url.origin !== origin || !['http:', 'https:'].includes(url.protocol) ||
            url.username || url.password) continue;
        url.search = ''; // Do not forward tracking parameters from icon metadata.
        url.hash = '';
        if (!urls.includes(url.href)) urls.push(url.href);
        if (urls.length >= 5) break;
      }
    } catch { /* A site may remove its document while navigating. */ }
    const standard = `${origin}/favicon.ico`;
    if (!urls.includes(standard)) urls.push(standard);
    return urls;
  }

  async function fetchIcon(tabId, iconUrl, { followRedirects = false, rejectGoogleFallback = false } = {}) {
    const context = window.scramjetFrames?.[tabId]?.context ||
      Object.values(window.scramjetFrames || {})[0]?.context;
    if (!context || !window.$scramjet?.rewriteUrl) return null;
    const base = new URL(window.location.href);
    const proxied = window.$scramjet.rewriteUrl(iconUrl, context, { origin: base, base });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    try {
      const response = await fetch(proxied, {
        credentials: 'omit', referrerPolicy: 'no-referrer',
        redirect: followRedirects ? 'follow' : 'manual', signal: controller.signal
      });
      if (!response.ok || Number(response.headers.get('content-length')) > MAX_BYTES || !response.body) return null;
      const reader = response.body.getReader();
      const chunks = [];
      let length = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > MAX_BYTES) { await reader.cancel(); return null; }
        chunks.push(value);
      }
      if (length < 16) return null;
      const bytes = new Uint8Array(length);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      const type = imageType(bytes);
      if (!type) return null;
      if (rejectGoogleFallback && bytes.length === 726 && window.crypto?.subtle) {
        const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
          .map(value => value.toString(16).padStart(2, '0')).join('');
        if (hash === '59bfe9bc385ad69f50793ce4a53397316d7a875a7148a63c16df9b674c6cda64') return null;
      }
      let binary = '';
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      return `data:${type};base64,${btoa(binary)}`;
    } catch { return null; }
    finally { clearTimeout(timeout); }
  }

  async function fetchServerFavicon(origin) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(`/api/favicon?url=${encodeURIComponent(origin)}`, {
        credentials: 'same-origin', signal: controller.signal
      });
      if (!response.ok || Number(response.headers.get('content-length')) > MAX_BYTES) return null;
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length > MAX_BYTES) return null;
      const type = imageType(bytes);
      if (!type) return null;
      let binary = '';
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      return `data:${type};base64,${btoa(binary)}`;
    } catch { return null; }
    finally { clearTimeout(timeout); }
  }

  function schedule(task) {
    return new Promise(resolve => {
      pending.push({ task, resolve });
      pump();
    });
  }

  function pump() {
    while (activeFetches < 4 && pending.length) {
      const { task, resolve } = pending.shift();
      activeFetches++;
      Promise.resolve().then(task).catch(() => null).then(resolve).finally(() => {
        activeFetches--;
        pump();
      });
    }
  }

  async function metadataIcons(origin) {
    const context = Object.values(window.scramjetFrames || {})[0]?.context;
    if (!context || !window.$scramjet?.rewriteUrl) return [];
    const base = new URL(window.location.href);
    const proxied = window.$scramjet.rewriteUrl(`${origin}/`, context, { origin: base, base });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    try {
      const response = await fetch(proxied, {
        credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'manual', signal: controller.signal
      });
      if (!response.ok || !response.body ||
          !/text\/html/i.test(response.headers.get('content-type') || '')) return [];
      const reader = response.body.getReader();
      const chunks = [];
      let length = 0;
      while (length < 128 * 1024) {
        const { done, value } = await reader.read();
        if (done) break;
        const remaining = 128 * 1024 - length;
        chunks.push(value.subarray(0, remaining));
        length += Math.min(value.length, remaining);
      }
      await reader.cancel().catch(() => {});
      const bytes = new Uint8Array(length);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      const html = new TextDecoder().decode(bytes);
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const urls = [];
      for (const link of doc.querySelectorAll('link[rel][href]')) {
        const rel = link.rel.toLowerCase().split(/\s+/);
        if (!rel.includes('icon') && !rel.includes('apple-touch-icon')) continue;
        const raw = link.getAttribute('href');
        const rewritten = raw.startsWith('/~/sj/') || raw.startsWith(`${base.origin}/~/sj/`);
        const absolute = new URL(raw, rewritten ? base : `${origin}/`).href;
        const icon = new URL(rewritten ? window.decodeProxiedUrl?.(absolute) || absolute : absolute);
        if (!originOf(icon.href) || icon.username || icon.password) continue;
        if (!urls.includes(icon.href)) urls.push(icon.href);
        if (urls.length >= 5) break;
      }
      return urls;
    } catch { return []; }
    finally { clearTimeout(timeout); }
  }

  async function ensure(url) {
    const origin = originOf(url);
    if (!origin) return null;
    await ready;
    const existing = records.get(origin);
    if (existing?.dataUrl && Date.now() - existing.checkedAt < SUCCESS_TTL) return existing.dataUrl;
    if (existing?.activeChecked && Date.now() - existing.checkedAt < FAILURE_TTL) return null;
    if (inFlight.has(origin)) return inFlight.get(origin);
    const work = schedule(async () => {
      let dataUrl = await fetchServerFavicon(origin);
      if (!dataUrl) dataUrl = await fetchIcon(null, `${origin}/favicon.ico`);
      if (!dataUrl) {
        for (const candidate of await metadataIcons(origin)) {
          dataUrl = await fetchIcon(null, candidate);
          if (dataUrl) break;
        }
      }
      if (!dataUrl) {
        const host = new URL(origin).hostname;
        dataUrl = await fetchIcon(null, `https://icons.duckduckgo.com/ip3/${host}.ico`);
        if (!dataUrl) {
          dataUrl = await fetchIcon(null,
            `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`,
            { followRedirects: true, rejectGoogleFallback: true });
        }
      }
      await save({ origin, dataUrl: dataUrl || existing?.dataUrl || null,
        checkedAt: Date.now(), activeChecked: true });
      return dataUrl || existing?.dataUrl || null;
    }).finally(() => inFlight.delete(origin));
    inFlight.set(origin, work);
    return work;
  }

  function setTabFavicon(tabId, faviconUrl, origin = null) {
    const tabData = window.tabs?.[tabId];
    if (!tabData) return;
    tabData.favicon = faviconUrl;
    tabData.faviconOrigin = origin;
    window.glintSuggestions?.updateVisitIdentity(tabData.url, faviconUrl, tabData.title);
    const tab = document.querySelector(`.tab[data-tab-id="${CSS.escape(tabId)}"]`);
    if (!tab) return;
    tab.querySelector('.tab-favicon-placeholder')?.remove();
    let image = tab.querySelector('.tab-favicon');
    if (!image) {
      image = document.createElement('img');
      image.className = 'tab-favicon';
      tab.prepend(image);
    }
    image.classList.toggle('internal-favicon', Boolean(tabData.isInternalPage));
    image.onerror = () => { if (image.src === faviconUrl) image.remove(); };
    image.src = faviconUrl;
  }

  async function discover(tabId, frame, pageUrl) {
    const origin = originOf(pageUrl);
    if (!origin || !frame) return;
    await ready;
    const existing = records.get(origin);
    if (existing?.dataUrl && originOf(window.tabs?.[tabId]?.url) === origin) {
      setTabFavicon(tabId, existing.dataUrl, origin);
    }
    if (existing && Date.now() - existing.checkedAt < (existing.dataUrl ? SUCCESS_TTL : FAILURE_TTL)) return;
    if (inFlight.has(origin)) {
      await inFlight.get(origin);
      const cached = records.get(origin)?.dataUrl;
      if (cached && originOf(window.tabs?.[tabId]?.url) === origin) setTabFavicon(tabId, cached, origin);
      return;
    }
    const attempt = (async () => {
      let dataUrl = null;
      for (const candidate of candidates(frame, pageUrl, origin)) {
        dataUrl = await fetchIcon(tabId, candidate);
        if (dataUrl) break;
      }
      await save({ origin, dataUrl: dataUrl || existing?.dataUrl || null,
        checkedAt: Date.now(), activeChecked: existing?.activeChecked || false });
      if (dataUrl && originOf(window.tabs?.[tabId]?.url) === origin) setTabFavicon(tabId, dataUrl, origin);
    })().finally(() => inFlight.delete(origin));
    inFlight.set(origin, attempt);
    return attempt;
  }

  function clearTabIcon(tabId) {
    const tabData = window.tabs?.[tabId];
    if (!tabData) return;
    tabData.favicon = '';
    tabData.faviconOrigin = null;
    const tab = document.querySelector(`.tab[data-tab-id="${CSS.escape(tabId)}"]`);
    tab?.querySelector('.tab-favicon')?.remove();
    if (tab && !tab.querySelector('.tab-favicon-placeholder')) {
      const placeholder = document.createElement('div');
      placeholder.className = 'tab-favicon-placeholder';
      const logo = document.createElement('img');
      logo.src = '/images/logo.png';
      logo.alt = '';
      logo.className = 'tab-logo';
      placeholder.append(logo);
      tab.prepend(placeholder);
    }
  }

  function updateTabFaviconForUrl(tabId, url) {
    const tabData = window.tabs?.[tabId];
    if (!tabData || tabData.isInternalPage) return;
    const originalUrl = window.getOriginalUrl(url);
    const origin = originOf(originalUrl);
    if (tabData.faviconOrigin !== origin) clearTabIcon(tabId);
    tabData.url = originalUrl;
    tabData.title = window.getWebsiteName(originalUrl);
    const tabTitle = document.querySelector(`.tab[data-tab-id="${CSS.escape(tabId)}"] .tab-title`);
    if (tabTitle) tabTitle.textContent = tabData.title;
    window.saveTabsToStorage();
    const frame = document.getElementById(`proxy-frame-${tabId}`);
    if (origin && frame?.contentDocument?.readyState === 'complete') {
      void discover(tabId, frame, originalUrl);
    }
  }

  window.glintFavicons = { get, ensure, peek, originOf, ready, discover };
  window.setTabFavicon = setTabFavicon;
  window.updateTabFaviconForUrl = updateTabFaviconForUrl;
  window.updateTabFavicon = () => {};
})();
