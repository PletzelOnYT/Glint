document.addEventListener('DOMContentLoaded', () => {
  const menuBtn = document.querySelector('.menu-btn');
  const menu = document.getElementById('options-dropdown');
  const menuScroll = document.getElementById('menu-scroll');
  const tabCloakBtn = document.getElementById('tab-cloak-btn');
  const zoomValue = document.getElementById('menu-zoom-value');
  const devtoolsButton = document.getElementById('menu-devtools');
  const zoomLevels = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200];
  const zoomKey = 'glint_zoom';
  let currentView = 'main';
  let zoom = Number(localStorage.getItem(zoomKey));
  if (!zoomLevels.includes(zoom)) zoom = 100;

  function applyZoom() {
    document.documentElement.style.zoom = String(zoom / 100);
    zoomValue.textContent = `${zoom}%`;
    localStorage.setItem(zoomKey, String(zoom));
    if (!menu.hidden) requestAnimationFrame(positionMenu);
  }

  function positionMenu() {
    if (menu.hidden) return;
    const scale = zoom / 100;
    menu.style.width = `${Math.min(360, (window.innerWidth - 16) / scale)}px`;
    menu.style.maxHeight = `${Math.max(120, (window.innerHeight - 16) / scale)}px`;
    const anchor = menuBtn.getBoundingClientRect();
    const width = menu.getBoundingClientRect().width;
    const height = menu.getBoundingClientRect().height;
    const left = Math.max(8, Math.min(anchor.right - width, window.innerWidth - width - 8));
    const top = Math.max(8, Math.min(anchor.bottom + 8, window.innerHeight - height - 8));
    menu.style.setProperty('--menu-left', `${left / scale}px`);
    menu.style.setProperty('--menu-top', `${top / scale}px`);
  }

  function showView(view) {
    const previousView = currentView;
    currentView = view;
    menu.querySelectorAll('[data-menu-view]').forEach(panel => { panel.hidden = panel.dataset.menuView !== view; });
    menuScroll.scrollTop = 0;
    if (view === 'history') renderHistory();
    if (view === 'clear') document.getElementById('menu-clear-result').textContent = '';
    if (view !== previousView) {
      if (view === 'main') menu.querySelector(`[data-menu-open="${previousView}"]`)?.focus();
      else menu.querySelector(`[data-menu-view="${view}"] .menu-back`)?.focus();
    }
    requestAnimationFrame(positionMenu);
  }

  function openMenu(keyboard = false) {
    syncDevtoolsButton();
    menu.hidden = false;
    menuBtn.setAttribute('aria-expanded', 'true');
    showView('main');
    positionMenu();
    if (keyboard) tabCloakBtn.focus();
  }

  function closeMenu(restoreFocus = false) {
    if (menu.hidden) return;
    menu.hidden = true;
    menuBtn.setAttribute('aria-expanded', 'false');
    if (restoreFocus) menuBtn.focus();
  }

  function activateTabCloak() {
    const currentUrl = window.location.href;
    const newWindow = window.open('about:blank', '_blank');
    if (!newWindow) return;
    newWindow.document.write(`<!DOCTYPE html><html><head><title>Google</title>
      <style>*{margin:0;padding:0;box-sizing:border-box}html,body{height:100%;width:100%;overflow:hidden}iframe{width:100%;height:100%;border:none;position:fixed;inset:0}</style>
      </head><body><iframe src="${currentUrl}" allowfullscreen></iframe></body></html>`);
    newWindow.document.close();
    window.close();
  }

  function savedVisits() {
    try {
      const values = JSON.parse(localStorage.getItem('glint_visit_history') || '[]');
      return Array.isArray(values) ? values.filter(item => typeof item?.text === 'string' &&
        (/^https?:\/\//i.test(item.text) || /^glint:\/\//i.test(item.text)))
        .sort((a, b) => (b.last || 0) - (a.last || 0)).slice(0, 25) : [];
    } catch { return []; }
  }

  function renderHistory() {
    const list = document.getElementById('menu-history-list');
    list.replaceChildren();
    const items = savedVisits();
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'menu-empty';
      empty.textContent = 'No visited pages saved on this device.';
      list.append(empty);
      return;
    }
    for (const item of items) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'menu-command';
      const icon = document.createElement('i');
      icon.className = 'fas fa-history';
      icon.setAttribute('aria-hidden', 'true');
      const copy = document.createElement('span');
      const title = document.createElement('strong');
      const extracted = window.glintSearchEngines?.extractQuery?.(item.text);
      title.textContent = extracted?.query || item.title || item.text;
      const address = document.createElement('small');
      address.textContent = item.text;
      copy.append(title, address);
      button.append(icon, copy);
      button.addEventListener('click', () => {
        closeMenu();
        window.navigateTo?.(item.text, window.activeTabId || 'newtab');
      });
      list.append(button);
    }
  }

  function clearSelectedData() {
    const choices = [
      ['menu-clear-visits', 'glint_visit_history'],
      ['menu-clear-searches', 'glint_search_history'],
      ['menu-clear-knowledge', 'glint_minisearch_knowledge']
    ];
    const selected = choices.filter(([id]) => document.getElementById(id).checked);
    const result = document.getElementById('menu-clear-result');
    if (!selected.length) { result.textContent = 'Select at least one data type.'; return; }
    for (const [, key] of selected) localStorage.removeItem(key);
    window.dispatchEvent(new Event('glint:history-cleared'));
    result.textContent = 'Selected Glint data deleted from this device.';
  }

  async function copyPageLink(button) {
    const active = window.tabs?.[window.activeTabId || 'newtab'];
    const url = active?.url || window.location.href;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const input = document.createElement('textarea');
      input.value = url;
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.append(input);
      input.select();
      const copied = document.execCommand('copy');
      input.remove();
      if (!copied) return;
    }
    const label = button.querySelector('span');
    label.textContent = 'Copied page link';
    setTimeout(() => { label.textContent = 'Copy page link'; }, 1400);
  }

  function updateGlobalSettings() {
    const catalog = window.glintSearchEngines?.getCatalog() || [];
    const selectedEngine = window.glintSearchEngines?.getDefaultId() || 'minisearch';
    window.glintSettings = window.glintSettings || {};
    window.glintSettings.searchEngine = selectedEngine;
    window.glintSettings.searchEngines = Object.fromEntries(catalog.map(engine => [engine.id, engine.searchUrl]));
    window.dispatchEvent(new CustomEvent('glint:settings-updated'));
  }

  function syncDevtoolsButton() {
    if (!devtoolsButton) return;
    const devtools = window.glintDevtools;
    devtoolsButton.hidden = !devtools?.isEnabled();
    devtoolsButton.disabled = !devtools?.canInspectActive();
    devtoolsButton.setAttribute('aria-pressed', String(Boolean(devtools?.isOpen(window.activeTabId))));
  }

  menuBtn.setAttribute('aria-haspopup', 'dialog');
  menuBtn.setAttribute('aria-controls', menu.id);
  menuBtn.setAttribute('aria-expanded', 'false');
  menuBtn.addEventListener('click', event => {
    event.stopPropagation();
    if (menu.hidden) openMenu(event.detail === 0);
    else closeMenu();
  });
  menuBtn.addEventListener('keydown', event => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (menu.hidden) openMenu();
    const focusable = [...menu.querySelectorAll('button, [role="button"]')]
      .filter(item => item.getClientRects().length && !item.disabled);
    (event.key === 'ArrowUp' || event.key === 'End' ? focusable.at(-1) : focusable[0])?.focus();
  });

  menu.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.menuOpen) { showView(button.dataset.menuOpen); return; }
    if (button.hasAttribute('data-menu-back')) { showView('main'); return; }
    if (button.dataset.menuTarget) {
      closeMenu();
      window.navigateTo?.(button.dataset.menuTarget, window.activeTabId || 'newtab');
      return;
    }
    if (button.id === 'settings-menu-btn') {
      closeMenu();
      window.navigateTo?.('glint://settings', window.activeTabId || 'newtab');
      return;
    }
    if (button.id === 'menu-zoom-in' || button.id === 'menu-zoom-out') {
      const index = zoomLevels.indexOf(zoom) + (button.id === 'menu-zoom-in' ? 1 : -1);
      if (index >= 0 && index < zoomLevels.length) { zoom = zoomLevels[index]; applyZoom(); }
      return;
    }
    if (button.id === 'menu-fullscreen') {
      closeMenu();
      if (document.fullscreenElement) void document.exitFullscreen?.();
      else void document.documentElement.requestFullscreen?.();
      return;
    }
    if (button.id === 'menu-clear-confirm') { clearSelectedData(); return; }
    if (button.dataset.menuAction === 'copy-link') { void copyPageLink(button); return; }
    if (button.dataset.menuAction === 'devtools') {
      closeMenu();
      void window.glintDevtools?.toggleActive();
      return;
    }
    if (button.dataset.menuAction === 'new-tab') { closeMenu(); window.createNewTab?.(); return; }
    if (button.dataset.menuAction === 'reload') { closeMenu(); document.querySelector('.reload-btn')?.click(); return; }
    if (button.dataset.menuAction === 'print') { closeMenu(); window.print(); }
  });

  tabCloakBtn.addEventListener('click', activateTabCloak);
  tabCloakBtn.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activateTabCloak(); }
  });

  menu.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (currentView !== 'main') showView('main');
      else closeMenu(true);
      return;
    }
    if (event.key === 'ArrowLeft' && currentView !== 'main') { event.preventDefault(); showView('main'); return; }
    if (event.key === 'ArrowRight' && event.target.dataset.menuOpen) {
      event.preventDefault(); showView(event.target.dataset.menuOpen);
      menu.querySelector('[data-menu-view]:not([hidden]) button')?.focus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const focusable = [...menu.querySelectorAll('button, [role="button"]')]
      .filter(item => item.getClientRects().length && !item.disabled);
    if (!focusable.length) return;
    event.preventDefault();
    const index = focusable.indexOf(document.activeElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? focusable.length - 1 :
      (index + (event.key === 'ArrowDown' ? 1 : -1) + focusable.length) % focusable.length;
    focusable[next].focus();
  });

  document.addEventListener('pointerdown', event => {
    if (!menu.hidden && !menu.contains(event.target) && !menuBtn.contains(event.target)) closeMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.hidden && !menu.contains(event.target)) {
      event.preventDefault();
      if (currentView !== 'main') showView('main');
      else closeMenu(true);
    }
  });
  window.addEventListener('resize', positionMenu);
  window.addEventListener('glint:tab-changed', () => { closeMenu(); queueMicrotask(syncDevtoolsButton); });
  window.addEventListener('glint:devtools-availability', syncDevtoolsButton);
  window.addEventListener('glint:devtools-state', syncDevtoolsButton);
  window.addEventListener('glint:navigation-start', () => closeMenu());
  document.addEventListener('fullscreenchange', () => {
    const button = document.getElementById('menu-fullscreen');
    button.setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
    button.querySelector('i').className = document.fullscreenElement ? 'fas fa-compress' : 'fas fa-expand';
  });
  window.addEventListener('storage', event => {
    if (event.key === 'glint_search_engine' || event.key === 'glint_custom_search_engines') updateGlobalSettings();
    if (event.key === zoomKey) { zoom = Number(event.newValue) || 100; applyZoom(); }
  });

  applyZoom();
  updateGlobalSettings();
  syncDevtoolsButton();
  window.updateGlintSearchSettings = updateGlobalSettings;
});
