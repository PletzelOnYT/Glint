// Inspector UI is controlled by the shell; Eruda itself runs inside one tab origin.
(() => {
  const openTabs = new Set();
  let enabled = false;

  const ready = fetch('/api/devtools-config', { cache: 'no-store' })
    .then(async response => response.ok && (await response.json()).enabled === true)
    .catch(() => false)
    .then(value => {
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

  function send(tabId, command) {
    return window.sendTabRuntimeCommand?.(tabId, command) === true;
  }

  async function toggleActive() {
    await ready;
    if (!activeTabCanInspect()) return false;
    const tabId = window.activeTabId;
    if (openTabs.has(tabId)) {
      openTabs.delete(tabId);
      send(tabId, 'destroy-inspector');
      window.dispatchEvent(new Event('glint:devtools-state'));
      return false;
    }
    openTabs.add(tabId);
    const sent = send(tabId, 'show-inspector');
    if (!sent) openTabs.delete(tabId);
    window.dispatchEvent(new Event('glint:devtools-state'));
    return sent;
  }

  function onFrameLoad(tabId) {
    if (enabled && openTabs.has(tabId) && window.activeTabId === tabId)
      send(tabId, 'show-inspector');
  }

  function onTabChanged(previousTabId, nextTabId) {
    if (openTabs.has(previousTabId)) send(previousTabId, 'hide-inspector');
    if (enabled && openTabs.has(nextTabId)) send(nextTabId, 'show-inspector');
  }

  function onTabClosed(tabId) {
    openTabs.delete(tabId);
    send(tabId, 'destroy-inspector');
  }

  function onNavigation(tabId) {
    send(tabId, 'destroy-inspector');
  }

  window.glintDevtools = {
    ready,
    isEnabled: () => enabled,
    isOpen: tabId => openTabs.has(tabId),
    canInspectActive: activeTabCanInspect,
    toggleActive,
    onFrameLoad,
    onTabChanged,
    onTabClosed,
    onNavigation
  };
})();
