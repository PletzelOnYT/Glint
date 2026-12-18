function createTabElement(tabId, tabData) {
  const newTabElement = document.createElement('div');
  newTabElement.className = 'tab';
  newTabElement.setAttribute('data-tab-id', tabId);

  const isInternalPage = tabData.isInternalPage || window.isInternalPageUrl?.(tabData.url);
  if (tabData.favicon) {
    const favicon = document.createElement('img');
    favicon.src = tabData.favicon;
    favicon.alt = 'Favicon';
    favicon.className = `tab-favicon${isInternalPage ? ' internal-favicon' : ''}`;
    newTabElement.appendChild(favicon);
  } else {
    const placeholder = document.createElement('div');
    placeholder.className = 'tab-favicon-placeholder';
    const logo = document.createElement('img');
    logo.src = 'images/logo.png';
    logo.alt = 'Glint Logo';
    logo.className = 'tab-logo';
    placeholder.appendChild(logo);
    newTabElement.appendChild(placeholder);
  }
  const title = document.createElement('span');
  title.className = 'tab-title';
  title.textContent = tabData.title || 'New Tab';
  newTabElement.appendChild(title);
  const close = document.createElement('span');
  close.className = 'tab-close';
  const closeIcon = document.createElement('i');
  closeIcon.className = 'fas fa-times';
  close.appendChild(closeIcon);
  newTabElement.appendChild(close);

  return newTabElement;
}

function createNewTab(options = {}) {
  const tabs = window.tabs || {};
  const tabCounter = window.tabCounter || 1;
  const tabId = `tab-${tabCounter}`;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
  window.tabCounter = tabCounter + 1;

  tabs[tabId] = {
    url: '',
    title: 'New Tab',
    favicon: '',
    isNewTab: true,
    isHistoryNavigation: false
  };

  window.initTabHistory(tabId);

  const tabsContainer = document.querySelector('.tabs');
  const newTabElement = createTabElement(tabId, tabs[tabId]);
  if (!reducedMotion) newTabElement.classList.add('tab-opening');
  tabsContainer.insertBefore(newTabElement, document.querySelector('.new-tab-btn'));
  initializeTab(newTabElement);

  if (window.scramjetController) {
    window.createProxyFrame(tabId, document.getElementById('proxy-frames-container'));
  }

  window.setActiveTab(tabId);
  window.updateTabDividers(reducedMotion ? null : newTabElement);

  if (options.focusAddressBar !== false) {
    requestAnimationFrame(() => {
      if (window.activeTabId !== tabId || !tabs[tabId]?.isNewTab) return;
      const addressBar = document.querySelector('.address-bar-input');
      addressBar?.focus();
      addressBar?.setSelectionRange(0, 0);
    });
  }

  if (!reducedMotion) {
    void newTabElement.offsetWidth;
    requestAnimationFrame(() => {
      if (newTabElement.isConnected) newTabElement.classList.remove('tab-opening');
    });
  }

  window.saveTabsToStorage(true);

  return tabId;
}

function initializeTab(tabElement) {
  const tabId = tabElement.getAttribute('data-tab-id');

  tabElement.addEventListener('click', (e) => {
    if (e.target.closest('.tab-close')) return;
    window.setActiveTab(tabId);
  });

  const closeButton = tabElement.querySelector('.tab-close');
  closeButton.addEventListener('click', (e) => {
    e.stopPropagation();
    closeTab(tabId);
  });

  tabElement.addEventListener('pointerdown', window.handleTabPointerDown);
}

