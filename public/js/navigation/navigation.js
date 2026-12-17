function showProxyFrame(tabId, frame) {
  const newTabPage = document.querySelector('.new-tab-page');
  const proxyFramesContainer = document.getElementById('proxy-frames-container');
  const browserContent = document.querySelector('.browser-content');

  window.hideInternalPage?.();
  if (newTabPage) newTabPage.style.display = 'none';
  proxyFramesContainer?.classList.add('active');
  if (proxyFramesContainer) {
    proxyFramesContainer.style.pointerEvents = 'auto';
    proxyFramesContainer.style.zIndex = '100';
  }
  browserContent?.classList.add('frame-active');

  document.querySelectorAll('.proxy-frame').forEach((currentFrame) => {
    const isActive = currentFrame === frame;
    currentFrame.style.display = isActive ? 'block' : 'none';
    currentFrame.classList.toggle('visible', isActive);
    currentFrame.style.pointerEvents = isActive ? 'auto' : 'none';
  });

  frame.focus();
  try {
    frame.contentWindow?.focus();
  } catch (error) {
    console.debug('Unable to focus proxied frame:', error);
  }

  if (window.activeTabId === tabId) {
    const addressBarInput = document.querySelector('.address-bar-input');
    if (addressBarInput) addressBarInput.value = window.tabs[tabId].url;
  }
}

function navigateTo(url, tabId, isHistoryNavigation = false) {
  const tabs = window.tabs || {};
  const addressBarInput = document.querySelector('.address-bar-input');
  window.dispatchEvent(new Event('glint:navigation-start'));

  if (!tabs[tabId]) {
    tabs[tabId] = { url: '', title: 'New Tab', favicon: '', isNewTab: true };
  }

  if (/^glint:\/\//i.test(url)) {
    return window.openInternalPage?.(url, tabId, isHistoryNavigation) || false;
  }

  const originalUrl = window.getOriginalUrl(url);
  if (!/^https?:\/\//i.test(originalUrl)) {
    console.error('Invalid navigation URL:', originalUrl);
    return false;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(originalUrl);
  } catch (error) {
    console.error('Invalid navigation URL:', originalUrl, error);
    return false;
  }

  if (!window.scramjetController) {
    tabs[tabId].pendingUrl = parsedUrl.href;
    return true;
  }

  let frame = document.getElementById(`proxy-frame-${tabId}`);
  if (!frame) {
    const container = document.getElementById('proxy-frames-container');
    if (!container) {
      console.error('Proxy frames container not found');
      return false;
    }
    frame = window.createProxyFrame(tabId, container);
  }

  const scramjetFrame = window.scramjetFrames?.[tabId];
  if (!scramjetFrame) {
    console.error('Scramjet frame is not ready:', tabId);
    return false;
  }

  if (!isHistoryNavigation) window.glintSuggestions?.recordVisit(parsedUrl.href);
  tabs[tabId].url = parsedUrl.href;
  tabs[tabId].title = window.getWebsiteName(parsedUrl.href);
  tabs[tabId].isNewTab = false;
  tabs[tabId].isInternalPage = false;
  tabs[tabId].isHistoryNavigation = isHistoryNavigation;
  window.saveTabsToStorage(true);

  const tabTitle = document.querySelector(`.tab[data-tab-id="${tabId}"] .tab-title`);
  if (tabTitle) tabTitle.textContent = tabs[tabId].title;

  if (!isHistoryNavigation) window.addToHistory(tabId, parsedUrl.href);

  if (addressBarInput && window.activeTabId === tabId) {
    addressBarInput.value = parsedUrl.href;
  }

  showProxyFrame(tabId, frame);
  frame.classList.add('loading');

  try {
    window.glintDevtools?.onNavigation(tabId);
    scramjetFrame.go(parsedUrl.href);
    return true;
  } catch (error) {
    frame.classList.remove('loading');
    tabs[tabId].isHistoryNavigation = false;
    console.error('Navigation failed:', parsedUrl.href, error);
    return false;
  }
}

function handleSearch(searchTerm, tabId) {
  if (!searchTerm || !tabId) return;

  if (/^glint:\/\//i.test(searchTerm)) {
    navigateTo(searchTerm, tabId);
    return;
  }

  const url = window.glintSearchEngines?.resolveUrl(
    searchTerm,
    window.glintSettings?.searchEngine
  );
  if (url) navigateTo(url, tabId);
}

function updateNavigationButtons() {
  const tabId = window.activeTabId || 'newtab';
  const backButton = document.querySelector('.back-btn');
  const forwardButton = document.querySelector('.forward-btn');

  if (backButton) backButton.disabled = !window.getPreviousUrl?.(tabId);
  if (forwardButton) forwardButton.disabled = !window.getNextUrl?.(tabId);
}

function initNavigationControls() {
  const tabs = window.tabs || {};
  const addressBarInput = document.querySelector('.address-bar-input');
  const mainSearchInput = document.querySelector('.main-search-input');

  document.querySelector('.back-btn')?.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();

    const tabId = window.activeTabId || 'newtab';
    const previousUrl = window.getPreviousUrl?.(tabId);
    if (!previousUrl || !tabs[tabId]) return false;

    if (navigateTo(previousUrl, tabId, true)) window.moveHistoryBack(tabId);
    return false;
  });

  document.querySelector('.forward-btn')?.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();

    const tabId = window.activeTabId || 'newtab';
    const nextUrl = window.getNextUrl?.(tabId);
    if (!nextUrl || !tabs[tabId]) return false;

    if (navigateTo(nextUrl, tabId, true)) window.moveHistoryForward(tabId);
    return false;
  });

  document.querySelector('.reload-btn')?.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();

    const tabId = window.activeTabId || 'newtab';
    const frame = window.scramjetFrames?.[tabId];
    if (tabs[tabId]?.isInternalPage) {
      window.showInternalPage?.(tabId);
      if (tabs[tabId]?.url?.startsWith('glint://search')) window.reloadMiniSearchPage?.(tabId);
    } else if (frame && tabs[tabId]?.url) {
      document.getElementById(`proxy-frame-${tabId}`)?.classList.add('loading');
      frame.reload();
    } else {
      if (mainSearchInput) mainSearchInput.value = '';
      if (addressBarInput) addressBarInput.value = '';
    }
    return false;
  });

  updateNavigationButtons();
}

window.navigateTo = navigateTo;
window.handleSearch = handleSearch;
window.updateNavigationButtons = updateNavigationButtons;
window.initNavigationControls = initNavigationControls;
