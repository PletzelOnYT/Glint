// Runs only inside one tab origin. No inspector object crosses into the shell.
export function createTabInspector(iframe) {
  let wanted = false;
  let instance = null;
  let sourcePromise = null;

  function dispose() {
    const old = instance;
    instance = null;
    if (!old) return;
    try {
      old.eruda.destroy();
      for (const [method, descriptor] of old.consoleDescriptors) {
        if (descriptor) Object.defineProperty(old.win.console, method, descriptor);
        else delete old.win.console[method];
      }
      old.script.remove();
      if (old.win.eruda === old.eruda) {
        if (old.previousEruda === undefined) delete old.win.eruda;
        else old.win.eruda = old.previousEruda;
      }
    } catch { /* The inspected document may already have navigated away. */ }
  }

  async function show() {
    wanted = true;
    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc?.documentElement || !win || doc.URL === 'about:blank') return false;
    if (instance?.doc === doc) {
      instance.eruda.show();
      return true;
    }
    dispose();
    sourcePromise ||= fetch('/devtools/eruda.js', { cache: 'no-store' })
      .then(response => {
        if (!response.ok) throw new Error('Developer Tools asset is unavailable');
        return response.text();
      }).catch(error => { sourcePromise = null; throw error; });
    try {
      const source = await sourcePromise;
      if (!wanted || iframe.contentDocument !== doc) return false;
      const previousEruda = win.eruda;
      const script = doc.createElement('script');
      script.dataset.glintDevtools = 'eruda';
      script.textContent = source + '\n//# sourceURL=glint-devtools-eruda.js';
      (doc.head || doc.documentElement).appendChild(script);
      if (!win.eruda?.init) { script.remove(); return false; }
      win.eruda.init({
        tool: ['console', 'elements', 'network', 'resources'],
        useShadowDom: true,
        defaults: { theme: matchMedia('(prefers-color-scheme: light)').matches ? 'Light' : 'Dark' }
      });
      const consoleTool = win.eruda.get('console');
      if (consoleTool && !consoleTool._origConsole) consoleTool.overrideConsole();
      const consoleDescriptors = new Map();
      for (const method of ['log', 'info', 'warn', 'error', 'debug']) {
        const descriptor = Object.getOwnPropertyDescriptor(win.console, method);
        const original = win.console[method].bind(win.console);
        consoleDescriptors.set(method, descriptor);
        Object.defineProperty(win.console, method, {
          configurable: true, writable: true,
          value(...args) {
            consoleTool[method](...args);
            original(...args);
          }
        });
      }
      instance = { doc, win, eruda: win.eruda, script, previousEruda, consoleDescriptors };
      win.eruda.show().show('console');
      return true;
    } catch (error) {
      console.error('Could not open Developer Tools in this tab:', error);
      return false;
    }
  }

  function hide() {
    wanted = false;
    try { instance?.eruda.hide(); } catch {}
  }

  return { show, hide, destroy() { wanted = false; dispose(); }, onLoad() {
    if (wanted) void show();
  } };
}
