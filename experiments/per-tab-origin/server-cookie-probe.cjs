// Optional external compatibility probe. Requires httpbin.org to be reachable.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.goto('http://glint.localhost:8081/');
    await page.waitForFunction(() => !!window.scramjetController);
    const tabId = await page.evaluate(() => window.activeTabId);
    const origin = 'https://httpbin.org';
    const cookieKey = 'glint_isolation_cookie';
    const cookieValue = 'server';
    const readServerCookie = async () => {
      for (let i = 0; i < 120; i++) {
        const frame = page.frames().find(item => item.url().includes('/~/sj/') &&
          item.url().includes('httpbin.org%2Fcookies'));
        if (frame) {
          const text = await frame.evaluate(() => document.body?.innerText).catch(() => null);
          if (text?.includes('"cookies"')) return JSON.parse(text).cookies[cookieKey] ?? null;
        }
        await page.waitForTimeout(100);
      }
      throw new Error('Proxied httpbin cookie response did not load');
    };
    await page.evaluate(({ tabId, url }) => window.navigateTo(url, tabId), {
      tabId, url: `${origin}/cookies/set?${cookieKey}=${cookieValue}`
    });
    assert.equal(await readServerCookie(), cookieValue);
    await page.evaluate(id => window.navigateTo('https://example.com/', id), tabId);
    await page.waitForTimeout(1000);
    await page.evaluate(({ tabId, url }) => window.navigateTo(url, tabId), {
      tabId, url: `${origin}/cookies`
    });
    assert.equal(await readServerCookie(), cookieValue);
    await page.reload();
    assert.equal(await readServerCookie(), cookieValue);
    console.log(JSON.stringify({ serverSetCookieSurvivedSiteChange: true,
      serverSetCookieSurvivedShellReload: true }));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
