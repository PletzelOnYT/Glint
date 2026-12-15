const SEARCH_ENGINE_PREFERENCE_KEY = 'glint_search_engine';
const CUSTOM_SEARCH_ENGINES_KEY = 'glint_custom_search_engines';
const DEFAULT_SEARCH_ENGINE_ID = 'minisearch';

const BUILTIN_SEARCH_ENGINES = [
  {
    id: 'minisearch',
    name: 'MiniSearch',
    shortcut: '',
    searchUrl: 'glint://search?q=%s',
    iconUrl: '/minisearch/favicon.svg'
  },
  {
    id: 'google',
    name: 'Google',
    shortcut: '',
    searchUrl: 'https://www.google.com/search?q=%s',
    iconUrl: '/images/search-engines/google.ico'
  },
  {
    id: 'bing',
    name: 'Bing',
    shortcut: '',
    searchUrl: 'https://www.bing.com/search?q=%s',
    iconUrl: '/images/search-engines/bing.ico'
  },
  {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    shortcut: '',
    searchUrl: 'https://duckduckgo.com/?q=%s',
    iconUrl: '/images/search-engines/duckduckgo.ico'
  },
  {
    id: 'yahoo',
    name: 'Yahoo',
    shortcut: '',
    searchUrl: 'https://search.yahoo.com/search?p=%s',
    iconUrl: '/images/search-engines/yahoo.ico'
  },
  {
    id: 'brave',
    name: 'Brave Search',
    shortcut: '',
    searchUrl: 'https://search.brave.com/search?q=%s',
    iconUrl: '/images/search-engines/brave.svg'
  },
  {
    id: 'startpage',
    name: 'Startpage',
    shortcut: '',
    searchUrl: 'https://www.startpage.com/sp/search?query=%s',
    iconUrl: '/images/search-engines/startpage.png'
  },
  {
    id: 'ecosia',
    name: 'Ecosia',
    shortcut: '',
    searchUrl: 'https://www.ecosia.org/search?q=%s',
    iconUrl: '/images/search-engines/ecosia.ico'
  }
];

function getCustomSearchEngines() {
  const saved = localStorage.getItem(CUSTOM_SEARCH_ENGINES_KEY);
  if (!saved) return [];

  try {
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) {
      throw new TypeError('Custom search engine data must be an array');
    }

    return parsed.filter((engine) =>
      engine && typeof engine.id === 'string' && engine.id.startsWith('custom-') &&
      typeof engine.name === 'string' && engine.name.trim() &&
      typeof engine.shortcut === 'string' && engine.shortcut.trim() &&
      isValidSearchUrlTemplate(engine.searchUrl)
    );
  } catch (error) {
    console.error('Could not read custom search engines:', error);
    return [];
  }
}

function getSearchEngineCatalog() {
  return [...BUILTIN_SEARCH_ENGINES, ...getCustomSearchEngines()];
}

function getSearchEngine(id) {
  return getSearchEngineCatalog().find((engine) => engine.id === id) || null;
}

function getDefaultSearchEngineId() {
  const savedId = localStorage.getItem(SEARCH_ENGINE_PREFERENCE_KEY) || DEFAULT_SEARCH_ENGINE_ID;
  return getSearchEngine(savedId) ? savedId : DEFAULT_SEARCH_ENGINE_ID;
}

