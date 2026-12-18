// Each website tab gets its own localhost origin. A proxied page can reach its
// tab runtime, so the runtime and all messages from it are treated as untrusted.
const tabRuntimeById = new Map();
const tabRuntimeByWindow = new Map();

function randomId() {
  return [...crypto.getRandomValues(new Uint8Array(16))]
    .map(value => value.toString(16).padStart(2, '0')).join('');
}

function localTabOrigin(originId) {
  if (!['glint.localhost', 'localhost', '127.0.0.1'].includes(location.hostname)) {
    throw new Error('This host cannot provide isolated localhost tab origins');
  }
  if (!/^[a-f0-9]{32}$/.test(originId)) throw new Error('Invalid tab origin ID');
  return `${location.protocol}//tab-${originId}.localhost${location.port ? `:${location.port}` : ''}`;
}

async function claimTabOrigin(record) {
  if (!navigator.locks?.request) throw new Error('Web Locks are required for separate tab origins');
  while (!record.closed) {
    const candidate = record.originId;
    let resolveAttempt;
    const attempt = new Promise(resolve => { resolveAttempt = resolve; });
    const lockRequest = navigator.locks.request(`glint-tab-origin:${candidate}`,
      { mode: 'exclusive', ifAvailable: true }, lock => {
        if (!lock) { resolveAttempt(false); return; }
        let unlock;
        const held = new Promise(resolve => { unlock = resolve; });
        record.releaseOrigin = unlock;
        resolveAttempt(true);
        if (record.closed) unlock();
        return held;
      });
    if (await attempt) return !record.closed;
    await lockRequest;
    record.originId = randomId();
    record.origin = localTabOrigin(record.originId);
    const tab = window.tabs?.[record.tabId];
    if (tab) tab.originId = record.originId;
  }
  return false;
}

function navigateTabRuntime(record) {
  if (!record.claimed || record.closed || !record.targetUrl) return;
  const runtime = new URL('/tab-runtime/', record.origin);
  runtime.searchParams.set('url', record.targetUrl);
  runtime.searchParams.set('shellOrigin', location.origin);
  runtime.searchParams.set('generation', record.generation);
  record.frame.src = runtime.href;
}

function createProxyFrame(tabId, container) {
  const existing = document.getElementById(`proxy-frame-${tabId}`);
  if (existing) return existing;
  const tab = window.tabs?.[tabId];
  if (!tab) throw new Error('Missing tab');
  const originInUse = [...tabRuntimeById.values()].some(record => record.originId === tab.originId);
  if (!tab.originId || !/^[a-f0-9]{32}$/.test(tab.originId) || originInUse) {
    tab.originId = randomId();
  }
  const origin = localTabOrigin(tab.originId);
  const frame = document.createElement('iframe');
  frame.id = `proxy-frame-${tabId}`;
  frame.className = 'proxy-frame';
  frame.style.cssText = 'display:none;border:none;width:100%;height:calc(100vh - 92px);pointer-events:auto;position:relative;z-index:10;overflow:auto';
  frame.setAttribute('loading', 'eager');
  frame.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen');
  container.appendChild(frame);

  const record = { tabId, frame, origin, originId: tab.originId,
    generation: '', targetUrl: '', claimed: false, closed: false, releaseOrigin: null,
    runtimeReady: false, pendingInspectorCommand: null };
  tabRuntimeById.set(tabId, record);
  tabRuntimeByWindow.set(frame.contentWindow, record);
  window.scramjetFrames ||= {};
  window.scramjetFrames[tabId] = {
    go(url) {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.href.length > 2048) throw new Error('Invalid website URL');
      record.targetUrl = parsed.href;
      record.generation = randomId();
      record.runtimeReady = false;
      record.pendingInspectorCommand = null;
      frame.style.visibility = 'hidden';
      navigateTabRuntime(record);
    },
    reload() { if (record.targetUrl) this.go(record.targetUrl); }
  };
  void claimTabOrigin(record).then(claimed => {
    if (!claimed) return;
    record.claimed = true;
    window.saveTabsToStorage?.();
    navigateTabRuntime(record);
  }).catch(error => {
    console.error('Isolated tab origin could not be reserved:', error);
    frame.title = 'This browser cannot reserve an isolated tab origin';
  });
  return frame;
}

