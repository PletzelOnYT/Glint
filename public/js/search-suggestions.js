const GLINT_SUGGESTION_PREFS = 'glint_suggestion_preferences';
const GLINT_SEARCH_HISTORY = 'glint_search_history';
const GLINT_VISIT_HISTORY = 'glint_visit_history';
const GLINT_MINISEARCH_KNOWLEDGE = 'glint_minisearch_knowledge';
const DEFAULT_SUGGESTION_PREFS = {
  ai: true, searches: true, history: true, web: false, minisearchKnowledge: false
};
const GLINT_INTERNAL_SUGGESTIONS = [
  ['glint://search', 'MiniSearch'],
  ['glint://settings', 'Settings'], ['glint://settings/appearance', 'Appearance'],
  ['glint://settings/search', 'Search engine'], ['glint://settings/searchEngines', 'Manage search engines'],
  ['glint://settings/help', 'About Glint'], ['glint://settings/help/technical', 'Technical information'],
  ['glint://settings/help/licenses', 'Open-source licenses'], ['glint://settings/help/whats-new', "What's new"]
];
function readSuggestionJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; }
}
function getSuggestionPreferences() {
  return { ...DEFAULT_SUGGESTION_PREFS, ...readSuggestionJson(GLINT_SUGGESTION_PREFS, {}) };
}
function setSuggestionPreference(key, enabled) {
  if (!Object.hasOwn(DEFAULT_SUGGESTION_PREFS, key)) return;
  localStorage.setItem(GLINT_SUGGESTION_PREFS, JSON.stringify({ ...getSuggestionPreferences(), [key]: Boolean(enabled) }));
  if (key === 'minisearchKnowledge' && !enabled) localStorage.removeItem(GLINT_MINISEARCH_KNOWLEDGE);
  window.dispatchEvent(new CustomEvent('glint:suggestion-preferences'));
}
function recordMiniSearchKnowledge(query, results) {
  if (!getSuggestionPreferences().minisearchKnowledge || typeof query !== 'string' ||
      query.length > 500 || !Array.isArray(results)) return;
  const saved = readSuggestionJson(GLINT_MINISEARCH_KNOWLEDGE, []);
  const rows = Array.isArray(saved) ? saved : [];
  const combined = [...results.slice(0, 10).map(item => ({
    text: typeof item?.title === 'string' ? item.title.trim() : '',
    context: query.trim(), count: 1, last: Date.now()
  })), ...rows];
  const unique = new Map();
  for (const item of combined) {
    if (item.text.length < 4 || item.text.length > 160 ||
        window.glintSuggestionGuardrails?.unsafe(item.text)) continue;
    const key = item.text.toLowerCase();
    if (!unique.has(key)) unique.set(key, item);
  }
  localStorage.setItem(GLINT_MINISEARCH_KNOWLEDGE, JSON.stringify([...unique.values()].slice(0, 150)));
}
function recordSuggestionHistory(key, value) {
  if (!value || value.length > 500) return;
  const saved = readSuggestionJson(key, []);
  const list = Array.isArray(saved) ? saved : [];
  const text = value.trim();
  if (!text) return;
  const existing = list.find(item => item.text.toLowerCase() === text.toLowerCase());
  const next = [{ text, count: (existing?.count || 0) + 1, last: Date.now() },
    ...list.filter(item => item !== existing)].slice(0, 150);
  localStorage.setItem(key, JSON.stringify(next));
}
function removeSuggestionHistory(key, text) {
  const saved = readSuggestionJson(key, []);
  const next = (Array.isArray(saved) ? saved : []).filter(item => item.text !== text);
  localStorage.setItem(key, JSON.stringify(next));
}
function updateVisitIdentity(url, favicon, title) {
  const saved = readSuggestionJson(GLINT_VISIT_HISTORY, []);
  if (!Array.isArray(saved)) return;
  const item = saved.find(row => row.text === url);
  if (!item) return;
  // Keep image bytes in the dedicated favicon database, not localStorage.
  delete item.favicon;
  if (title) item.title = title.slice(0, 160);
  localStorage.setItem(GLINT_VISIT_HISTORY, JSON.stringify(saved));
}
function removeSuggestion(item) {
  if (item.matchedHistory) item = item.matchedHistory;
  if (item.source === 'history') {
    removeSuggestionHistory(GLINT_VISIT_HISTORY, item.destinationUrl || item.text);
    if (item.type === 'search') removeSuggestionHistory(GLINT_SEARCH_HISTORY, item.text);
  } else if (item.source === 'searches') {
    removeSuggestionHistory(GLINT_SEARCH_HISTORY, item.text);
  }
}
function suggestionCandidates(input) {
  const q = input.toLowerCase(), pref = getSuggestionPreferences(), results = [];
  const add = item => {
    if ((item.text.toLowerCase().includes(q) || item.title?.toLowerCase().includes(q) ||
        item.context?.toLowerCase().includes(q)) &&
        !window.glintSuggestionGuardrails?.unsafe(item.text)) results.push(item);
  };
  if (pref.history) {
    for (const item of (Array.isArray(readSuggestionJson(GLINT_VISIT_HISTORY, [])) ? readSuggestionJson(GLINT_VISIT_HISTORY, []) : [])) {
      const extracted = window.glintSearchEngines?.extractQuery(item.text);
      if (extracted) add({ ...item, text:extracted.query, destinationUrl:item.text, type:'search', source:'history' });
      else {
        const tab = Object.values(window.tabs || {}).find(tab => tab.url === item.text);
        add({ ...item, favicon: window.glintFavicons?.peek(item.text) || '', title: tab?.title || item.title,
          type:'history', source:'history' });
      }
    }
    for (const tab of Object.values(window.tabs || {})) if (/^https?:/.test(tab.url || '')) {
      const extracted = window.glintSearchEngines?.extractQuery(tab.url);
      if (extracted) add({ text:extracted.query, destinationUrl:tab.url, type:'search', source:'tabs', count:1, last:Date.now() });
      else add({ text: tab.url, title:tab.title, favicon:window.glintFavicons?.peek(tab.url) || '', count:1, last:Date.now(), type:'history', source:'tabs' });
    }
  }
  if (pref.searches) for (const item of (Array.isArray(readSuggestionJson(GLINT_SEARCH_HISTORY, [])) ? readSuggestionJson(GLINT_SEARCH_HISTORY, []) : [])) add({ ...item, type:'search', source:'searches' });
  if (pref.minisearchKnowledge) {
    const learned = readSuggestionJson(GLINT_MINISEARCH_KNOWLEDGE, []);
    if (Array.isArray(learned)) for (const item of learned) {
      add({ ...item, type:'knowledge', source:'minisearch', sourceLabel:'MiniSearch result' });
    }
  }
  for (const [text,title] of GLINT_INTERNAL_SUGGESTIONS) {
    if (q.startsWith('glint:') || (q.length >= 3 &&
        (text.toLowerCase().includes(q) || title.toLowerCase().includes(q)))) {
      add({ text,title,type:'internal',count:1,last:0 });
    }
  }
  const unique = new Map();
  for (const item of results) {
    const key = item.type === 'search' ? `search:${item.text.toLowerCase()}` : `${item.type}:${item.text.toLowerCase()}`;
    const previous = unique.get(key);
    if (!previous) unique.set(key, item);
    else {
      // A visited search result keeps its destination and clock identity, while
      // a separately saved query contributes its frequency to the same row.
      const preferred = previous.source === 'history' ? previous : item.source === 'history' ? item : previous;
      unique.set(key, { ...preferred, count: Math.max(previous.count || 0, item.count || 0),
        last: Math.max(previous.last || 0, item.last || 0),
        favicon: preferred.favicon || previous.favicon || item.favicon,
        title: preferred.title || previous.title || item.title });
    }
  }
  return [...unique.values()].sort((a,b) => {
    const score = item => {
      const value = item.text.toLowerCase(), title = item.title?.toLowerCase() || '';
      const context = item.context?.toLowerCase() || '';
      const ageDays = Math.max(0, (Date.now() - (item.last || 0)) / 86400000);
      const match = value === q ? 140 : value.startsWith(q) ? 100 :
        title.startsWith(q) ? 82 : context.startsWith(q) ? 64 :
        value.includes(` ${q}`) || title.includes(` ${q}`) ? 56 :
        context.includes(q) ? 42 : 28;
      const visits = Math.min(32, Math.log2(1 + (item.count || 1)) * 9);
      const recency = item.last ? 24 / (1 + ageDays / 7) : 0;
      return match + visits + recency + (item.source === 'tabs' ? 8 : 0);
    };
    return score(b) - score(a) || a.text.localeCompare(b.text);
  });
}
window.glintSuggestions = { getPreferences:getSuggestionPreferences, setPreference:setSuggestionPreference,
  recordSearch:text=>recordSuggestionHistory(GLINT_SEARCH_HISTORY,text),
  recordVisit:text=>recordSuggestionHistory(GLINT_VISIT_HISTORY,text),
  updateVisitIdentity,
  recordKnowledge:recordMiniSearchKnowledge,
  candidates:suggestionCandidates, remove:removeSuggestion };

