// Browser integration check for the development-only Eruda feature.
// Requires a local Glint development server on port 8081 and playwright-core
// installed under /tmp/glint-devtools. Does not change production data.
const { chromium } = require('/tmp/glint-devtools/node_modules/playwright-core');
const assert = require('node:assert/strict');

async function proxyFrame(page, marker) {
  for (let i = 0; i < 120; i++) {
    const frame = page.frames().find((candidate) => candidate.url().includes(marker));
    if (frame) { await frame.waitForFunction(() => document.readyState === 'complete'); return frame; }
    await page.waitForTimeout(250);
  }
  throw new Error(`Proxied page did not load: ${marker}`);
}

async function toggleFromMenu(page) {
  await page.locator('.menu-btn').click();
  await page.locator('[data-menu-open="tools"]').click();
  const button = page.locator('#menu-devtools');
  assert.equal(await button.isVisible(), true);
  assert.equal(await button.isEnabled(), true);
  await button.click();
}

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.GLINT_CHROMIUM || '/home/codespace/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell',
    headless: true, args: ['--no-sandbox']
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto('http://127.0.0.1:8081/');
    await page.waitForFunction(() => window.glintDevtools?.isEnabled() && !!window.scramjetController);
    assert.equal(await page.locator('#menu-devtools').isHidden(), true); // menu closed
    const firstTab = await page.evaluate(() => window.activeTabId);
    await page.evaluate((id) => window.navigateTo('https://example.com/', id), firstTab);
    const example = await proxyFrame(page, 'example.com');
    await toggleFromMenu(page);
    await page.waitForFunction((id) => window.glintDevtools.isOpen(id), firstTab);
    await example.waitForFunction(() => !!document.querySelector('#eruda'), { timeout: 10000 });
    const exampleTools = await example.evaluate(() => ({
      title: document.title,
      root: !!document.querySelector('#eruda'),
      panels: ['console', 'elements', 'network', 'resources'].every((name) => !!window.eruda?.get(name))
    }));
    assert.match(exampleTools.title, /Example Domain/);
    assert.equal(exampleTools.root, true);
    assert.equal(exampleTools.panels, true);
    await example.waitForFunction(() => {
      const panel = document.querySelector('#eruda')?.shadowRoot?.querySelector('.eruda-dev-tools');
      return panel && getComputedStyle(panel).display !== 'none';
    });
    await example.evaluate(() => console.log('glint-eruda-console-probe'));
    await example.waitForFunction(() =>
      window.eruda.get('console')._$logs.text().includes('glint-eruda-console-probe'));
    if (process.env.GLINT_DEVTOOLS_SCREENSHOT) {
      await page.waitForTimeout(500);
      await page.screenshot({ path: process.env.GLINT_DEVTOOLS_SCREENSHOT });
    }
    const dynamic = await example.evaluate(() => {
      const node = document.createElement('div');
      node.id = 'glint-live-dom-probe';
      node.textContent = 'dynamic';
      document.body.appendChild(node);
      window.eruda.get('elements').select(node);
      node.style.color = 'rgb(1, 2, 3)';
      return { text: node.textContent, color: getComputedStyle(node).color };
    });
    assert.equal(dynamic.text, 'dynamic');
    assert.equal(dynamic.color, 'rgb(1, 2, 3)');
    await example.evaluate(() => fetch('https://example.com/').catch(() => {}));
    const networkCount = await example.evaluate(() => window.eruda.get('network').requests().length);
    assert.ok(networkCount > 0);
    await example.evaluate(() => {
      localStorage.setItem('glint-eruda-resource-probe', 'temporary');
      window.eruda.show('resources');
    });
    await example.waitForFunction(() =>
      document.querySelector('#eruda')?.shadowRoot?.textContent.includes('glint-eruda-resource-probe'));
    await example.evaluate(() => localStorage.removeItem('glint-eruda-resource-probe'));

    await toggleFromMenu(page);
    await example.waitForFunction(() => !document.querySelector('#eruda'));
    assert.equal(await page.evaluate((id) => window.glintDevtools.isOpen(id), firstTab), false);
    await toggleFromMenu(page);
    assert.equal(await example.evaluate(() => !!document.querySelector('#eruda')), true);

    const secondTab = await page.evaluate(() => window.createNewTab({ focusAddressBar: false }));
    await page.evaluate((id) => window.navigateTo('https://en.wikipedia.org/wiki/Main_Page', id), secondTab);
    const wikipedia = await proxyFrame(page, 'wikipedia.org');
    assert.equal(await wikipedia.evaluate(() => !!document.querySelector('#eruda')), false);
    await toggleFromMenu(page);
    assert.equal(await wikipedia.evaluate(() => !!document.querySelector('#eruda')), true);
    assert.equal(await example.evaluate(() => !!document.querySelector('#eruda')), true);
    await page.evaluate((id) => window.setActiveTab(id), firstTab);
    assert.equal(await page.evaluate((id) => window.glintDevtools.isOpen(id), firstTab), true);
    assert.equal(await page.evaluate((id) => window.glintDevtools.isOpen(id), secondTab), true);
    await example.waitForFunction(() => {
      const panel = document.querySelector('#eruda')?.shadowRoot?.querySelector('.eruda-dev-tools');
      return panel && getComputedStyle(panel).display !== 'none';
    });
    await wikipedia.waitForFunction(() =>
      getComputedStyle(document.querySelector('#eruda').shadowRoot.querySelector('.eruda-dev-tools')).display === 'none');

    await page.evaluate((id) => window.navigateTo('https://react.dev/', id), firstTab);
    const react = await proxyFrame(page, 'react.dev');
    await react.waitForFunction(() => !!document.querySelector('#eruda'));
    assert.equal(await react.evaluate(() => !!window.eruda.get('elements')), true);
    await page.evaluate((id) => window.closeTab(id), firstTab);
    assert.equal(await page.evaluate((id) => window.glintDevtools.isOpen(id), firstTab), false);
    assert.equal(await page.locator(`#proxy-frame-${firstTab}`).count(), 0);

    const thirdTab = await page.evaluate(() => window.createNewTab({ focusAddressBar: false }));
    await page.evaluate((id) => window.navigateTo('https://example.com/', id), thirdTab);
    const reopened = await proxyFrame(page, 'example.com');
    await toggleFromMenu(page);
    assert.equal(await reopened.evaluate(() => !!document.querySelector('#eruda')), true);

    console.log(JSON.stringify({ passed: true, sites: ['example.com', 'Wikipedia', 'React'],
      panels: ['Console', 'Elements', 'Network', 'Resources'], networkCount,
      tabSwitch: true, navigation: true, closeAndReopen: true }, null, 2));
  } finally { await browser.close(); }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
