const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

async function ready(page) {
  await page.goto('http://glint.localhost:8081/');
  await page.waitForFunction(() => !!window.scramjetController);
}

async function origin(page) {
  await page.waitForFunction(() => !!window.tabs?.[window.activeTabId]?.originId &&
    !!window.scramjetFrames?.[window.activeTabId]);
  return page.evaluate(() => window.tabs[window.activeTabId].originId);
}
async function siteFrame(page, host) {
  for (let i = 0; i < 100; i++) {
    const frame = page.frames().find(item => item.url().startsWith(`http://${host}:8081/~/sj/`));
    if (frame) return frame;
    await page.waitForTimeout(100);
  }
  throw new Error(`No proxied site loaded on ${host}`);
}

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext();
    const first = await context.newPage();
    await ready(first);
    await first.evaluate(() => window.navigateTo('https://example.com/', window.activeTabId));
    await first.waitForFunction(() => window.tabs?.[window.activeTabId]?.title === 'Example Domain');
    const firstOrigin = await origin(first);
    const second = await context.newPage();
    await ready(second);
    await second.waitForFunction(firstOrigin => window.tabs?.[window.activeTabId]?.originId !== firstOrigin &&
      !!window.scramjetFrames?.[window.activeTabId], firstOrigin);
    const secondOrigin = await origin(second);
    assert.notEqual(firstOrigin, secondOrigin);
    assert.equal(await origin(first), firstOrigin);
    const firstSiteHost = `tab-${firstOrigin}.localhost`;
    const secondSiteHost = `tab-${secondOrigin}.localhost`;
    await first.waitForFunction(host => document.querySelector('.proxy-frame')?.src.includes(host), firstSiteHost);
    await second.waitForFunction(host => document.querySelector('.proxy-frame')?.src.includes(host), secondSiteHost);
    await siteFrame(first, firstSiteHost);
    await siteFrame(second, secondSiteHost);
    await first.evaluate(() => window.closeTab(window.activeTabId));
    await first.waitForFunction(async oldOrigin => {
      const locks = await navigator.locks.query();
      return !locks.held.some(lock => lock.name === `glint-tab-origin:${oldOrigin}`);
    }, firstOrigin);
    console.log(JSON.stringify({ firstOrigin, secondOrigin, distinctAcrossWindows: true,
      bothWebsitesLoaded: true, closedOriginLockReleased: true }, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