document.addEventListener('DOMContentLoaded', () => {
  let worker, timer, requestId = 0, activeInput = null, selectedKey = null, rows = [];
  let userText = '', originalSelection = null, composing = false;
  const controls = [document.querySelector('.address-bar-input'), document.querySelector('.main-search-input')].filter(Boolean);
  const popups = new Map();
  const predictionCache = new Map(), pendingQueries = new Map();
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = '13px Arial';
  const searchIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>';
  const historyIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 2.64-6.36L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>';
  const urlIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>';
  const keyOf = row => row.type === 'search-action' ? 'action' :
    `${row.type === 'history' || row.type === 'internal' ? row.type : 'search'}:${row.text.toLowerCase()}`;
  const internalLogo = () => document.documentElement.dataset.theme === 'light'
    ? '/images/logo.png' : '/images/favicon.png';
  const activeEngineName = () => {
    const engines = window.glintSearchEngines;
    return engines?.get?.(engines.getDefaultId?.())?.name || 'Search';
  };
  const looksLikeNavigation = value => /^(?:[a-z][\w+.-]*:\/\/|(?:[\w-]+\.)+[a-z]{2,}(?:[\/?#]|$))/i.test(value);

  const addressInput = controls[0];
  if (addressInput) {
    // Chromium arms select-all only for the click that first focuses the
    // omnibox, then applies it after release so drag and double-click native
    // selections are not clobbered.
    let selectOnClick = false, startX = 0, startY = 0, firstClickCaret = null;
    addressInput.addEventListener('pointerdown', event => {
      selectOnClick = event.button === 0 &&
        document.activeElement !== addressInput;
      startX = event.clientX;
      startY = event.clientY;
    });
    addressInput.addEventListener('pointermove', event => {
      if (selectOnClick && Math.hypot(event.clientX - startX, event.clientY - startY) > 4) {
        selectOnClick = false;
      }
    });
    addressInput.addEventListener('pointercancel', () => { selectOnClick = false; });
    addressInput.addEventListener('pointerup', () => {
      if (selectOnClick) firstClickCaret = addressInput.selectionStart;
    });
    addressInput.addEventListener('mousedown', event => {
      if (event.detail === 2 && firstClickCaret !== null) {
        addressInput.setSelectionRange(firstClickCaret, firstClickCaret);
        firstClickCaret = null;
      }
    });
    addressInput.addEventListener('click', event => {
      if (selectOnClick && event.detail === 1) {
        addressInput.setSelectionRange(0, addressInput.value.length, 'backward');
      }
      selectOnClick = false;
    });
    document.addEventListener('keydown', event => {
      if (event.key.toLowerCase() !== 'l' || !(event.metaKey || event.ctrlKey) ||
          event.altKey || event.shiftKey) return;
      event.preventDefault();
      addressInput.focus();
      addressInput.setSelectionRange(0, addressInput.value.length, 'backward');
    });
  }

  for (const input of controls) {
    const popup = document.createElement('div');
    popup.className = 'glint-suggestions';
    popup.setAttribute('role', 'listbox');
    popup.hidden = true;
    popup.id = input === controls[0] ? 'address-suggestions' : 'new-tab-suggestions';
    input.setAttribute('aria-controls', popup.id);
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('autocomplete', 'off');
    input.parentElement.append(popup);
    popups.set(input, popup);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => {
      if (activeInput === input && !popup.hidden) render(input);
    }).observe(popup);
    input.addEventListener('compositionstart', () => { composing = true; });
    input.addEventListener('pointerdown', () => {
      if (activeInput === input && selectedKey) acceptTemporary(input);
    });
    input.addEventListener('compositionend', () => { composing = false; captureInput(input); update(input); });
    input.addEventListener('beforeinput', () => {
      if (selectedKey && input.value !== userText) {
        restoreInput(input);
        selectedKey = null;
      }
    });
    input.addEventListener('input', () => { if (!composing) { captureInput(input); update(input); } });
    input.addEventListener('focus', () => { captureInput(input); update(input); });
    input.addEventListener('blur', () => close());
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); close(); return; }
      if (event.key === 'Enter' && !selectedKey) { close(false); return; }
      if (!rows.length || popup.hidden) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const oldIndex = rows.findIndex(row => keyOf(row) === selectedKey);
        const index = oldIndex < 0
          ? (event.key === 'ArrowDown' ? Math.min(1, rows.length - 1) : rows.length - 1)
          : (oldIndex + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
        select(keyOf(rows[index]));
        return;
      }
      if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key) && selectedKey && !event.shiftKey &&
          !event.ctrlKey && !event.metaKey && !event.altKey &&
          (event.key !== 'ArrowRight' ||
           (input.selectionStart === input.value.length && input.selectionEnd === input.value.length))) {
        // A caret movement accepts temporary popup text as editable user text.
        // Let the browser perform the native caret movement afterward.
        acceptTemporary(input);
        return;
      }
      const selected = rows.find(row => keyOf(row) === selectedKey);
      if (event.key === 'Enter' && selected) { event.preventDefault(); event.stopImmediatePropagation(); choose(selected, input); return; }
      if (event.key === 'Delete' && event.shiftKey && selected &&
          (selected.source === 'history' || selected.source === 'searches')) {
        event.preventDefault(); event.stopImmediatePropagation();
        window.glintSuggestions.remove(selected);
        selectedKey = null;
        restoreInput(input);
        update(input);
      }
    });
    popup.addEventListener('pointerdown', event => event.preventDefault());
  }

  document.addEventListener('pointerdown', event => {
    if (!event.target.closest('.glint-suggestions,.address-bar-input,.main-search-input')) close();
  });
  window.addEventListener('blur', () => close());
  window.addEventListener('glint:search', () => close(false));
  window.addEventListener('glint:navigation-start', () => close(false));
  window.addEventListener('glint:tab-changed', () => close(false));

  function captureInput(input) {
    if (activeInput && activeInput !== input) restoreInput(activeInput);
    userText = input.value;
    originalSelection = { start:input.selectionStart, end:input.selectionEnd, direction:input.selectionDirection };
    selectedKey = null;
  }

  function restoreInput(input) {
    if (!input) return;
    if (input.value !== userText) {
      input.value = userText;
      if (originalSelection && document.activeElement === input) {
        input.setSelectionRange(originalSelection.start, originalSelection.end, originalSelection.direction);
      }
    }
  }

  function close(restore = true) {
    clearTimeout(timer);
    requestId++;
    worker?.postMessage({ type:'stop-online' });
    if (restore) restoreInput(activeInput);
    for (const input of controls) {
      popups.get(input).hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.parentElement.classList.remove('suggestions-open');
      input.parentElement.style.setProperty('--suggestions-extent', '0px');
    }
    activeInput = null;
    rows = [];
    selectedKey = null;
  }

  function choose(row, input) {
    close(false);
    input.value = row.text;
    window.handleSearch(row.destinationUrl || row.text, window.activeTabId || 'newtab');
    if (row.type === 'search' || row.type === 'ai' || row.type === 'tail' ||
        row.type === 'knowledge' || row.type === 'search-action') {
      window.glintSuggestions.recordSearch(row.text);
    }
  }

  function acceptTemporary(input) {
    clearTimeout(timer);
    requestId++;
    userText = input.value;
    originalSelection = { start:input.selectionStart, end:input.selectionEnd,
      direction:input.selectionDirection };
    selectedKey = null;
    for (const item of popups.get(input).children) {
      item.classList.remove('selected');
      item.classList.toggle('default', item.dataset.key === 'action');
      item.setAttribute('aria-selected', 'false');
    }
  }

  function select(key, updateText = true) {
    selectedKey = key;
    const popup = activeInput && popups.get(activeInput);
    if (!popup) return;
    if (updateText) {
      const row = rows.find(candidate => keyOf(candidate) === key);
      if (row?.type === 'search-action') restoreInput(activeInput);
      else if (row) {
        activeInput.value = row.text;
        activeInput.setSelectionRange(row.text.length, row.text.length);
      }
    }
    for (const item of popup.children) {
      const chosen = item.dataset.key === key;
      if (item.classList.contains('selected') !== chosen) item.classList.toggle('selected', chosen);
      item.classList.toggle('default', !selectedKey && item.dataset.key === 'action');
      if (item.getAttribute('aria-selected') !== String(chosen)) item.setAttribute('aria-selected', String(chosen));
    }
  }

  function makeItem() {
    const item = document.createElement('div');
    item.className = 'glint-suggestion';
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', 'false');
    const icon = document.createElement('span');
    icon.className = 'glint-suggestion-icon';
    const copy = document.createElement('span');
    copy.className = 'glint-suggestion-copy';
    const label = document.createElement('span');
    label.className = 'glint-suggestion-label';
    copy.append(label);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'glint-suggestion-remove';
    remove.setAttribute('aria-label', 'Remove suggestion from history');
    remove.textContent = '×';
    remove.addEventListener('click', event => {
      event.stopPropagation();
      const row = rows.find(candidate => keyOf(candidate) === item.dataset.key);
      if (!row || !activeInput) return;
      window.glintSuggestions.remove(row);
      selectedKey = null;
      restoreInput(activeInput);
      update(activeInput);
    });
    item.append(icon, copy, remove);
    item.addEventListener('click', () => {
      const row = rows.find(candidate => keyOf(candidate) === item.dataset.key);
      if (row && activeInput) choose(row, activeInput);
    });
    return item;
  }

  function setClassifiedText(element, value, query, completion = false) {
    const normalized = query.toLowerCase();
    const match = normalized ? value.toLowerCase().indexOf(normalized) : -1;
    if (match < 0) { element.textContent = value; return; }
    const before = value.slice(0, match), matched = value.slice(match, match + query.length);
    const after = value.slice(match + query.length);
    const emphasized = document.createElement('strong');
    emphasized.textContent = completion && match === 0 ? after : matched;
    element.replaceChildren(document.createTextNode(before),
      ...(completion && match === 0 ? [document.createTextNode(matched), emphasized] :
        [emphasized, document.createTextNode(after)]));
  }

  function updateItem(item, row, query) {
    item.dataset.key = keyOf(row);
    item.classList.toggle('with-secondary', row.type === 'history' || row.type === 'internal' ||
      (row.type === 'search-action' && !row.navigation));
    const [icon, copy] = item.children;
    if (item.dataset.type !== row.type || item.dataset.source !== (row.source || '') ||
        item.dataset.navigation !== String(Boolean(row.navigation)) ||
        item.dataset.favicon !== (row.favicon || '')) {
      icon.replaceChildren();
      if (row.type === 'history' && row.favicon) {
        const img = document.createElement('img'); img.src = row.favicon; img.alt = '';
        img.addEventListener('error', () => {
          if (icon.contains(img)) icon.innerHTML = historyIcon;
        }, { once:true });
        icon.append(img);
      } else if (row.type === 'internal' || (row.type === 'search-action' && row.text.startsWith('glint://'))) {
        const img = document.createElement('img'); img.src = internalLogo(); img.alt = '';
        img.className = 'glint-suggestion-internal-logo'; icon.append(img);
      } else icon.innerHTML = row.type === 'history' || row.source === 'history' ||
        row.source === 'searches' ? historyIcon : row.navigation ? urlIcon : searchIcon;
      item.dataset.type = row.type;
      item.dataset.source = row.source || '';
      item.dataset.favicon = row.favicon || '';
      item.dataset.navigation = String(Boolean(row.navigation));
    }
    const label = copy.firstElementChild;
    let text = row.title || row.text;
    const highlight = query.toLowerCase();
    let tailPrefix = '';
    let tail = false;
    const available = Math.max(100, (popups.get(activeInput)?.clientWidth ||
      activeInput?.parentElement?.clientWidth || 400) - 86);
    if (row.tail?.kind === 'contextual' && row.tail.display &&
        row.text.endsWith(row.tail.display) &&
        row.tail.display.toLowerCase().startsWith(row.tail.prefix.toLowerCase()) &&
        measure.measureText(row.text).width > available - 12 &&
        measure.measureText(row.text).width - measure.measureText(row.tail.display).width > 24) {
      text = row.tail.display;
      tailPrefix = row.tail.prefix;
      tail = true;
    }
    if (!tail && !row.title && row.type !== 'search-action' &&
        (row.type === 'ai' || row.type === 'search' || row.type === 'knowledge') &&
        query.trim().split(/\s+/).length >= 3 &&
        row.text.toLowerCase().startsWith(highlight) && row.text.length > query.length) {
      if (measure.measureText(row.text).width > available + 12) {
        const words = query.trimEnd().split(/\s+/);
        let prefix = words.slice(-3).join(' ');
        const completion = row.text.slice(query.length);
        while (prefix.includes(' ') && measure.measureText(`... ${prefix}${completion}`).width > available) {
          prefix = prefix.slice(prefix.indexOf(' ') + 1);
        }
        if (prefix && prefix.length < query.length) {
          tailPrefix = prefix;
          text = `${prefix}${completion}`;
          tail = true;
        }
      }
    }
    if (item.dataset.label !== text || item.dataset.highlight !== highlight ||
        item.dataset.tailPrefix !== tailPrefix) {
      if (tail && text.toLowerCase().startsWith(tailPrefix.toLowerCase())) {
        const ellipsis = document.createElement('span');
        ellipsis.className = 'glint-tail-ellipsis';
        ellipsis.textContent = '... ';
        const prefix = document.createElement('span');
        prefix.className = 'glint-tail-prefix';
        prefix.textContent = text.slice(0, tailPrefix.length);
        const completion = document.createElement('strong');
        const suffix = text.slice(tailPrefix.length);
        completion.textContent = suffix.startsWith(' ') ? suffix : ` ${suffix}`;
        label.replaceChildren(ellipsis, prefix, completion);
        item.setAttribute('aria-label', row.text);
      } else {
        setClassifiedText(label, text, query, ['ai', 'tail', 'knowledge', 'search'].includes(row.type));
        item.removeAttribute('aria-label');
      }
      item.dataset.label = text;
      item.dataset.highlight = highlight;
      item.dataset.tailPrefix = tailPrefix;
    }
    let secondary = copy.querySelector('small');
    if (row.title || row.sourceLabel || (row.type === 'search-action' && !row.navigation)) {
      if (!secondary) { secondary = document.createElement('small'); copy.append(secondary); }
      const secondaryText = row.type === 'search-action' ? `${activeEngineName()} Search` :
        row.sourceLabel || row.text;
      if (secondary.dataset.value !== secondaryText || secondary.dataset.query !== query) {
        setClassifiedText(secondary, secondaryText, row.title ? query : '', false);
        secondary.dataset.value = secondaryText;
        secondary.dataset.query = query;
      }
    } else secondary?.remove();
    item.lastElementChild.hidden = !['history', 'searches'].includes(row.source);
    const chosen = selectedKey === item.dataset.key;
    if (item.classList.contains('selected') !== chosen) item.classList.toggle('selected', chosen);
    item.classList.toggle('default', !selectedKey && item.dataset.key === 'action');
    if (item.getAttribute('aria-selected') !== String(chosen)) item.setAttribute('aria-selected', String(chosen));
  }

  function render(input) {
    const popup = popups.get(input);
    const query = userText.trimStart().replace(/\s+/g, ' ');
    const existing = new Map([...popup.children].map(item => [item.dataset.key, item]));
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      const key = keyOf(row);
      const item = existing.get(key) || makeItem();
      existing.delete(key);
      updateItem(item, row, query);
      if (popup.children[index] !== item) popup.insertBefore(item, popup.children[index] || null);
    }
    for (const item of existing.values()) item.remove();
    const visible = rows.length > 0;
    if (popup.hidden === visible) popup.hidden = !visible;
    input.parentElement.style.setProperty('--suggestions-extent',
      visible ? `${popup.scrollHeight}px` : '0px');
    input.parentElement.classList.toggle('suggestions-open', visible);
    if (input.getAttribute('aria-expanded') !== String(visible)) input.setAttribute('aria-expanded', String(visible));
  }

  function mergeRows(query, predictions, tails = {}, knowledge = {}) {
    const seen = new Set();
    const selectedRow = rows.find(row => keyOf(row) === selectedKey);
    const next = [];
    const add = row => {
      const key = keyOf(row);
      if (row.type !== 'search-action' && row.type !== 'history' && row.type !== 'internal' &&
          row.text.toLowerCase() === query.toLowerCase()) return;
      if (row.type !== 'search-action' && (window.glintSuggestionGuardrails?.unsafe(row.text) ||
          ((row.type === 'ai' || row.type === 'tail' || row.type === 'knowledge') &&
           !window.glintSuggestionGuardrails?.meaningful(row.text)))) return;
      if (next.length < 8 && !seen.has(key)) { next.push(row); seen.add(key); }
    };
    const local = window.glintSuggestions.candidates(query);
    const exactSearch = local.find(row => row.type === 'search' && row.text.toLowerCase() === query.toLowerCase());
    add({ text: query, type: 'search-action', source: exactSearch?.source,
      navigation: looksLikeNavigation(query),
      matchedHistory: exactSearch });
    for (const row of local) if (row !== exactSearch) add(row);
    if (selectedRow && selectedRow.type !== 'search-action') add(selectedRow);
    const predicted = predictions === null
      ? rows.filter(row => (row.type === 'ai' || row.type === 'knowledge') &&
          row.text.toLowerCase().startsWith(query.toLowerCase()))
      : predictions.map(text => ({ text, type: knowledge?.[text] ? 'knowledge' : tails?.[text] ? 'tail' : 'ai',
        tail:tails?.[text], sourceLabel:knowledge?.[text] ? 'Wikipedia' : undefined }));
    // Keep existing matching predictions in place when a new worker result arrives.
    if (predictions !== null) {
      const retained = rows.filter(row => (row.type === 'ai' || row.type === 'tail' || row.type === 'knowledge') &&
        predicted.some(item => item.text === row.text));
      for (const row of retained) add(row);
    }
    for (const row of predicted) add(row);
    rows = next;
    if (selectedKey === query.toLowerCase()) selectedKey = 'action';
    if (!rows.some(row => keyOf(row) === selectedKey)) selectedKey = null;
  }

  function ensureWorker() {
    if (worker) return worker;
    worker = new Worker('/js/search-suggestions-worker.js');
    worker.onmessage = ({ data }) => {
      if (data.online && !getSuggestionPreferences().web) return;
      const predictedQuery = pendingQueries.get(data.id);
      if (!data.partial) pendingQueries.delete(data.id);
      if (predictedQuery && !data.error && !data.partial) {
        predictionCache.delete(predictedQuery);
        predictionCache.set(predictedQuery, { suggestions:data.suggestions, tails:data.tails || {},
          knowledge:data.knowledge || {} });
        if (predictionCache.size > 100) predictionCache.delete(predictionCache.keys().next().value);
      }
      if (data.id !== requestId || !activeInput || !getSuggestionPreferences().ai) return;
      mergeRows(userText.trimStart().replace(/\s+/g, ' '), data.suggestions, data.tails, data.knowledge);
      render(activeInput);
    };
    return worker;
  }

  function update(input) {
    clearTimeout(timer);
    const id = ++requestId;
    if (activeInput && activeInput !== input) {
      popups.get(activeInput).hidden = true;
      activeInput.setAttribute('aria-expanded', 'false');
      activeInput.parentElement.classList.remove('suggestions-open');
      activeInput.parentElement.style.setProperty('--suggestions-extent', '0px');
      rows = [];
      selectedKey = null;
    }
    activeInput = input;
    const query = userText.trimStart().replace(/\s+/g, ' ');
    if (!query.trim()) { close(); return; }
    const cached = predictionCache.get(query.toLowerCase());
    mergeRows(query, cached?.suggestions || null, cached?.tails, cached?.knowledge);
    render(input);
    if (!getSuggestionPreferences().ai || /^\w+:\/\//.test(query) ||
        (cached && (!getSuggestionPreferences().web || Object.keys(cached.knowledge || {}).length))) return;
    timer = setTimeout(() => {
      ensureWorker();
      pendingQueries.set(id, query.toLowerCase());
      worker.postMessage({ id, input: query, online:getSuggestionPreferences().web });
    }, query.endsWith(' ') ? 0 : 80);
  }

  setTimeout(() => {
    if (getSuggestionPreferences().ai) ensureWorker().postMessage({ type:'warm-core' });
  }, 100);
  setTimeout(() => {
    if (!getSuggestionPreferences().ai) return;
    const warm = () => {
      if (getSuggestionPreferences().ai) ensureWorker().postMessage({ type:'warm' });
    };
    if (window.requestIdleCallback) window.requestIdleCallback(warm, { timeout:3000 });
    else warm();
  }, 2000);

  window.addEventListener('glint:suggestion-preferences', () => {
    predictionCache.clear();
    if (!getSuggestionPreferences().web) {
      worker?.postMessage({ type:'stop-online' });
      if (activeInput && rows.some(row => row.type === 'knowledge')) {
        rows = rows.filter(row => row.type !== 'knowledge');
        render(activeInput);
      }
    }
    if (!getSuggestionPreferences().ai) {
      clearTimeout(timer);
      requestId++;
      worker?.terminate();
      worker = null;
      pendingQueries.clear();
      predictionCache.clear();
      rows = rows.filter(row => row.type !== 'ai');
    }
    if (activeInput) update(activeInput);
  });
  window.addEventListener('glint:theme-changed', () => {
    for (const img of document.querySelectorAll('.glint-suggestion-internal-logo')) img.src = internalLogo();
  });
  window.glintSuggestions.close = close;
});