function isValidSearchUrlTemplate(searchUrl) {
  if (typeof searchUrl !== 'string' || !searchUrl.includes('%s') || /\s/.test(searchUrl)) {
    return false;
  }

  try {
    const parsed = new URL(searchUrl.split('%s').join('GlintSearch'));
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      Boolean(parsed.hostname) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function validateCustomSearchEngine({ name, shortcut, searchUrl }, editingId = null) {
  const normalizedName = typeof name === 'string' ? name.trim() : '';
  const normalizedShortcut = typeof shortcut === 'string' ? shortcut.trim() : '';
  const normalizedSearchUrl = typeof searchUrl === 'string' ? searchUrl.trim() : '';

  if (!normalizedName || normalizedName.length > 80) {
    return 'Enter a name of 1 to 80 characters.';
  }
  if (!normalizedShortcut || normalizedShortcut.length > 40 ||
      !/^[a-zA-Z0-9._-]+$/.test(normalizedShortcut)) {
    return 'Use a shortcut with letters, numbers, periods, underscores, or hyphens.';
  }
  if (!isValidSearchUrlTemplate(normalizedSearchUrl)) {
    return 'Enter a valid HTTP or HTTPS search URL containing %s.';
  }

  const duplicateShortcut = getSearchEngineCatalog().some((engine) =>
    engine.id !== editingId && engine.shortcut.toLowerCase() === normalizedShortcut.toLowerCase()
  );
  if (duplicateShortcut) return 'That shortcut is already in use.';

  return null;
}

function saveCustomSearchEngine(candidate, editingId = null) {
  const name = candidate.name.trim();
  const shortcut = candidate.shortcut.trim();
  const searchUrl = candidate.searchUrl.trim();
  const error = validateCustomSearchEngine({ name, shortcut, searchUrl }, editingId);
  if (error) return { error };

  const customEngines = getCustomSearchEngines();
  const existingIndex = editingId
    ? customEngines.findIndex((engine) => engine.id === editingId)
    : -1;
  if (editingId && existingIndex < 0) {
    return { error: 'This custom search engine is no longer available.' };
  }

  const engine = {
    id: editingId || `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    shortcut,
    searchUrl
  };
  if (existingIndex >= 0) customEngines[existingIndex] = engine;
  else customEngines.push(engine);

  try {
    localStorage.setItem(CUSTOM_SEARCH_ENGINES_KEY, JSON.stringify(customEngines));
  } catch (storageError) {
    console.error('Could not save custom search engines:', storageError);
    return { error: 'Could not save this search engine. Check that browser storage is available.' };
  }

  window.updateGlintSearchSettings?.();
  return { engine };
}

function deleteCustomSearchEngine(id) {
  const customEngines = getCustomSearchEngines();
  const remaining = customEngines.filter((engine) => engine.id !== id);
  if (remaining.length === customEngines.length) return false;

  try {
    localStorage.setItem(CUSTOM_SEARCH_ENGINES_KEY, JSON.stringify(remaining));
    if (localStorage.getItem(SEARCH_ENGINE_PREFERENCE_KEY) === id) {
      localStorage.setItem(SEARCH_ENGINE_PREFERENCE_KEY, DEFAULT_SEARCH_ENGINE_ID);
    }
  } catch (error) {
    console.error('Could not delete custom search engine:', error);
    return false;
  }

  window.updateGlintSearchSettings?.();
  return true;
}

function setDefaultSearchEngine(id) {
  if (!getSearchEngine(id)) return false;

  try {
    localStorage.setItem(SEARCH_ENGINE_PREFERENCE_KEY, id);
  } catch (error) {
    console.error('Could not update the default search engine:', error);
    return false;
  }

  window.updateGlintSearchSettings?.();
  return true;
}

function formatSearchUrl(searchUrl, query) {
  if (searchUrl === 'glint://search?q=%s') {
    return `glint://search?q=${encodeURIComponent(query)}`;
  }
  if (!isValidSearchUrlTemplate(searchUrl)) {
    console.error('Invalid search URL template:', searchUrl);
    return null;
  }
  return searchUrl.split('%s').join(encodeURIComponent(query));
}

function extractGlintSearchQuery(address) {
  let visited;
  try { visited = new URL(address); } catch { return null; }
  if (visited.protocol === 'glint:' && visited.hostname === 'search' &&
      visited.searchParams.has('q')) {
    const query = visited.searchParams.get('q')?.trim();
    return query && query.length <= 500
      ? { query, destinationUrl: visited.href, engineId: 'minisearch' } : null;
  }
  if (!['http:', 'https:'].includes(visited.protocol)) return null;
  const marker = 'GlintSearchPlaceholder';
  for (const engine of getSearchEngineCatalog()) {
    if (!isValidSearchUrlTemplate(engine.searchUrl)) continue;
    const template = new URL(engine.searchUrl.split('%s').join(marker));
    if (visited.origin !== template.origin) continue;
    const pathPlaceholder = template.pathname.includes(marker);
    if (pathPlaceholder) {
      const [before, after] = template.pathname.split(marker);
      if (!visited.pathname.startsWith(before) || !visited.pathname.endsWith(after)) continue;
    } else if (visited.pathname !== template.pathname) continue;
    let query = null, valid = true;
    for (const [name, value] of template.searchParams) {
      const actual = visited.searchParams.getAll(name);
      if (actual.length !== 1) { valid = false; break; }
      if (value.includes(marker)) {
        const [before, after] = value.split(marker);
        if (!actual[0].startsWith(before) || !actual[0].endsWith(after)) { valid = false; break; }
        const extracted = actual[0].slice(before.length, actual[0].length - after.length || undefined);
        if (query !== null && query !== extracted) { valid = false; break; }
        query = extracted;
      } else if (actual[0] !== value) { valid = false; break; }
    }
    if (!valid) continue;
    if (pathPlaceholder) {
      const [before, after] = template.pathname.split(marker);
      const encoded = visited.pathname.slice(before.length, visited.pathname.length - after.length || undefined);
      try {
        const extracted = decodeURIComponent(encoded);
        if (query !== null && query !== extracted) continue;
        query = extracted;
      } catch { continue; }
    }
    if (query && query.trim() && query.length <= 500) {
      return { query: query.trim(), destinationUrl: visited.href, engineId: engine.id };
    }
  }
  return null;
}

function resolveGlintSearchUrl(input, defaultEngineId = getDefaultSearchEngineId()) {
  const searchTerm = typeof input === 'string' ? input.trim() : '';
  if (!searchTerm) return null;
  if (/^glint:\/\//i.test(searchTerm) || /^https?:\/\//i.test(searchTerm)) {
    return searchTerm;
  }

  const engines = getSearchEngineCatalog();
  const keyword = searchTerm.match(/^(\S+)\s+([\s\S]+)$/);
  if (keyword) {
    const shortcutEngine = engines.find((engine) =>
      engine.shortcut && engine.shortcut.toLowerCase() === keyword[1].toLowerCase()
    );
    if (shortcutEngine) {
      return formatSearchUrl(shortcutEngine.searchUrl, keyword[2].trim());
    }
  }

  const isBareAddress = !/\s/.test(searchTerm) && (
    /^(?:localhost|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})(?::\d+)?(?:[/?#][^\s]*)?$/i.test(searchTerm) ||
    /^(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?(?:[/?#][^\s]*)?$/.test(searchTerm) ||
    /^\[[0-9a-f:]+\](?::\d+)?(?:[/?#][^\s]*)?$/i.test(searchTerm)
  );
  if (isBareAddress) return `https://${searchTerm}`;

  const defaultEngine = engines.find((engine) => engine.id === defaultEngineId) ||
    engines.find((engine) => engine.id === DEFAULT_SEARCH_ENGINE_ID);
  return defaultEngine ? formatSearchUrl(defaultEngine.searchUrl, searchTerm) : null;
}

window.glintSearchEngines = {
  defaultId: DEFAULT_SEARCH_ENGINE_ID,
  getCatalog: getSearchEngineCatalog,
  get: getSearchEngine,
  getDefaultId: getDefaultSearchEngineId,
  setDefault: setDefaultSearchEngine,
  saveCustom: saveCustomSearchEngine,
  deleteCustom: deleteCustomSearchEngine,
  formatUrl: formatSearchUrl,
  extractQuery: extractGlintSearchQuery,
  resolveUrl: resolveGlintSearchUrl
};
