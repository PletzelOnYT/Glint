// MiniSearch is served from bundled source on Glint's own origin. The frame
// keeps each tab's browser-side model, IndexedDB state, and conversations alive.
(function () {
  const container = () => document.getElementById('minisearch-frames-container');
  const frameFor = tabId => document.getElementById(`minisearch-frame-${tabId}`);
  const queryFrom = url => new URL(url).searchParams.get('q') || '';
  const pageUrl = query => `/minisearch/${query ? `?q=${encodeURIComponent(query)}` : ''}`;

  function openResultInTab(frame, event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download')) return;
    let destination;
    try { destination = new URL(link.href); } catch { return; }
    if (!['http:', 'https:'].includes(destination.protocol) ||
        destination.origin === window.location.origin) return;
    event.preventDefault();
    const tabId = window.createNewTab?.({ focusAddressBar: false });
    if (tabId) window.navigateTo?.(destination.href, tabId);
  }

  function showMiniSearchPage(tabId, internalUrl) {
    const host = container();
    if (!host) return false;
    const query = queryFrom(internalUrl);
    let frame = frameFor(tabId);
    if (!frame) {
      frame = document.createElement('iframe');
      frame.id = `minisearch-frame-${tabId}`;
      frame.className = 'minisearch-frame';
      frame.title = 'MiniSearch search results';
      frame.allow = 'webgpu; clipboard-read; clipboard-write';
      frame.dataset.query = query;
      frame.src = pageUrl(query);
      frame.addEventListener('load', () => {
        try {
          frame.contentDocument?.addEventListener('click', event => openResultInTab(frame, event));
        } catch (error) { console.debug('MiniSearch link integration unavailable:', error); }
      });
      host.append(frame);
    } else if (frame.dataset.query !== query) {
      frame.dataset.query = query;
      frame.src = pageUrl(query);
    }
    for (const candidate of host.children) candidate.hidden = candidate !== frame;
    host.hidden = false;
    return true;
  }

  function hideMiniSearchPage() {
    const host = container();
    if (!host) return;
    host.hidden = true;
    for (const frame of host.children) frame.hidden = true;
  }

  function reloadMiniSearchPage(tabId) {
    frameFor(tabId)?.contentWindow?.location.reload();
  }

  window.addEventListener('message', event => {
    if (event.origin !== window.location.origin || !event.data ||
        typeof event.data !== 'object') return;
    const host = container();
    const frame = [...(host?.children || [])].find(item => item.contentWindow === event.source);
    if (!frame) return;
    const tabId = frame.id.slice('minisearch-frame-'.length);

    if (event.data.type === 'glint:minisearch-results') {
      window.glintSuggestions?.recordKnowledge?.(event.data.query, event.data.results);
      return;
    }
    if (typeof event.data.queryString !== 'string') return;
    const params = new URLSearchParams(event.data.queryString);
    const query = params.get('q');
    if (!query || query.length > 2000 || [...params.keys()].some(key => key !== 'q')) return;
    const tab = window.tabs?.[tabId];
    if (!tab) return;
    const internalUrl = `glint://search?q=${encodeURIComponent(query)}`;
    frame.dataset.query = query;
    if (tab.url !== internalUrl) {
      tab.url = internalUrl;
      tab.title = `${query} - MiniSearch`;
      window.addToHistory?.(tabId, internalUrl);
      window.saveTabsToStorage?.(true);
      window.updateNavigationButtons?.();
      const title = document.querySelector(`.tab[data-tab-id="${tabId}"] .tab-title`);
      if (title) title.textContent = tab.title;
    }
    if (window.activeTabId === tabId) {
      document.querySelector('.address-bar-input').value = internalUrl;
      document.title = `${tab.title} - Glint`;
    }
  });

  window.showMiniSearchPage = showMiniSearchPage;
  window.hideMiniSearchPage = hideMiniSearchPage;
  window.reloadMiniSearchPage = reloadMiniSearchPage;
})();