function closeTab(tabId) {
  const tabs = window.tabs || {};
  const activeTabId = window.activeTabId || 'newtab';
  const tabElement = document.querySelector(`.tab[data-tab-id="${tabId}"]`);
  if (!tabElement || tabElement.classList.contains('closing')) return;
  window.glintDevtools?.onTabClosed(tabId);

  const isActive = activeTabId === tabId;
  let nextActiveTabId = null;
  const liveTabs = Array.from(document.querySelectorAll('.tabs > .tab:not(.closing)'));

  if (isActive) {
    const currentIndex = liveTabs.indexOf(tabElement);

    if (currentIndex > 0) {
      nextActiveTabId = liveTabs[currentIndex - 1].getAttribute('data-tab-id');
    } else if (currentIndex >= 0 && currentIndex < liveTabs.length - 1) {
      nextActiveTabId = liveTabs[currentIndex + 1].getAttribute('data-tab-id');
    }
  }

  tabElement.classList.add('closing');
  tabElement.setAttribute('aria-hidden', 'true');
  tabElement.inert = true;
  const adjacentDivider = tabElement.previousElementSibling?.classList.contains('tab-divider')
    ? tabElement.previousElementSibling
    : tabElement.nextElementSibling?.classList.contains('tab-divider')
      ? tabElement.nextElementSibling
      : null;
  adjacentDivider?.classList.add('tab-divider-closing');

  window.closeTabRuntime?.(tabId);
  document.getElementById(`minisearch-frame-${tabId}`)?.remove();

  const scramjetFrame = window.scramjetFrames?.[tabId];
  if (scramjetFrame) {
    const frameIndex = window.scramjetController?.frames.indexOf(scramjetFrame) ?? -1;
    if (frameIndex >= 0) window.scramjetController.frames.splice(frameIndex, 1);
    delete window.scramjetFrames[tabId];
  }

  if (tabs[tabId]?.navigationMonitor) {
    clearInterval(tabs[tabId].navigationMonitor);
  }

  delete tabs[tabId];

  const remainingTabs = liveTabs.filter((tab) => tab !== tabElement);
  if (remainingTabs.length === 0) {
    createNewTab();
  } else if (isActive && nextActiveTabId) {
    window.setActiveTab(nextActiveTabId);
  }

  window.saveTabsToStorage(true);

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
  let removalTimer;
  let removed = false;
  const finishClose = () => {
    if (removed) return;
    removed = true;
    clearTimeout(removalTimer);
    tabElement.removeEventListener('transitionend', onCloseTransitionEnd);
    tabElement.remove();
    window.updateTabDividers();
  };
  const onCloseTransitionEnd = (event) => {
    if (event.target === tabElement && event.propertyName === 'flex-grow') {
      finishClose();
    }
  };

  if (reducedMotion) {
    finishClose();
  } else {
    tabElement.addEventListener('transitionend', onCloseTransitionEnd);
    removalTimer = setTimeout(finishClose, 180);
  }
}

function setActiveTab(tabId) {
  window.dispatchEvent(new Event('glint:tab-changed'));
  const tabs = window.tabs || {};
  const prevTabId = window.activeTabId || 'newtab';
  const newTabPage = document.querySelector('.new-tab-page');
  const addressBarInput = document.querySelector('.address-bar-input');
  const proxyFramesContainer = document.getElementById('proxy-frames-container');

  window.activeTabId = tabId;
  window.glintDevtools?.onTabChanged(prevTabId, tabId);
  window.updateInternalPageIdentity?.();

  document.querySelectorAll('.tab').forEach((tab) => {
    const currentTabId = tab.getAttribute('data-tab-id');
    tab.classList.toggle('active', currentTabId === tabId);
  });

  if (tabs[tabId]?.isInternalPage) {
    window.showInternalPage?.(tabId);
    return;
  }

  window.hideInternalPage?.();

  const browserContent = document.querySelector('.browser-content');

  if (tabs[tabId] && tabs[tabId].isNewTab) {
    newTabPage.style.display = 'flex';

    document.querySelectorAll('.proxy-frame').forEach(frame => {
      frame.style.display = 'none';
      frame.classList.remove('visible');
    });

    if (proxyFramesContainer) {
      proxyFramesContainer.classList.remove('active');
      proxyFramesContainer.style.pointerEvents = 'none';
      proxyFramesContainer.style.zIndex = '1';
    }

    if (browserContent) {
      browserContent.classList.remove('frame-active');
    }

    addressBarInput.value = '';
  } else {
    newTabPage.style.display = 'none';

    if (proxyFramesContainer) {
      proxyFramesContainer.classList.add('active');
      proxyFramesContainer.style.pointerEvents = 'auto';
      proxyFramesContainer.style.zIndex = '100';
    }

    document.querySelectorAll('.proxy-frame').forEach(frame => {
      const isActive = frame.id === `proxy-frame-${tabId}`;
      frame.style.display = isActive ? 'block' : 'none';

      if (isActive) {
        frame.classList.add('visible');
        frame.style.pointerEvents = 'auto';

        setTimeout(() => {
          try {
            frame.focus();
            if (frame.contentWindow) {
              frame.contentWindow.focus();
            }
          } catch (e) {
          }
        }, 50);
      } else {
        frame.classList.remove('visible');
      }
    });

    if (browserContent) {
      browserContent.classList.add('frame-active');
    }

    addressBarInput.value = tabs[tabId]?.url || '';
    
    // Apply display overlay for this tab
    if (window.ensureDisplayOverlay) {
      window.ensureDisplayOverlay(tabId);
    }
  }

  window.saveTabsToStorage(true);
  window.updateNavigationButtons?.();
}

