function waitForServiceWorker(worker, registration) {
  if (worker.state === 'activated') return Promise.resolve();

  return new Promise((resolve, reject) => {
    let activationRequested = false;
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out waiting for the service worker to activate'));
    }, 15000);

    const onStateChange = () => {
      if (worker.state === 'activated') {
        cleanup();
        resolve();
      } else if (worker.state === 'redundant') {
        cleanup();
        reject(new Error('The service worker became redundant before activation'));
      } else if (worker.state === 'installed' &&
          registration.waiting === worker && !activationRequested) {
        activationRequested = true;
        worker.postMessage({ type: 'glint:activate' });
      }
    };

    const cleanup = () => {
      clearTimeout(timeout);
      worker.removeEventListener('statechange', onStateChange);
      registration.removeEventListener('updatefound', onUpdateFound);
    };

    const onUpdateFound = () => {
      registration.installing?.addEventListener('statechange', onStateChange);
    };

    worker.addEventListener('statechange', onStateChange);
    registration.addEventListener('updatefound', onUpdateFound);
    onStateChange();
  });
}

function waitForServiceWorkerControl(registration) {
  if (navigator.serviceWorker.controller === registration.active) {
    return Promise.resolve(registration.active);
  }

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('The active service worker did not take control of this page'));
    }, 15000);

    const onControllerChange = () => {
      const activeWorker = registration.active;
      if (activeWorker && navigator.serviceWorker.controller === activeWorker) {
        cleanup();
        resolve(activeWorker);
      }
    };

    const cleanup = () => {
      clearTimeout(timeout);
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      registration.active?.removeEventListener('statechange', onControllerChange);
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    registration.active?.addEventListener('statechange', onControllerChange);
    onControllerChange();
    if (navigator.serviceWorker.controller !== registration.active) {
      (registration.waiting || registration.active)?.postMessage({
        type: registration.waiting ? 'glint:activate' : 'glint:claim-clients'
      });
    }
  });
}

async function registerSW() {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Service workers are not supported by this browser');
  }

  const registration = await navigator.serviceWorker.register('/sw.js', {
    updateViaCache: 'none'
  });

  try {
    await registration.update();
  } catch (error) {
    if (!registration.active) throw error;
    console.warn('Could not check for a service worker update:', error);
  }

  await navigator.serviceWorker.ready;
  const installingWorker = registration.installing || registration.waiting;
  if (installingWorker) await waitForServiceWorker(installingWorker, registration);

  if (!registration.active) {
    throw new Error('No active service worker is registered');
  }
  return waitForServiceWorkerControl(registration);
}

