// Temporary browser probe for the isolation branch; never treats this as a production pass.
const assert = require('node:assert/strict');
const playwright = require('playwright-core');
async function waitForSiteFrame(page, host, target = '') {
  for (let attempt = 0; attempt < 100; attempt++) {
    const frame = page.frames().find(item => item.url().startsWith(`http://${host}:8081/~/sj/`) &&
      (!target || (decodeURIComponent(item.url()).includes(target) &&
        item.parentFrame()?.url().includes(encodeURIComponent(target)))));
    if (frame) return frame;
    await page.waitForTimeout(100);
  }
  throw new Error(`No proxied site frame loaded on ${host}`);
}
async function waitForRuntimeFrame(page, host, target) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const frame = page.frames().find(item => item.url().startsWith(`http://${host}:8081/tab-runtime/`) &&
      item.url().includes(target));
    if (frame) return frame;
    await page.waitForTimeout(100);
  }
  throw new Error(`No tab runtime for ${target} loaded on ${host}`);
}

(async () => {
  const browser = await playwright[process.env.GLINT_BROWSER || 'chromium'].launch({
    headless: true,
    ...(process.env.GLINT_BROWSER_PATH ? { executablePath: process.env.GLINT_BROWSER_PATH } : {}),
    args: ['--no-sandbox']
  });
  try {
    const page = await browser.newPage();
    await page.goto('http://glint.localhost:8081/');
    await page.waitForFunction(() => !!window.scramjetController);
    const firstId = await page.evaluate(() => window.activeTabId);
    await page.evaluate(id => window.navigateTo('https://example.com/', id), firstId);
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => Object.values(window.tabs).some(tab => tab.title === 'Example Domain'));
    const secondId = await page.evaluate(() => window.createNewTab({ focusAddressBar: false }));
    await page.evaluate(id => window.navigateTo('https://en.wikipedia.org/wiki/Main_Page', id), secondId);
    await page.waitForFunction(() => Object.values(window.tabs).some(tab => tab.title.includes('Wikipedia')));
    const ids = await page.evaluate(({ firstId, secondId }) => ({
      first: window.tabs[firstId].originId, second: window.tabs[secondId].originId
    }), { firstId, secondId });
    assert.notEqual(ids.first, ids.second);
    const hostA = `tab-${ids.first}.localhost`;
    const hostB = `tab-${ids.second}.localhost`;
    const siteA = await waitForSiteFrame(page, hostA);
    const siteB = await waitForSiteFrame(page, hostB);
    const access = await siteA.evaluate(() => {
      const check = action => { try { return { denied: false, value: action() }; }
        catch (error) { return { denied: error.name === 'SecurityError', error: error.name }; } };
      return {
        shellDom: check(() => top.document.title),
        shellStorage: check(() => top.localStorage.length),
        shellCookies: check(() => top.document.cookie),
        siblingDom: check(() => top.document.querySelectorAll('iframe')[1].contentDocument.title),
        runtimeVisible: check(() => parent.document.title)
      };
    });
    assert.equal(access.shellDom.denied, true);
    assert.equal(access.shellStorage.denied, true);
    assert.equal(access.shellCookies.denied, true);
    assert.equal(access.siblingDom.denied, true);
    const runtimeA = page.frames().find(frame => frame.url().startsWith(`http://${hostA}:8081/tab-runtime/`));
    const runtimeB = page.frames().find(frame => frame.url().startsWith(`http://${hostB}:8081/tab-runtime/`));
    await runtimeA.evaluate(() => {
      localStorage.setItem('glint-isolation-probe', 'a-only');
      sessionStorage.setItem('glint-isolation-probe', 'a-session');
      document.cookie = 'glint_isolation_host=a-only; Path=/';
      document.cookie = 'glint_isolation_domain=shared; Domain=localhost; Path=/';
    });
    const storageB = await runtimeB.evaluate(() => ({
      local: localStorage.getItem('glint-isolation-probe'),
      session: sessionStorage.getItem('glint-isolation-probe'),
      cookie: document.cookie
    }));
    assert.equal(storageB.local, null);
    assert.equal(storageB.session, null);
    assert.doesNotMatch(storageB.cookie, /glint_isolation_(?:host|domain)/);
    const writeIdb = await runtimeA.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('glint-tab-isolation-probe', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('values');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise((resolve, reject) => {
        const transaction = db.transaction('values', 'readwrite');
        transaction.objectStore('values').put('a-only', 'key');
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error);
      });
      db.close();
      return true;
    });
    assert.equal(writeIdb, true);
    const readIdbB = await runtimeB.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('glint-tab-isolation-probe', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('values');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const value = await new Promise((resolve, reject) => {
        const request = db.transaction('values').objectStore('values').get('key');
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error);
      });
      db.close();
      return value;
    });
    assert.equal(readIdbB, null);
    const workerA = await runtimeA.evaluate(() => navigator.serviceWorker.controller?.scriptURL);
    const workerB = await runtimeB.evaluate(() => navigator.serviceWorker.controller?.scriptURL);
    assert.ok(workerA?.startsWith(`http://${hostA}:8081/tab-sw.js`));
    assert.ok(workerB?.startsWith(`http://${hostB}:8081/tab-sw.js`));
    await runtimeB.evaluate(() => {
      window.glintIsolationChannelReceived = false;
      window.glintIsolationChannel = new BroadcastChannel('glint-isolation-probe');
      window.glintIsolationChannel.onmessage = () => { window.glintIsolationChannelReceived = true; };
    });
    await runtimeA.evaluate(() => {
      const channel = new BroadcastChannel('glint-isolation-probe');
      channel.postMessage('from-a');
      channel.close();
    });
    await page.waitForTimeout(300);
    assert.equal(await runtimeB.evaluate(() => {
      window.glintIsolationChannel.close();
      return window.glintIsolationChannelReceived;
    }), false);
    const shellCookie = await page.evaluate(() => document.cookie);
    assert.doesNotMatch(shellCookie, /glint_isolation_(?:host|domain)/);
    const siteCookieA = await siteA.evaluate(() => {
      document.cookie = 'glint_virtual_site_cookie=a-only; Path=/';
      return document.cookie;
    });
    assert.match(siteCookieA, /glint_virtual_site_cookie=a-only/);
    const siteCookieB = await siteB.evaluate(() => document.cookie);
    assert.doesNotMatch(siteCookieB, /glint_virtual_site_cookie/);
    const privateApiViaWisp = await siteA.evaluate(async () => {
      try {
        const response = await fetch('http://127.0.0.1:8081/api/about/metadata');
        return { status: response.status, body: (await response.text()).slice(0, 160) };
      } catch (error) { return { error: String(error) }; }
    });
    assert.notEqual(privateApiViaWisp.status, 200);
    await page.waitForTimeout(1000);
    await siteA.evaluate(secondId => top.postMessage({ type: 'glint:tab-navigated', tabId: secondId, url: 'https://forged.example/' }, '*'), secondId);
    await page.waitForTimeout(100);
    assert.notEqual(await page.evaluate(id => window.tabs[id].url, secondId), 'https://forged.example/');
    const staleMessage = await runtimeA.evaluate(() => ({
      generation: new URL(location.href).searchParams.get('generation'),
      url: new URL(location.href).searchParams.get('url')
    }));
    await page.evaluate(id => window.navigateTo('https://example.org/', id), firstId);
    await page.waitForFunction(id => window.tabs[id]?.url === 'https://example.org/', firstId);
    const freshRuntimeA = await waitForRuntimeFrame(page, hostA, 'example.org');
    await freshRuntimeA.evaluate(staleMessage => {
      parent.postMessage({ type: 'glint:tab-navigated',
        generation: staleMessage.generation, url: 'https://forged.example/' }, '*');
    }, staleMessage);
    await page.waitForTimeout(100);
    assert.notEqual(await page.evaluate(id => window.tabs[id].url, firstId), 'https://forged.example/');
    await page.evaluate(id => window.navigateTo('https://example.com/', id), firstId);
    const currentSiteA = await waitForSiteFrame(page, hostA, 'https://example.com/');
    await currentSiteA.waitForFunction(() => document.cookie.includes('glint_virtual_site_cookie=a-only'), null,
      { timeout: 5000 });
    const returnedCookie = await currentSiteA.evaluate(() => document.cookie);
    assert.match(returnedCookie, /glint_virtual_site_cookie=a-only/);
    const blockedRoute = await page.request.get(`http://${hostA}:8081/api/about/metadata`);
    assert.equal(blockedRoute.status(), 404);
    const unsafeTitle = '<img src=x onerror="window.glintShellScriptRan=true">';
    const titleResult = await page.evaluate(unsafeTitle => {
      const element = createTabElement('isolation-title-probe', { title: unsafeTitle, favicon: '' });
      document.body.appendChild(element);
      const result = { text: element.querySelector('.tab-title')?.textContent,
        injectedImage: !!element.querySelector('.tab-title img') };
      element.remove();
      return result;
    }, unsafeTitle);
    assert.equal(titleResult.text, unsafeTitle);
    assert.equal(titleResult.injectedImage, false);
    assert.equal(await page.evaluate(() => window.glintShellScriptRan), undefined);
    await page.reload();
    await page.waitForFunction(id => window.tabs?.[id]?.originId &&
      Object.keys(window.scramjetFrames || {}).includes(id), firstId);
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.tab-title'))
      .some(element => element.textContent === 'Example Domain'));
    const restoredIds = await page.evaluate(({ firstId, secondId }) => ({
      first: window.tabs[firstId]?.originId, second: window.tabs[secondId]?.originId
    }), { firstId, secondId });
    assert.deepEqual(restoredIds, ids);
    const restoredSiteA = await waitForSiteFrame(page, hostA, 'https://example.com/');
    const restoredCookie = await restoredSiteA.evaluate(() => document.cookie);
    assert.match(restoredCookie, /glint_virtual_site_cookie=a-only/);
    await page.evaluate(({ firstId, secondId }) => {
      window.tabs[secondId].originId = window.tabs[firstId].originId;
      window.saveTabsToStorage(true);
    }, { firstId, secondId });
    await page.reload();
    await page.waitForFunction(({ firstId, secondId }) =>
      !!window.scramjetFrames?.[firstId] && !!window.scramjetFrames?.[secondId],
      { firstId, secondId });
    const afterDuplicateRestore = await page.evaluate(({ firstId, secondId }) => ({
      first: window.tabs[firstId]?.originId, second: window.tabs[secondId]?.originId
    }), { firstId, secondId });
    assert.notEqual(afterDuplicateRestore.first, afterDuplicateRestore.second);
    await page.evaluate(id => window.closeTab(id), firstId);
    const afterClose = await page.evaluate(({ firstId, secondId }) => ({
      closedTabExists: !!window.tabs[firstId],
      closedFrameExists: !!document.getElementById(`proxy-frame-${firstId}`),
      survivingOrigin: window.tabs[secondId]?.originId
    }), { firstId, secondId });
    assert.equal(afterClose.closedTabExists, false);
    assert.equal(afterClose.closedFrameExists, false);
    assert.equal(afterClose.survivingOrigin, afterDuplicateRestore.second);
    const remainingSite = await waitForSiteFrame(page, `tab-${afterDuplicateRestore.second}.localhost`);
    await remainingSite.evaluate(firstId => top.postMessage({ type: 'glint:tab-navigated',
      tabId: firstId, url: 'https://forged.example/' }, '*'), firstId);
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(id => window.tabs[id], firstId), undefined);
    console.log(JSON.stringify({ directAccess: access, separateStorageAndCookies: true,
      virtualSiteCookiesSeparate: true, indexedDbSeparate: true,
      serviceWorkerOriginsSeparate: true, broadcastChannelsSeparate: true,
      forgedSiteMessageRejected: true,
      staleGenerationRejected: true, restoredTitleEscaped: true, tabServerRouteBlocked: true,
      privateApiViaWispBlocked: true,
      originAndVirtualCookieRestored: true, duplicateStoredOriginRotated: true,
      closedTabBridgeRevoked: true }, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