function updateTabDividers(openingTab = null) {
  const tabsContainer = document.querySelector('.tabs');
  const existingDividers = Array.from(tabsContainer.querySelectorAll('.tab-divider'));
  const dividersByPair = new Map();
  existingDividers.forEach((divider) => {
    const leftTab = divider.previousElementSibling;
    const rightTab = divider.nextElementSibling;
    if (leftTab?.classList.contains('tab') && rightTab?.classList.contains('tab')) {
      dividersByPair.set(`${leftTab.dataset.tabId}|${rightTab.dataset.tabId}`, divider);
    }
  });

  const tabs = Array.from(tabsContainer.querySelectorAll('.tab:not(.closing)'));
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
  const reservedDividers = new Set();
  const dividersForPair = new Map();

  for (let index = 0; index < tabs.length - 1; index += 1) {
    const pairKey = `${tabs[index].dataset.tabId}|${tabs[index + 1].dataset.tabId}`;
    const divider = dividersByPair.get(pairKey);
    if (divider && !reservedDividers.has(divider)) {
      reservedDividers.add(divider);
      dividersForPair.set(pairKey, divider);
    }
  }

  const availableDividers = existingDividers
    .filter((divider) => !reservedDividers.has(divider) && !divider.classList.contains('tab-divider-closing'))
    .concat(existingDividers.filter(
      (divider) => !reservedDividers.has(divider) && divider.classList.contains('tab-divider-closing')
    ));
  const usedDividers = new Set(reservedDividers);

  for (let index = 0; index < tabs.length - 1; index += 1) {
    const tab = tabs[index];
    const nextTab = tabs[index + 1];
    const pairKey = `${tab.dataset.tabId}|${nextTab.dataset.tabId}`;
    let divider = dividersForPair.get(pairKey);
    const isExistingPair = Boolean(divider);
    if (!divider) divider = availableDividers.find((candidate) => !usedDividers.has(candidate));

    const isNewDivider = !divider;
    if (!divider) divider = document.createElement('div');
    if (!isExistingPair) divider.className = 'tab-divider';
    usedDividers.add(divider);

    if (openingTab === nextTab && isNewDivider && !reducedMotion) {
      divider.className = 'tab-divider tab-divider-opening';
      tab.after(divider);
      void divider.offsetWidth;
      requestAnimationFrame(() => {
        if (divider.isConnected) divider.classList.remove('tab-divider-opening');
      });
    } else {
      tab.after(divider);
    }
  }

  existingDividers.forEach((divider) => {
    if (!usedDividers.has(divider)) divider.remove();
  });
}

window.createTabElement = createTabElement;
window.createNewTab = createNewTab;
window.initializeTab = initializeTab;
window.closeTab = closeTab;
window.setActiveTab = setActiveTab;
window.updateTabDividers = updateTabDividers;
