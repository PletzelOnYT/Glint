// Development-only, page-local inspector. This does not isolate proxy tabs.
(() => {
  const openTabs = new Set();
  const instances = new Map();
  let enabled = false;
  let sourcePromise;

  const ready = fetch('/api/devtools-config', { cache: 'no-store' })
    .then(async (response) => response.ok && (await response.json()).enabled === true)
    .catch(() => false)
    .then((value) => {
      enabled = value;
      window.dispatchEvent(new Event('glint:devtools-availability'));
      return value;
    });

  function activeTabCanInspect() {
    const tabId = window.activeTabId;
    const tab = window.tabs?.[tabId];
    return enabled && !!tabId && !!tab && !tab.isNewTab && !tab.isInternalPage &&
      /^https?:\/\//i.test(tab.url || '') && !!document.getElementById(`proxy-frame-${tabId}`);
  }

  function getSource() {
    sourcePromise ||= fetch('/devtools/eruda.js', { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) throw new Error('Development tools asset is unavailable');
        return response.text();
      })
      .catch((error) => { sourcePromise = undefined; throw error; });
    return sourcePromise;
  }

  function dispose(tabId) {
    const record = instances.get(tabId);
    instances.delete(tabId);
    if (!record) return;
    try {
      record.eruda.destroy();
      for (const [method, descriptor] of record.consoleDescriptors) {
        if (descriptor) Object.defineProperty(record.win.console, method, descriptor);
        else delete record.win.console[method];
      }
      record.script.remove();
      if (record.win.eruda === record.eruda) {
        if (record.previousEruda === undefined) delete record.win.eruda;
        else record.win.eruda = record.previousEruda;
      }
    } catch (error) {
      // An unloaded document may no longer be accessible.
      console.debug('Could not fully dispose the old inspector document:', error);
    }
  }

  async function show(tabId) {
    if (!enabled || !openTabs.has(tabId)) return false;
    const frame = document.getElementById(`proxy-frame-${tabId}`);
    const tab = window.tabs?.[tabId];
    if (!frame || !tab || tab.isNewTab || tab.isInternalPage) return false;

    let doc;
    let win;
    try {
      doc = frame.contentDocument;
      win = frame.contentWindow;
      if (!doc || !win || doc.URL === 'about:blank' || !doc.documentElement) return false;
      const existing = instances.get(tabId);
      if (existing?.doc === doc) {
        if (window.activeTabId === tabId) existing.eruda.show();
        return true;
      }
      if (existing) dispose(tabId);

      const source = await getSource();
      if (!enabled || !openTabs.has(tabId) || frame.contentDocument !== doc ||
          !frame.isConnected || window.tabs?.[tabId]?.isInternalPage) return false;

      const previousEruda = win.eruda;
      const script = doc.createElement('script');
      script.dataset.glintDevtools = 'eruda';
      script.textContent = source + '\n//# sourceURL=glint-devtools-eruda.js';
      (doc.head || doc.documentElement).appendChild(script);
      if (!win.eruda?.init) { script.remove(); return false; }

      win.eruda.init({
        tool: ['console', 'elements', 'network', 'resources'],
        useShadowDom: true,
        defaults: { theme: document.documentElement.dataset.theme === 'light' ? 'Light' : 'Dark' }
      });
      // Scramjet's console accessors can ignore Eruda's normal assignment.
      // Install a page-local bridge and restore the original descriptors on close.
      const consoleTool = win.eruda.get('console');
      if (consoleTool && !consoleTool._origConsole) consoleTool.overrideConsole();
      const consoleDescriptors = new Map();
      for (const method of ['log', 'info', 'warn', 'error', 'debug']) {
        const descriptor = Object.getOwnPropertyDescriptor(win.console, method);
        const original = win.console[method].bind(win.console);
        consoleDescriptors.set(method, descriptor);
        Object.defineProperty(win.console, method, {
          configurable: true,
          writable: true,
          value(...args) {
            consoleTool[method](...args);
            original(...args);
          }
        });
      }
      instances.set(tabId, { doc, win, script, eruda: win.eruda, previousEruda, consoleDescriptors });
      if (window.activeTabId === tabId) win.eruda.show().show('console');
      else win.eruda.hide();
      return true;
    } catch (error) {
      console.error('Could not open Developer Tools for this page:', error);
      return false;
    }
  }

  async function toggleActive() {
    await ready;
    if (!activeTabCanInspect()) return false;
    const tabId = window.activeTabId;
    if (openTabs.has(tabId)) {
      openTabs.delete(tabId);
      dispose(tabId);
      window.dispatchEvent(new Event('glint:devtools-state'));
      return false;
    }
    openTabs.add(tabId);
    const opened = await show(tabId);
    if (!opened && !instances.has(tabId)) openTabs.delete(tabId);
    window.dispatchEvent(new Event('glint:devtools-state'));
    return opened;
  }

  function onFrameLoad(tabId, frame) {
    const old = instances.get(tabId);
    if (old && old.doc !== frame.contentDocument) dispose(tabId);
    if (openTabs.has(tabId)) void show(tabId);
  }

  function onTabChanged(previousTabId, nextTabId) {
    try { instances.get(previousTabId)?.eruda.hide(); } catch {}
    if (openTabs.has(nextTabId)) void show(nextTabId);
  }

  function onTabClosed(tabId) {
    openTabs.delete(tabId);
    dispose(tabId);
  }

  window.glintDevtools = {
    ready,
    isEnabled: () => enabled,
    isOpen: (tabId) => openTabs.has(tabId),
    canInspectActive: activeTabCanInspect,
    toggleActive,
    onFrameLoad,
    onTabChanged,
    onTabClosed,
    onNavigation: dispose
  };
})();
