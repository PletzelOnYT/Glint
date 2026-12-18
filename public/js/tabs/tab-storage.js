let saveTimeout = null;
let pendingSave = false;
const SAVE_DELAY = 500;

function saveTabsToStorage(immediate = false) {
  const tabs = window.tabs || {};
  const activeTabId = window.activeTabId || 'newtab';
  const tabCounter = window.tabCounter || 1;

  pendingSave = true;

  const performSave = () => {
    if (!pendingSave) return;
    pendingSave = false;
    
    try {
      const tabsData = {};
      const domTabIds = Array.from(
        document.querySelectorAll('.tabs > .tab:not(.closing)')
      ).map((tab) => tab.dataset.tabId);
      const domTabIdSet = new Set(domTabIds);
      const orderedTabIds = [
        ...domTabIds.filter((tabId) => tabs[tabId]),
        ...Object.keys(tabs).filter((tabId) => !domTabIdSet.has(tabId))
      ];

      for (const tabId of orderedTabIds) {
        const tabData = tabs[tabId];
        if (tabId === 'newtab' && !tabData.url) continue;
        
        const originalUrl = window.getOriginalUrl?.(tabData.url || '') || tabData.url || '';

        tabsData[tabId] = {
          url: originalUrl,
          title: tabData.title || 'New Tab',
          // External icons live in the bounded IndexedDB favicon cache.
          favicon: originalUrl.startsWith('glint://') ? tabData.favicon || '' : '',
          originId: /^[a-f0-9]{32}$/.test(tabData.originId || '') ? tabData.originId : undefined,
          isNewTab: tabData.isNewTab || false
        };
      }
      
      const saveData = JSON.stringify(tabsData);
      localStorage.setItem('glint_tabs', saveData);
      localStorage.setItem('glint_activeTabId', activeTabId);
      localStorage.setItem('glint_tabCounter', String(tabCounter));
      
    } catch (e) {
      console.error('save tabs error:', e);
    }
    
    saveTimeout = null;
  };

  if (immediate) {
    if (saveTimeout) {
      clearTimeout(saveTimeout);
      saveTimeout = null;
    }
    performSave();
  } else {
    if (!saveTimeout) {
      saveTimeout = setTimeout(performSave, SAVE_DELAY);
    }
  }
}

function restoreTabsFromStorage(createTabElement, initializeTab, createProxyFrame) {
  const tabs = window.tabs || {};
  const tabsContainer = document.querySelector(".tabs");

  try {
    const savedTabs = localStorage.getItem('glint_tabs');
    const savedActiveTabId = localStorage.getItem('glint_activeTabId');
    const savedTabCounter = localStorage.getItem('glint_tabCounter');

    if (savedTabCounter) {
      window.tabCounter = parseInt(savedTabCounter, 10) || 1;
    }

    if (!savedTabs) {
      tabs['newtab'] = {
        url: '',
        title: 'New Tab',
        favicon: '',
        isNewTab: true
      };
      return { tabs, activeTabId: 'newtab' };
    }
    
    const tabsData = JSON.parse(savedTabs);
    
    if (Object.keys(tabsData).length === 0) {
      tabs['newtab'] = {
        url: '',
        title: 'New Tab',
        favicon: '',
        isNewTab: true
      };
      return { tabs, activeTabId: 'newtab' };
    }
    
    const existingNewTab = document.querySelector('.tab[data-tab-id="newtab"]');
    if (existingNewTab) {
      existingNewTab.remove();
      delete tabs['newtab'];
      const newTabFrame = document.getElementById('proxy-frame-newtab');
      if (newTabFrame) newTabFrame.remove();
    }

    for (const [tabId, tabData] of Object.entries(tabsData)) {
      if (/^pletzelgo:\/\//i.test(tabData.url || '')) {
        tabData.url = tabData.url.replace(/^pletzelgo:/i, 'glint:');
      }
      const isInternalPage = window.isInternalPageUrl?.(tabData.url);
      if (!isInternalPage) tabData.favicon = '';
      if (isInternalPage) {
        tabData.url = window.normalizeInternalPageUrl?.(tabData.url) || tabData.url;
        tabData.title = tabData.title?.replace(/pletzelgo/gi, (brand) =>
          /^[A-Z]/.test(brand) ? 'Glint' : 'glint'
        ) || tabData.title;
      }
      tabs[tabId] = { ...tabData, isInternalPage, isHistoryNavigation: false };

      if (!window.tabHistory[tabId]) {
        window.tabHistory[tabId] = [];
        window.tabHistory[tabId].historyIndex = -1;
      }

      if (tabData.url && (isInternalPage ||
          tabData.url.startsWith('http://') || tabData.url.startsWith('https://'))) {
        window.addToHistory?.(tabId, tabData.url);
      }

      const newTabElement = createTabElement(tabId, tabData);
      tabsContainer.insertBefore(newTabElement, document.querySelector('.new-tab-btn'));
      initializeTab(newTabElement);

      if (!isInternalPage) createProxyFrame(tabId);

      if (tabData.url && !tabData.isNewTab) {
        if (tabData.url.startsWith('http://') || tabData.url.startsWith('https://')) {
          tabs[tabId].pendingUrl = tabData.url;
        }
      }
    }

    if (savedActiveTabId && tabs[savedActiveTabId]) {
      window.activeTabId = savedActiveTabId;
    } else if (Object.keys(tabs).length > 0) {
      window.activeTabId = Object.keys(tabs)[0];
    }

  } catch (e) {
    console.error('restore tabs error:', e);
    tabs['newtab'] = {
      url: '',
      title: 'New Tab',
      favicon: '',
      isNewTab: true
    };
  }

  return {
    tabs,
    activeTabId: window.activeTabId || 'newtab'
  };
}

window.addEventListener('beforeunload', () => {
  if (pendingSave) {
    saveTabsToStorage(true);
  }
});

window.saveTabsToStorage = saveTabsToStorage;
window.restoreTabsFromStorage = restoreTabsFromStorage;