function sendTabRuntimeCommand(tabId, command) {
  const record = tabRuntimeById.get(tabId);
  if (!record || !record.claimed || !record.frame.isConnected ||
      !['show-inspector', 'hide-inspector', 'destroy-inspector'].includes(command)) return false;
  if (!record.runtimeReady) {
    record.pendingInspectorCommand = command;
    return true;
  }
  record.frame.contentWindow.postMessage({
    type: 'glint:shell-command', generation: record.generation, command
  }, record.origin);
  return true;
}

window.addEventListener('message', event => {
  const record = tabRuntimeByWindow.get(event.source);
  if (!record || event.origin !== record.origin || !record.frame.isConnected ||
      typeof event.data !== 'object' || !event.data) return;
  const { tabId, frame } = record;
  const tab = window.tabs?.[tabId];
  if (!tab || tab.isInternalPage) return;
  const data = event.data;
  if (data.generation !== record.generation) return;
  if (data.type === 'glint:tab-ready') {
    record.runtimeReady = true;
    if (record.pendingInspectorCommand) {
      const command = record.pendingInspectorCommand;
      record.pendingInspectorCommand = null;
      sendTabRuntimeCommand(tabId, command);
    }
    return;
  }
  if (!['glint:tab-navigated', 'glint:tab-loaded'].includes(data.type) ||
      typeof data.url !== 'string' || data.url.length > 2048) return;
  let url;
  try {
    url = new URL(data.url);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return;
  } catch { return; }
  if (url.href !== record.targetUrl) {
    // The tab runtime is reachable by website script. Treat its URL as a
    // navigation request, never as proof that a destination actually loaded.
    window.navigateTo?.(url.href, tabId);
    return;
  }
  const title = typeof data.title === 'string' ? data.title.slice(0, 160) : window.getWebsiteName(url.href);
  const changed = tab.url !== url.href;
  tab.url = url.href;
  tab.title = title || window.getWebsiteName(url.href);
  tab.isNewTab = false;
  tab.isInternalPage = false;
  frame.classList.remove('loading');
  frame.style.visibility = 'visible';
  if (data.type === 'glint:tab-loaded') window.glintDevtools?.onFrameLoad(tabId);
  const titleElement = document.querySelector(`.tab[data-tab-id="${CSS.escape(tabId)}"] .tab-title`);
  if (titleElement) titleElement.textContent = tab.title;
  if (window.activeTabId === tabId) {
    const address = document.querySelector('.address-bar-input');
    if (address && document.activeElement !== address) address.value = url.href;
  }
  if (changed) {
    window.addToHistory?.(tabId, url.href);
    window.glintSuggestions?.recordVisit(url.href);
  }
  window.saveTabsToStorage?.();
  void window.glintFavicons?.ensure(url.href).then(icon => {
    if (icon && window.tabs?.[tabId]?.url === url.href) window.setTabFavicon?.(tabId, icon, url.origin);
  });
});

function closeTabRuntime(tabId) {
  const record = tabRuntimeById.get(tabId);
  if (!record) return;
  record.closed = true;
  record.releaseOrigin?.();
  tabRuntimeById.delete(tabId);
  tabRuntimeByWindow.delete(record.frame.contentWindow);
  record.frame.remove();
  delete window.scramjetFrames?.[tabId];
}

function cleanupNavigationMonitor(tabId) {
  const tab = window.tabs?.[tabId];
  if (tab?.navigationMonitor) {
    clearInterval(tab.navigationMonitor);
    tab.navigationMonitor = null;
  }
}

window.createProxyFrame = createProxyFrame;
window.sendTabRuntimeCommand = sendTabRuntimeCommand;
window.closeTabRuntime = closeTabRuntime;
window.cleanupNavigationMonitor = cleanupNavigationMonitor;
window.startIframeNavigationMonitor = () => {};
