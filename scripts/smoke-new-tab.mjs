import assert from 'node:assert/strict';
import { chromium } from '../vendor/MiniSearch/node_modules/playwright/index.mjs';

const base = process.env.GLINT_SMOKE_URL || 'http://127.0.0.1:8081/';
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  const state = () => page.evaluate(() => ({
    tab: window.activeTabId,
    count: document.querySelectorAll('.tabs > .tab').length,
    focused: document.activeElement === document.querySelector('.address-bar-input'),
    value: document.querySelector('.address-bar-input')?.value,
  }));
  await page.locator('.new-tab-btn').click();
  await page.waitForTimeout(100);
  assert.deepEqual(await state(), { tab: 'tab-1', count: 2, focused: true, value: '' });
  await page.locator('.address-bar-input').fill('how to');
  await page.waitForTimeout(350);
  assert.equal(await page.locator('#address-suggestions').isVisible(), true);
  assert.equal((await state()).value, 'how to');
  await page.keyboard.press('Control+t');
  await page.waitForTimeout(100);
  assert.deepEqual(await state(), { tab: 'tab-2', count: 3, focused: true, value: '' });
  await page.keyboard.press('Meta+t');
  await page.waitForTimeout(100);
  assert.deepEqual(await state(), { tab: 'tab-3', count: 4, focused: true, value: '' });
  await page.locator('.main-search-input').focus();
  await page.evaluate(() => window.createNewTab({ focusAddressBar: false }));
  await page.waitForTimeout(100);
  assert.equal((await state()).focused, false);
  console.log('New-tab address bar focus and autocomplete smoke test passed.');
} finally {
  await browser.close();
}
