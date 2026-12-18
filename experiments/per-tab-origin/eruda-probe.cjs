const assert = require('node:assert/strict');
const playwright = require('playwright-core');

async function siteFrame(page, host, target = '') {
  for (let i = 0; i < 100; i++) {
    const frame = page.frames().find(item => item.url().startsWith(`http://${host}:8081/~/sj/`) &&
      (!target || decodeURIComponent(item.url()).includes(target)));
    if (frame) return frame;
    await page.waitForTimeout(100);
  }
  throw new Error(`No site frame for ${host}`);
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
    const enabled = await page.evaluate(async () => window.glintDevtools.ready);
    assert.equal(enabled, true, 'Probe requires the development build');
    const firstId = await page.evaluate(() => window.activeTabId);
    await page.evaluate(id => window.navigateTo('https://example.com/', id), firstId);
    await page.waitForFunction(id => window.tabs[id]?.title === 'Example Domain', firstId);
    const firstHost = await page.evaluate(id => `tab-${window.tabs[id].originId}.localhost`, firstId);
    const first = await siteFrame(page, firstHost);
    assert.equal(await page.evaluate(() => window.glintDevtools.toggleActive()), true);
    await first.waitForFunction(() => !!window.eruda?.get, null, { timeout: 15000 });
    const tools = await first.evaluate(() => ['console', 'elements', 'network', 'resources']
      .map(name => ({ name, present: !!window.eruda.get(name) })));
    assert.ok(tools.every(tool => tool.present));
    const panelCheck = await first.evaluate(async () => {
      const marker = 'glint-eruda-console-probe';
      console.log(marker);
      await new Promise(resolve => setTimeout(resolve, 100));
      const consoleText = window.eruda.get('console')._$logs?.text();
      const node = document.createElement('div');
      node.id = 'glint-eruda-elements-probe';
      document.body.appendChild(node);
      localStorage.setItem('glint-eruda-resource-probe', 'present');
      try { await fetch('https://example.com/?glint-eruda-network-probe=1'); } catch {}
      window.eruda.show('resources');
      return {
        consoleText,
        elementText: window.eruda.get('elements')._$domViewer?.text(),
        networkCount: Object.keys(window.eruda.get('network')._requests || {}).length,
        networkKeys: Object.keys(window.eruda.get('network')._requests || {}).slice(-5),
        resourceText: window.eruda.get('resources')._$localStorage?.text(),
        resourceData: window.eruda.get('resources')._localStorage?._storeData
      };
    });
    assert.match(panelCheck.consoleText, /glint-eruda-console-probe/);
    assert.match(panelCheck.elementText, /glint-eruda-elements-probe/);
    assert.ok(panelCheck.networkCount > 0);
    assert.ok(panelCheck.resourceData.some(item =>
      item.key === 'glint-eruda-resource-probe' && item.val === 'present'));
    console.log('Panel behavior probe:', JSON.stringify({
      consoleCaptured: true, elementsUpdated: true, networkCount: panelCheck.networkCount,
      resourceData: panelCheck.resourceData
    }));
    assert.equal(await page.evaluate(() => !!window.eruda), false);
    const secondId = await page.evaluate(() => window.createNewTab({ focusAddressBar: false }));
    await page.evaluate(id => window.navigateTo('https://en.wikipedia.org/wiki/Main_Page', id), secondId);
    await page.waitForFunction(id => window.tabs[id]?.title.includes('Wikipedia'), secondId);
    const secondHost = await page.evaluate(id => `tab-${window.tabs[id].originId}.localhost`, secondId);
    const second = await siteFrame(page, secondHost);
    assert.equal(await second.evaluate(() => !!window.eruda), false);
    assert.equal(await page.evaluate(() => window.glintDevtools.toggleActive()), true);
    await second.waitForFunction(() => !!window.eruda?.get, null, { timeout: 15000 });
    assert.equal(await first.evaluate(() => !!window.eruda?.get), true);
    const otherTabMarker = 'glint-other-tab-network-probe';
    await second.evaluate(async marker => {
      try { await fetch(`https://en.wikipedia.org/wiki/Main_Page?${marker}=1`); } catch {}
    }, otherTabMarker);
    const firstNetworkSawOtherTab = await first.evaluate(marker =>
      Object.values(window.eruda.get('network')._requests || {})
        .some(request => JSON.stringify(request).includes(marker)), otherTabMarker);
    assert.equal(firstNetworkSawOtherTab, false);
    await page.evaluate(id => window.setActiveTab(id), firstId);
    await page.evaluate(id => window.navigateTo('https://example.org/', id), firstId);
    const navigatedFirst = await siteFrame(page, firstHost, 'example.org');
    await navigatedFirst.waitForFunction(() => !!window.eruda?.get, null, { timeout: 15000 });
    assert.equal(await navigatedFirst.evaluate(() => !!window.eruda.get('elements')), true);
    await page.evaluate(id => window.closeTab(id), firstId);
    assert.equal(await page.evaluate(id => !!window.tabs[id], firstId), false);
    assert.equal(await second.evaluate(() => !!window.eruda?.get), true);
    console.log(JSON.stringify({ panelObjects: tools, shellInspectorAbsent: true,
      secondTabStartsClean: true, inspectorNetworkSeparate: true,
      navigationRecreatedInspector: true,
      closeKeepsOtherInspector: true }, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
