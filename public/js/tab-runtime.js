// Each localhost website tab initializes Scramjet inside its own origin.
import { createTabInspector } from './tab-inspector.js';
async function waitForControl(registration) {
  await navigator.serviceWorker.ready;
  if (navigator.serviceWorker.controller) return navigator.serviceWorker.controller;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Tab service worker did not take control')), 15000);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!navigator.serviceWorker.controller) return;
      clearTimeout(timeout);
      resolve(navigator.serviceWorker.controller);
    }, { once: true });
    registration.active?.postMessage({ type: 'glint:claim-clients' });
  });
}

async function start() {
  const input = new URL(location.href).searchParams.get('url') || 'https://example.com/';
  const target = new URL(input);
  if (!['http:', 'https:'].includes(target.protocol)) throw new Error('Invalid website URL');
  const expectedShellOrigin = new URL(location.href).searchParams.get('shellOrigin');
  const generation = new URL(location.href).searchParams.get('generation');
  let shellOrigin = null;
  try {
    const referrer = new URL(document.referrer);
    if (expectedShellOrigin === referrer.origin && window.parent !== window) shellOrigin = referrer.origin;
  } catch { /* Direct prototype loads have no shell bridge. */ }
  const send = (type, fields = {}) => {
    if (shellOrigin) window.parent.postMessage({ type: `glint:tab-${type}`, generation, ...fields }, shellOrigin);
  };
  const registration = await navigator.serviceWorker.register('/tab-sw.js', { updateViaCache: 'none' });
  const serviceworker = await waitForControl(registration);
  const { default: EpoxyTransport } = await import('/epoxy/index.mjs');
  const transport = new EpoxyTransport({ wisp: `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/wisp/` });
  await transport.init();
  const controller = new window.$scramjetController.Controller({
    serviceworker, transport,
    config: { scramjetPath: '/scram/scramjet.js', wasmPath: '/scram/scramjet.wasm' },
    scramjetConfig: { flags: { rewriterLogs: false, scramitize: false, cleanErrors: true } }
  });
  await controller.wait();
  const iframe = document.getElementById('site');
  const inspector = createTabInspector(iframe);
  window.addEventListener('message', event => {
    if (!shellOrigin || event.source !== window.parent || event.origin !== shellOrigin ||
        event.data?.type !== 'glint:shell-command' || event.data.generation !== generation) return;
    if (event.data.command === 'show-inspector') void inspector.show();
    else if (event.data.command === 'hide-inspector') inspector.hide();
    else if (event.data.command === 'destroy-inspector') inspector.destroy();
  });
  window.addEventListener('pagehide', () => inspector.destroy(), { once: true });
  const site = controller.createFrame(iframe);
  const prefix = new URL(site.prefix, location.href).pathname;
  let lastUrl = '';
  const reportNavigation = () => {
    try {
      const current = new URL(iframe.contentWindow.location.href);
      if (!current.pathname.startsWith(prefix)) return;
      const original = decodeURIComponent(current.pathname.slice(prefix.length));
      if (!/^https?:\/\//i.test(original)) return;
      const title = iframe.contentDocument.title.slice(0, 160);
      if (original !== lastUrl) {
        lastUrl = original;
        send('navigated', { url: original, title });
      } else send('loaded', { url: original, title });
    } catch { /* Ignore transient proxy navigation states. */ }
  };
  iframe.addEventListener('load', () => { reportNavigation(); inspector.onLoad(); });
  const monitor = setInterval(reportNavigation, 1000);
  window.addEventListener('pagehide', () => clearInterval(monitor), { once: true });
  send('ready');
  site.go(target.href);
  document.documentElement.dataset.ready = 'true';
}

start().catch(error => {
  document.body.textContent = `Isolated tab failed to start: ${error.message}`;
  console.error('Isolated tab startup failed:', error);
});
