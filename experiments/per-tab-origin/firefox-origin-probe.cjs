const assert = require('node:assert/strict');
const { firefox } = require('playwright-core');

(async () => {
  const browser = await firefox.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const hostA = 'tab-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.localhost';
    const hostB = 'tab-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.localhost';
    await page.goto(`http://${hostA}:8081/tab-runtime/?url=https%3A%2F%2Fexample.com%2F`);
    const result = await page.evaluate(async hostB => {
      const addFrame = src => {
        const frame = document.createElement('iframe');
        frame.src = src;
        document.body.appendChild(frame);
        return frame;
      };
      const sibling = addFrame(`http://${hostB}:8081/tab-runtime/`);
      await new Promise(resolve => setTimeout(resolve, 3000));
      const denied = action => { try { action(); return false; }
        catch (error) { return error.name === 'SecurityError'; } };
      document.cookie = 'glint_firefox_host=a; Path=/';
      document.cookie = 'glint_firefox_domain=shared; Domain=localhost; Path=/';
      return {
        siblingDomDenied: denied(() => sibling.contentWindow.document.title),
        siblingStorageDenied: denied(() => sibling.contentWindow.localStorage.length),
        hostCookie: document.cookie
      };
    }, hostB);
    assert.equal(result.siblingDomDenied, true);
    assert.equal(result.siblingStorageDenied, true);
    assert.doesNotMatch(result.hostCookie, /glint_firefox_domain/);
    console.log(JSON.stringify(result, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