function getWispUrl() {
  const savedWispUrl = localStorage.getItem('glint_wisp')?.trim();
  return savedWispUrl || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/wisp/`;
}

document.addEventListener('DOMContentLoaded', () => {
  const newTabButton = document.querySelector('.new-tab-btn');
  const browserContent = document.querySelector('.browser-content');
  const tabs = window.tabs = {};
  window.activeTabId = 'newtab';
  window.tabCounter = 1;
  window.scramjetFrames = {};

  tabs.newtab = {
    url: '',
    title: 'New Tab',
    favicon: '',
    isNewTab: true,
    isHistoryNavigation: false
  };
  window.initTabHistory('newtab');

  let proxyFramesContainer = document.getElementById('proxy-frames-container');
  if (!proxyFramesContainer) {
    proxyFramesContainer = document.createElement('div');
    proxyFramesContainer.id = 'proxy-frames-container';
    browserContent.appendChild(proxyFramesContainer);
  }

  Object.assign(proxyFramesContainer.style, {
    width: '100%',
    height: '100%',
    position: 'absolute',
    top: '0',
    left: '0',
    pointerEvents: 'none',
    zIndex: '1'
  });

  const restoreTabs = () => {
    const result = window.restoreTabsFromStorage(
      window.createTabElement,
      window.initializeTab,
      (tabId) => {
        if (window.scramjetController) {
          return window.createProxyFrame(tabId, proxyFramesContainer);
        }
      }
    );

    window.activeTabId = result.activeTabId || 'newtab';

    if (!window.isInternalPageUrl?.(tabs[window.activeTabId]?.url) &&
        window.scramjetController &&
        !document.getElementById(`proxy-frame-${window.activeTabId}`)) {
      window.createProxyFrame(window.activeTabId, proxyFramesContainer);
    }

    const saveTabs = window.saveTabsToStorage;
    window.saveTabsToStorage = () => {};
    window.setActiveTab(window.activeTabId);
    window.saveTabsToStorage = saveTabs;
    window.updateTabDividers();
  };

  if (newTabButton) newTabButton.addEventListener('click', window.createNewTab);
  document.addEventListener('keydown', event => {
    if (event.key.toLowerCase() !== 't' || !(event.ctrlKey || event.metaKey) ||
        event.altKey || event.shiftKey || event.defaultPrevented) return;
    event.preventDefault();
    window.createNewTab();
  });
  document.querySelectorAll('.tab').forEach(window.initializeTab);
  window.initNavigationControls();
  restoreTabs();
  window.updateTabDividers();

  window.addEventListener('glint:search', (event) => {
    const searchUrl = event.detail?.searchUrl;
    if (searchUrl) window.handleSearch(searchUrl, window.activeTabId || 'newtab');
  });

  let currentWispUrl = getWispUrl();
  const initializeProxy = async () => {
    let EpoxyTransport;
    let controller;
    try {
      if (!window.$scramjet || !window.$scramjetController?.Controller) {
        throw new Error('Scramjet assets failed to load');
      }

      ({ default: EpoxyTransport } = await import('/epoxy/index.mjs'));
      const serviceworker = await registerSW();
      const transport = new EpoxyTransport({ wisp: getWispUrl() });
      await transport.init();

      controller = new window.$scramjetController.Controller({
        serviceworker,
        transport,
        config: {
          scramjetPath: '/scram/scramjet.js',
          wasmPath: '/scram/scramjet.wasm'
        },
        scramjetConfig: {
          flags: {
            rewriterLogs: false,
            scramitize: false,
            cleanErrors: true
          }
        }
      });
      await controller.wait();
    } catch (error) {
      console.error('Proxy initialization failed:', error);
      if (/Timed out waiting for the service worker to activate|The active service worker did not take control of this page/i.test(error.message)) {
        const recoveryKey = 'glint_service_worker_recovery_attempted';
        try {
          if (sessionStorage.getItem(recoveryKey) !== 'true') {
            sessionStorage.setItem(recoveryKey, 'true');
            console.warn("Resetting Glint's stale service-worker cache once before retrying.");
            window.location.replace('/reset-cache');
          }
        } catch (storageError) {
          console.error('Could not record the service-worker recovery attempt:', storageError);
        }
      }
      return;
    }

    try {
      sessionStorage.removeItem('glint_service_worker_recovery_attempted');
    } catch (error) {
      console.error('Could not clear the service-worker recovery marker:', error);
    }

    window.scramjetController = controller;
    for (const [tabId, tabData] of Object.entries(tabs)) {
      if (!window.isInternalPageUrl?.(tabData.url) &&
          !document.getElementById(`proxy-frame-${tabId}`)) {
        window.createProxyFrame(tabId, proxyFramesContainer);
      }
    }

    for (const [tabId, tabData] of Object.entries(tabs)) {
      if (!tabData.pendingUrl) continue;

      const url = tabData.pendingUrl;
      delete tabData.pendingUrl;
      requestAnimationFrame(() => window.navigateTo(url, tabId));
    }

    document.addEventListener('glint:settings-updated', async () => {
      const wispUrl = getWispUrl();
      if (wispUrl === currentWispUrl) return;

      try {
        const transport = new EpoxyTransport({ wisp: wispUrl });
        await transport.init();
        controller.setTransport(transport);
        currentWispUrl = wispUrl;
      } catch (error) {
        console.error('Could not update the proxy transport:', error);
      }
    });
  };

  initializeProxy();
});
