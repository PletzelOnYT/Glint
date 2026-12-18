const LEGACY_STORAGE_KEY_MIGRATIONS = [
  ['pletzelgo_theme', 'glint_theme'],
  ['pletzelgo_search_engine', 'glint_search_engine'],
  ['pletzelgo_custom_search_engines', 'glint_custom_search_engines'],
  ['pletzelgo_tabs', 'glint_tabs'],
  ['pletzelgo_activeTabId', 'glint_activeTabId'],
  ['pletzelgo_tabCounter', 'glint_tabCounter'],
  ['pletzelgo_wisp', 'glint_wisp']
];

function migrateLegacyStorageKeys() {
  for (const [legacyKey, currentKey] of LEGACY_STORAGE_KEY_MIGRATIONS) {
    try {
      const legacyValue = localStorage.getItem(legacyKey);
      if (legacyValue === null) continue;

      if (localStorage.getItem(currentKey) === null) {
        localStorage.setItem(currentKey, legacyValue);
      }
      localStorage.removeItem(legacyKey);
    } catch (error) {
      console.error(`Could not migrate saved settings from ${legacyKey}:`, error);
    }
  }
}

migrateLegacyStorageKeys();

const SETTINGS_THEME_KEY = 'glint_theme';
const INTERNAL_PAGE_TITLES = {
  'glint://search': 'MiniSearch',
  'glint://settings': 'Settings - Glint',
  'glint://settings/appearance': 'Appearance - Settings',
  'glint://settings/search': 'Search engine - Settings',
  'glint://settings/searchEngines': 'Manage search engines and site search - Settings',
  'glint://settings/help': 'About Glint - Settings',
  'glint://settings/help/whats-new': "What's new - Glint",
  'glint://settings/help/technical': 'Technical information - Glint',
  'glint://settings/help/licenses': 'Open-source licenses - Glint'
};

function normalizeInternalPageUrl(value) {
  if (typeof value !== 'string' || !/^glint:\/\//i.test(value)) return null;

  try {
    const url = new URL(value);
    if (url.protocol !== 'glint:' || url.hash) {
      return null;
    }

    if (url.hostname.toLowerCase() === 'search') {
      if (url.pathname !== '' && url.pathname !== '/') return null;
      if ([...url.searchParams.keys()].some(key => key !== 'q')) return null;
      const query = url.searchParams.get('q');
      return query && query.trim() && query.length <= 2000
        ? `glint://search?q=${encodeURIComponent(query)}` : 'glint://search';
    }

    if (url.hostname.toLowerCase() !== 'settings' || url.search) return null;

    const path = url.pathname.replace(/\/+$/, '');
    const normalized = `glint://settings${path}`;
    return Object.hasOwn(INTERNAL_PAGE_TITLES, normalized) ? normalized : null;
  } catch (error) {
    console.error('Invalid Glint internal URL:', value, error);
    return null;
  }
}

function isInternalPageUrl(value) {
  return normalizeInternalPageUrl(value) !== null;
}

function setInternalPageIdentityPopoverOpen(isOpen) {
  const button = document.getElementById('internal-page-identity');
  const popover = document.getElementById('internal-page-identity-popover');
  if (!button || !popover) return;

  const shouldOpen = isOpen && !button.disabled;
  if (shouldOpen) {
    const buttonBounds = button.getBoundingClientRect();
    const popoverWidth = popover.getBoundingClientRect().width;
    const anchorCenter = buttonBounds.left + buttonBounds.width / 2;
    const left = Math.max(
      16,
      Math.min(anchorCenter - 21, window.innerWidth - popoverWidth - 16)
    );
    popover.style.setProperty('--identity-popover-top', `${buttonBounds.bottom + 8}px`);
    popover.style.setProperty('--identity-popover-left', `${left}px`);
    popover.style.setProperty(
      '--identity-popover-arrow-left',
      `${anchorCenter - left - 7}px`
    );
  }
  button.setAttribute('aria-expanded', String(shouldOpen));
  popover.setAttribute('aria-hidden', String(!shouldOpen));
  popover.classList.toggle('is-open', shouldOpen);
}

function updateInternalPageIdentity() {
  const container = document.querySelector('.address-bar-container');
  const button = document.getElementById('internal-page-identity');
  if (!container || !button) return false;

  const activeTab = window.tabs?.[window.activeTabId || 'newtab'];
  const isInternalPage = Boolean(
    activeTab?.isInternalPage && normalizeInternalPageUrl(activeTab.url)
  );
  container.classList.toggle('has-internal-page-identity', isInternalPage);
  button.disabled = !isInternalPage;
  button.tabIndex = isInternalPage ? 0 : -1;
  button.setAttribute('aria-hidden', String(!isInternalPage));
  setInternalPageIdentityPopoverOpen(false);
  return isInternalPage;
}

function initializeInternalPageIdentity() {
  const container = document.querySelector('.address-bar-container');
  const button = document.getElementById('internal-page-identity');
  const popover = document.getElementById('internal-page-identity-popover');
  const closeButton = popover?.querySelector('.internal-page-identity-popover-close');
  if (!container || !button || !popover || !closeButton || button.dataset.identityInitialized) return;

  button.dataset.identityInitialized = 'true';
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    setInternalPageIdentityPopoverOpen(button.getAttribute('aria-expanded') !== 'true');
  });
  closeButton.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    setInternalPageIdentityPopoverOpen(false);
    button.focus();
  });
  document.addEventListener('click', (event) => {
    if (!button.contains(event.target) && !popover.contains(event.target)) {
      setInternalPageIdentityPopoverOpen(false);
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && button.getAttribute('aria-expanded') === 'true') {
      setInternalPageIdentityPopoverOpen(false);
      button.focus();
    }
  });
  window.addEventListener('resize', () => {
    if (button.getAttribute('aria-expanded') === 'true') {
      setInternalPageIdentityPopoverOpen(true);
    }
  });

  updateInternalPageIdentity();
}

function applyGlintTheme(theme) {
  const selectedTheme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = selectedTheme;

  const favicon = document.getElementById('app-favicon');
  if (favicon) {
    favicon.href = selectedTheme === 'light'
      ? '/images/logo.png'
      : '/images/favicon.png';
  }

  document.querySelectorAll('input[name="glint-theme"]').forEach((input) => {
    input.checked = input.value === selectedTheme;
  });
}

function setGlintTheme(theme) {
  if (theme !== 'light' && theme !== 'dark') return;

  localStorage.setItem(SETTINGS_THEME_KEY, theme);
  applyGlintTheme(theme);
  window.dispatchEvent(new CustomEvent('glint:theme-changed', {
    detail: { theme }
  }));
}

const SETTINGS_NAV_ICON_PATHS = {
  user: '<circle cx="12" cy="8" r="3.25"></circle><path d="M5.5 19c.8-3 3.1-4.5 6.5-4.5s5.7 1.5 6.5 4.5"></path>',
  key: '<circle cx="8" cy="15.5" r="3.5"></circle><path d="m10.5 13 8-8 2 2-2 2 1.5 1.5-2 2L16.5 11l-3.5 3.5"></path>',
  shield: '<path d="M12 3 19 6v5c0 4.5-2.7 7.7-7 10-4.3-2.3-7-5.5-7-10V6l7-3Z"></path><path d="m9 12 2 2 4-4"></path>',
  performance: '<path d="M4.2 17a9 9 0 1 1 15.6 0"></path><path d="M12 13 16 9"></path><circle cx="12" cy="13" r="1"></circle><path d="M6 17h12"></path>',
  ai: '<path d="M12 3 13.7 9.3 20 11l-6.3 1.7L12 19l-1.7-6.3L4 11l6.3-1.7L12 3Z"></path><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"></path>',
  appearance: '<path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.4-3.4 1.5 1.5 0 0 1 1.1-2.6H18a3 3 0 0 0 3-3A9 9 0 0 0 12 3Z"></path><circle cx="7.5" cy="10" r=".8"></circle><circle cx="10" cy="6.8" r=".8"></circle><circle cx="14" cy="6.8" r=".8"></circle><circle cx="17" cy="10" r=".8"></circle>',
  search: '<circle cx="10.8" cy="10.8" r="6.3"></circle><path d="m15.5 15.5 4.2 4.2"></path>',
  browser: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"></rect><path d="M3.5 8.5h17M7 6.5h.1M9.5 6.5h.1"></path>',
  startup: '<path d="M12 3v9"></path><path d="M7.1 6.6a8 8 0 1 0 9.8 0"></path>',
  language: '<circle cx="12" cy="12" r="9"></circle><path d="M3.5 12h17M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"></path>',
  globe: '<circle cx="12" cy="12" r="9"></circle><path d="M3.5 12h17M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"></path>',
  chevron: '<path d="m9 18 6-6-6-6"></path>',
  edit: '<path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16l-1 4Z"></path>',
  delete: '<path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3"></path>',
  download: '<path d="M12 3v11m0 0 4-4m-4 4-4-4"></path><path d="M5 17v3h14v-3"></path>',
  accessibility: '<circle cx="12" cy="5" r="2"></circle><path d="m5 9 7 2 7-2M12 11l-1 5-3 4m4-4 3 4m-3-4v-5"></path>',
  system: '<rect x="3" y="4" width="18" height="13" rx="1.5"></rect><path d="M8 21h8m-4-4v4"></path>',
  reset: '<path d="M4.5 9A8 8 0 1 1 4 14"></path><path d="M4.5 4.5V9H9"></path>',
  extensions: '<path d="M9 4.5a2 2 0 1 1 4 0v2h5a1 1 0 0 1 1 1v4h-2a2 2 0 1 0 0 4h2v3a1 1 0 0 1-1 1h-5v-2a2 2 0 1 0-4 0v2H6a1 1 0 0 1-1-1v-5H3a2 2 0 1 1 0-4h2v-3a1 1 0 0 1 1-1h3v-2Z"></path>',
  about: '<circle cx="12" cy="12" r="9"></circle><path d="M12 11v5m0-8h.01"></path>'
};

let aboutMetadataPromise;
const ABOUT_METADATA_CACHE_KEY = 'glint_about_metadata_cache_v1';
const ABOUT_RELEASE_CACHE_KEY = 'glint_about_release_cache_v1';

const LICENSE_TEXT_URLS = {
  'MIT': 'https://spdx.org/licenses/MIT.html',
  'AGPL-3.0': 'https://spdx.org/licenses/AGPL-3.0-only.html',
  'AGPL-3.0-only': 'https://spdx.org/licenses/AGPL-3.0-only.html',
  'GPL-3.0-only': 'https://spdx.org/licenses/GPL-3.0-only.html',
  'GPL-3.0-or-later': 'https://spdx.org/licenses/GPL-3.0-or-later.html',
  'LGPL-3.0-only': 'https://spdx.org/licenses/LGPL-3.0-only.html',
  'LGPL-3.0-or-later': 'https://spdx.org/licenses/LGPL-3.0-or-later.html'
};

function readAboutMetadataCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(ABOUT_METADATA_CACHE_KEY) || 'null');
    return cached?.schemaVersion === 1 ? cached : null;
  } catch (error) {
    console.warn('Could not read the cached About Glint metadata:', error);
    return null;
  }
}

function saveAboutMetadataCache(cache) {
  try {
    localStorage.setItem(ABOUT_METADATA_CACHE_KEY, JSON.stringify(cache));
  } catch (error) {
    console.warn('Could not cache About Glint metadata:', error);
  }
}

async function fetchAboutJson(url, label) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`${label} request failed with HTTP ${response.status}`);
  const value = await response.json();
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} returned invalid JSON data`);
  }
  return value;
}

async function fetchRuntimeMetadata() {
  const sources = [
    ['/api/about/metadata', 'runtime'],
    ['/runtime-metadata.json', 'build']
  ];
  for (const [url, metadataSource] of sources) {
    try {
      const data = await fetchAboutJson(url, 'Glint technical metadata');
      if (!data.version || !data.buildIdentifier || !data.buildDate) {
        throw new Error('Incomplete technical metadata.');
      }
      return { ...data, metadataSource };
    } catch (error) {
      console.warn(`Could not load ${url}:`, error);
    }
  }
  throw new Error('Technical information is unavailable. Rebuild Glint and restart the server.');
}

function getAboutMetadata() {
  if (!aboutMetadataPromise) {
    aboutMetadataPromise = (async () => {
      const cached = readAboutMetadataCache();
      const [versionResult, runtimeResult, licensesResult] = await Promise.allSettled([
        fetchAboutJson('/version.json', 'Local version metadata'),
        fetchRuntimeMetadata(),
        fetchAboutJson('/licenses.json', 'Local dependency licenses')
      ]);
      const versionData = versionResult.status === 'fulfilled'
        ? versionResult.value
        : cached?.versionData || null;
      let runtimeData = runtimeResult.status === 'fulfilled'
        ? runtimeResult.value
        : cached?.runtimeData || null;
      let licenses = licensesResult.status === 'fulfilled'
        ? licensesResult.value
        : cached?.licenses || null;
      const runtimeVersionData = runtimeData?.version
        ? {
          name: 'Glint',
          version: runtimeData.version,
          releaseChannel: runtimeData.releaseChannel,
          build: runtimeData.buildIdentifier
        }
        : null;
      const resolvedVersionData = versionResult.status === 'fulfilled' ? versionData
        : runtimeResult.status === 'fulfilled' ? runtimeVersionData : versionData || runtimeVersionData;
      if (runtimeData && (runtimeData.version !== resolvedVersionData?.version ||
          runtimeData.buildIdentifier !== resolvedVersionData?.build)) runtimeData = null;
      if (licenses?.project?.version !== resolvedVersionData?.version) licenses = null;

      if (!resolvedVersionData?.version) {
        const error = versionResult.status === 'rejected' ? versionResult.reason : null;
        throw new Error(
          `Glint version metadata is unavailable from the local application${error ? `: ${error.message}` : ''}.`
        );
      }

      const cache = {
        schemaVersion: 1,
        versionData: resolvedVersionData,
        runtimeData,
        licenses
      };
      if (versionResult.status === 'fulfilled' ||
          runtimeResult.status === 'fulfilled' ||
          licensesResult.status === 'fulfilled') {
        saveAboutMetadataCache(cache);
      }

      const metadata = {
        ...runtimeData,
        version: resolvedVersionData.version,
        channel: resolvedVersionData.releaseChannel || 'The running build did not specify a release channel.',
        buildId: resolvedVersionData.build || 'The running build did not specify a build identifier.',
        versionData: resolvedVersionData,
        licenses,
        usedCachedData: (versionResult.status !== 'fulfilled' && Boolean(cached?.versionData)) ||
          (runtimeResult.status !== 'fulfilled' && Boolean(cached?.runtimeData)) ||
          (licensesResult.status !== 'fulfilled' && Boolean(cached?.licenses)),
        runtimeMetadataError: runtimeData
          ? null
          : runtimeResult.status === 'rejected'
            ? runtimeResult.reason.message
            : 'The running server did not include its runtime metadata.',
        licenseMetadataError: licenses
          ? null
          : licensesResult.status === 'rejected'
            ? licensesResult.reason.message
            : 'The running server did not include its generated license manifest.'
      };
      window.glintAboutMetadata = metadata;
      return metadata;
    })().catch((error) => {
      aboutMetadataPromise = null;
      throw error;
    });
  }
  return aboutMetadataPromise;
}

function renderAboutPage() {
  return `
    <section class="settings-about-overview" aria-labelledby="about-glint-title">
      <img class="settings-about-logo" src="/images/logo.png" alt="Glint logo">
      <h1 id="about-glint-title">Glint</h1>
      <p class="settings-about-description">Glint is a modern, lightweight web-based browser designed to provide a customizable and intuitive browsing experience.</p>
    </section>
    <section class="settings-about-version-card" aria-labelledby="about-version-heading">
      <div class="settings-about-version-copy">
        <h2 id="about-version-heading">Version information</h2>
        <p>Glint <span data-about-version>Loading…</span></p>
        <p class="settings-about-muted">Release channel: <span data-about-channel>Loading…</span></p>
        <p class="settings-about-muted">Build: <span data-about-build>Loading…</span></p>
      </div>
      <button class="settings-action-button settings-action-primary" type="button"
        data-check-for-updates>Check for updates</button>
      <p class="settings-about-update-status" data-about-update-status role="status" aria-live="polite">
        Check GitHub Releases for a newer published version.
      </p>
      <p class="settings-about-update-note">Glint does not install updates automatically. New releases, when published, are available on
        <a href="https://github.com/PletzelOnYT/PletzelGo/releases" target="_blank" rel="noopener noreferrer">GitHub Releases</a>.
      </p>
    </section>
    <p class="settings-about-cache-note" data-about-cache-note hidden role="status"></p>
    <nav class="settings-about-rows" aria-label="About Glint">
      <button class="settings-about-row" type="button" data-settings-url="glint://settings/help/whats-new">
        <span class="settings-about-row-icon">${renderSettingsNavIcon('about')}</span>
        <span class="settings-about-row-copy"><strong>What's new</strong><small>Recent changes from the project history</small></span>
        ${renderSettingsNavIcon('chevron')}
      </button>
      <a class="settings-about-row" href="https://github.com/PletzelOnYT/PletzelGo/issues"
        target="_blank" rel="noopener noreferrer">
        <span class="settings-about-row-icon">${renderSettingsNavIcon('globe')}</span>
        <span class="settings-about-row-copy"><strong>Report an issue</strong><small>Open the Glint issue tracker</small></span>
        <svg class="settings-ui-icon settings-about-external-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M14 4h6v6m0-6-9 9"></path><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"></path>
        </svg>
      </a>
      <a class="settings-about-row" href="https://github.com/PletzelOnYT/PletzelGo"
        target="_blank" rel="noopener noreferrer">
        <span class="settings-about-row-icon">${renderSettingsNavIcon('extensions')}</span>
        <span class="settings-about-row-copy"><strong>Source code</strong><small>Browse the Glint repository</small></span>
        <svg class="settings-ui-icon settings-about-external-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M14 4h6v6m0-6-9 9"></path><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"></path>
        </svg>
      </a>
      <button class="settings-about-row" type="button" data-settings-url="glint://settings/help/technical">
        <span class="settings-about-row-icon">${renderSettingsNavIcon('system')}</span>
        <span class="settings-about-row-copy"><strong>Technical information</strong><small>Browser, build, and engine details</small></span>
        ${renderSettingsNavIcon('chevron')}
      </button>
      <button class="settings-about-row" type="button" data-settings-url="glint://settings/help/licenses">
        <span class="settings-about-row-icon">${renderSettingsNavIcon('extensions')}</span>
        <span class="settings-about-row-copy"><strong>Open-source licenses</strong><small>Glint and third-party runtime dependencies</small></span>
        ${renderSettingsNavIcon('chevron')}
      </button>
    </nav>
    <footer class="settings-about-footer">
      <p>Glint is developed and maintained by Pletzel.</p>
      <p>Based in part on the original Glint proxy project, with credits to Griffin and the Hydra Network team.</p>
      <p>MiniSearch search functionality is by <a href="https://github.com/felladrin/MiniSearch" target="_blank" rel="noopener noreferrer">felladrin and MiniSearch contributors</a>, used under Apache 2.0. Glint's internal-page and theme integration are Glint-specific modifications.</p>
      <p>Glint is licensed under the GNU Affero General Public License v3.0 (AGPL-3.0).</p>
      <nav class="settings-about-links" aria-label="Glint attribution and legal information">
        <a href="https://github.com/PletzelOnYT/PletzelGo" target="_blank" rel="noopener noreferrer">Glint source</a>
        <a href="https://spdx.org/licenses/AGPL-3.0-only.html" target="_blank" rel="noopener noreferrer">AGPL-3.0 license text</a>
        <a href="https://github.com/justatmeasthis1/THRproxy" target="_blank" rel="noopener noreferrer">Original project credits</a>
      </nav>
      <p class="settings-about-note">This independently maintained project is not affiliated with or endorsed by Griffin or the Hydra Network.</p>
    </footer>
  `;
}

function renderAboutTechnicalPage() {
  return `
    <div class="settings-subpage-heading">
      ${renderSettingsBackButton('glint://settings/help')}
      <h1>Technical information</h1>
    </div>
    <p class="settings-lead">Glint's software version is separate from the host browser version. The host browser runs this web app.</p>
    <p class="settings-about-cache-note" data-about-cache-note hidden role="status"></p>
    <dl class="settings-about-details" data-about-technical-details>
      <div><dt>Glint version</dt><dd data-about-version>Loading…</dd></div>
      <div><dt>Build identifier</dt><dd data-about-build>Loading…</dd></div>
      <div><dt>Build date</dt><dd data-about-build-date>Loading…</dd></div>
      <div><dt>Release channel</dt><dd data-about-channel>Loading…</dd></div>
      <div><dt>Host browser</dt><dd data-about-browser>Detecting…</dd></div>
      <div><dt>Host operating system</dt><dd data-about-os>Detecting…</dd></div>
      <div><dt>Proxy engine</dt><dd data-about-proxy-engine>Loading…</dd></div>
      <div><dt>Transport engine</dt><dd data-about-transport-engine>Loading…</dd></div>
      <div><dt>Server runtime</dt><dd data-about-runtime>Loading…</dd></div>
      <div><dt>Server framework</dt><dd data-about-framework>Loading…</dd></div>
      <div><dt>Server architecture</dt><dd data-about-architecture>Loading…</dd></div>
      <div><dt>Commit identifier</dt><dd data-about-commit>Loading…</dd></div>
    </dl>
  `;
}

function renderAboutChangelogPage() {
  return `
    <div class="settings-subpage-heading">
      ${renderSettingsBackButton('glint://settings/help')}
      <h1>What's new</h1>
    </div>
    <p class="settings-lead">Release notes for Glint. Installed version: <span data-about-version>Loading…</span>.</p>
    <p class="settings-about-cache-note" data-about-cache-note hidden role="status"></p>
    <p class="settings-about-muted" data-about-changelog-status role="status">Loading release notes…</p>
    <ol class="settings-about-changelog" data-about-changelog aria-live="polite">
      <li>Loading release notes…</li>
    </ol>
    <a class="settings-about-history-link" href="https://github.com/PletzelOnYT/PletzelGo/releases"
      target="_blank" rel="noopener noreferrer">View published releases
      <svg class="settings-ui-icon settings-about-external-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14 4h6v6m0-6-9 9"></path><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"></path>
      </svg>
    </a>
  `;
}

function renderAboutLicensesPage() {
  return `
    <div class="settings-subpage-heading">
      ${renderSettingsBackButton('glint://settings/help')}
      <h1>Open-source licenses</h1>
    </div>
    <p class="settings-lead">This page includes the license texts and repository links reported by the installed runtime packages.</p>
    <p class="settings-about-cache-note" data-about-cache-note hidden role="status"></p>
    <section class="settings-about-license-section" aria-labelledby="about-glint-license-heading">
      <h2 id="about-glint-license-heading">Glint</h2>
      <div class="settings-about-license-row">
        <span>Glint <span data-about-version>Loading…</span></span>
        <a data-about-project-license-link target="_blank" rel="noopener noreferrer">Loading license metadata…</a>
      </div>
      <p class="settings-about-license-note" data-about-license-discrepancy hidden></p>
      <details class="settings-about-license-text">
        <summary>View bundled Glint license text</summary>
        <pre data-about-project-license-text>Loading…</pre>
      </details>
    </section>
    <section class="settings-about-license-section" aria-labelledby="about-dependency-license-heading">
      <h2 id="about-dependency-license-heading">Direct runtime dependencies</h2>
      <ul class="settings-about-license-list" data-about-license-list>
        <li>Loading installed dependency information…</li>
      </ul>
    </section>
  `;
}

function getHostBrowser() {
  const userAgent = navigator.userAgent;
  const browserMatchers = [
    [/Edg\/([\d.]+)/, 'Microsoft Edge'],
    [/OPR\/([\d.]+)/, 'Opera'],
    [/Firefox\/([\d.]+)/, 'Mozilla Firefox'],
    [/Chrome\/([\d.]+)/, 'Google Chrome'],
    [/Chromium\/([\d.]+)/, 'Chromium'],
    [/Version\/([\d.]+).*Safari/, 'Safari']
  ];
  const match = browserMatchers.map(([pattern, name]) => {
    const version = userAgent.match(pattern)?.[1];
    return version ? `${name} ${version}` : null;
  }).find(Boolean);
  return match || 'The host browser does not disclose its product and version.';
}

function getHostOperatingSystem() {
  const platform = navigator.userAgentData?.platform || navigator.platform || navigator.userAgent;
  if (/Windows/i.test(platform)) return 'Windows';
  if (/Mac|iPhone|iPad/i.test(platform)) return /iPhone|iPad/i.test(platform) ? 'iOS' : 'macOS';
  if (/Android/i.test(platform)) return 'Android';
  if (/CrOS/i.test(platform)) return 'ChromeOS';
  if (/Linux/i.test(platform)) return 'Linux';
  return 'The host browser does not expose its operating system.';
}

function getDependency(metadata, name) {
  return metadata.licenses?.dependencies?.find((dependency) => dependency.name === name);
}

function createAboutExternalLink(href, label) {
  if (typeof href !== 'string') return null;
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:') return null;
    const link = document.createElement('a');
    link.href = url.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = label;
    return link;
  } catch (error) {
    console.warn('Ignoring an invalid About Glint link:', href, error);
    return null;
  }
}

function createLicenseTextDetails(label, text, source) {
  const details = document.createElement('details');
  details.className = 'settings-about-license-text';
  const summary = document.createElement('summary');
  summary.textContent = label;
  const pre = document.createElement('pre');
  pre.textContent = text || `No license text was bundled${source ? ` (${source})` : ''}. Follow the SPDX reference for the declared license.`;
  details.append(summary, pre);
  return details;
}

function fillAboutMetadata(page) {
  if (!page?.isConnected) return;
  const browser = page.querySelector('[data-about-browser]');
  if (browser) browser.textContent = getHostBrowser();
  const operatingSystem = page.querySelector('[data-about-os]');
  if (operatingSystem) operatingSystem.textContent = getHostOperatingSystem();

  getAboutMetadata().then((metadata) => {
    if (!page.isConnected) return;
    page.querySelectorAll('[data-about-version]').forEach((element) => {
      element.textContent = metadata.version;
    });
    page.querySelectorAll('[data-about-channel]').forEach((element) => {
      element.textContent = metadata.channel;
    });

    const build = page.querySelector('[data-about-build]');
    if (build) build.textContent = metadata.buildId;
    const buildDate = page.querySelector('[data-about-build-date]');
    if (buildDate) {
      buildDate.textContent = metadata.buildDate || metadata.runtimeMetadataError ||
        'The running server did not include a build timestamp.';
    }
    const runtime = page.querySelector('[data-about-runtime]');
    if (runtime) {
      runtime.textContent = metadata.serverRuntime || metadata.runtimeMetadataError ||
        'The running server did not report its Node.js runtime.';
    }
    const framework = page.querySelector('[data-about-framework]');
    if (framework) {
      framework.textContent = metadata.serverFramework || metadata.runtimeMetadataError ||
        'The running server did not report its framework version.';
    }
    const architecture = page.querySelector('[data-about-architecture]');
    if (architecture) {
      architecture.textContent = metadata.serverArchitecture
        ? `${metadata.serverArchitecture} (${metadata.serverPlatform || 'platform not reported'})`
        : metadata.runtimeMetadataError || 'The running server did not report its architecture.';
    }
    const commit = page.querySelector('[data-about-commit]');
    if (commit) {
      commit.textContent = metadata.commitId || metadata.commitStatus ||
        metadata.runtimeMetadataError || 'This deployment did not include a commit identifier.';
    }

    const proxyEngine = getDependency(metadata, '@mercuryworkshop/scramjet');
    const proxyElement = page.querySelector('[data-about-proxy-engine]');
    if (proxyElement) {
      proxyElement.textContent = metadata.proxyEngine?.version
        ? `${metadata.proxyEngine.name} ${metadata.proxyEngine.version}`
        : proxyEngine
          ? `Scramjet ${proxyEngine.version}`
          : 'The running server did not report its Scramjet package version.';
    }
    const transportElement = page.querySelector('[data-about-transport-engine]');
    if (transportElement) {
      const components = metadata.transportEngine?.components || [];
      transportElement.textContent = components.length
        ? `${metadata.transportEngine.name}: ${components
          .map(({ name, version }) => version ? `${name} ${version}` : `${name} version was not reported`)
          .join(', ')}`
        : 'The running server did not report its transport package versions.';
    }

    const cacheNote = page.querySelector('[data-about-cache-note]');
    if (cacheNote) {
      const notes = [];
      if (metadata.metadataSource === 'build') notes.push('Showing information recorded when Glint was built. The live server information is unavailable.');
      if (metadata.usedCachedData) notes.push('Some information is from the last successfully cached copy.');
      cacheNote.hidden = !notes.length;
      cacheNote.textContent = notes.join(' ');
    }
    if (metadata.metadataSource === 'build') {
      for (const [selector, label] of [
        ['[data-about-runtime]', 'Build runtime'],
        ['[data-about-framework]', 'Build framework'],
        ['[data-about-architecture]', 'Build architecture']
      ]) {
        const value = page.querySelector(selector);
        if (value?.previousElementSibling) value.previousElementSibling.textContent = label;
      }
    }

    const licenses = metadata.licenses;
    const project = licenses?.project;
    const projectLicenseLink = page.querySelector('[data-about-project-license-link]');
    if (projectLicenseLink) {
      const licenseUrl = project?.licenseUrl || LICENSE_TEXT_URLS[project?.packageLicense];
      projectLicenseLink.textContent = project?.packageLicense ||
        'The project package did not declare a license identifier.';
      if (licenseUrl) projectLicenseLink.href = licenseUrl;
      else projectLicenseLink.removeAttribute('href');
    }
    const projectLicenseText = page.querySelector('[data-about-project-license-text]');
    if (projectLicenseText) {
      projectLicenseText.textContent = project?.licenseText ||
        'The deployment did not include the project LICENSE file.';
    }
    const discrepancy = page.querySelector('[data-about-license-discrepancy]');
    if (discrepancy && project?.licenseMismatch) {
      discrepancy.hidden = false;
      discrepancy.textContent = `License declarations differ: package.json declares ${project.packageLicense}, while version.json declares ${project.versionMetadataLicense}. This page preserves both declarations and the bundled LICENSE text; it does not resolve or change the project's license.`;
    }

    const licenseList = page.querySelector('[data-about-license-list]');
    if (licenseList) {
      const entries = Array.isArray(licenses?.dependencies) ? licenses.dependencies : [];
      licenseList.replaceChildren(...entries.map((dependency) => {
        const item = document.createElement('li');
        const packageName = document.createElement('strong');
        packageName.textContent = `${dependency.name} ${dependency.version}`;
        const heading = document.createElement('div');
        heading.className = 'settings-about-license-entry-heading';
        heading.append(packageName);

        const links = document.createElement('div');
        links.className = 'settings-about-license-entry-links';
        const licenseLink = createAboutExternalLink(
          dependency.licenseUrl || LICENSE_TEXT_URLS[dependency.license],
          dependency.license || 'No license identifier in package metadata'
        );
        if (licenseLink) links.append(licenseLink);
        else {
          const licenseLabel = document.createElement('span');
          licenseLabel.textContent = dependency.license || 'No license identifier in package metadata';
          links.append(licenseLabel);
        }
        const repositoryLink = createAboutExternalLink(dependency.repository, 'Repository');
        if (repositoryLink) links.append(repositoryLink);
        else {
          const repositoryNote = document.createElement('span');
          repositoryNote.textContent = 'Repository link not provided by package metadata';
          links.append(repositoryNote);
        }
        item.append(heading, links);
        item.append(createLicenseTextDetails(
          `View ${dependency.license || 'declared'} license text`,
          dependency.licenseText,
          dependency.licenseTextSource
        ));
        if (dependency.notices?.length) {
          const noticeText = dependency.notices.map(({ file, text }) => `${file}\n${text}`).join('\n\n');
          item.append(createLicenseTextDetails('View package notices', noticeText, 'NOTICE file'));
        }
        return item;
      }));
      if (!entries.length) {
        licenseList.textContent = metadata.licenseMetadataError ||
          'The generated local license manifest contains no direct runtime dependencies.';
      }
    }
  }).catch((error) => {
    console.error('Could not load About Glint metadata:', error);
    if (!page.isConnected) return;
    const explanation = `Local About metadata could not be loaded: ${error.message}`;
    page.querySelectorAll('[data-about-version], [data-about-channel], [data-about-build], [data-about-build-date], [data-about-runtime], [data-about-framework], [data-about-architecture], [data-about-commit], [data-about-proxy-engine], [data-about-transport-engine]').forEach((element) => {
      element.textContent = explanation;
    });
    const licenseList = page.querySelector('[data-about-license-list]');
    if (licenseList) licenseList.textContent = explanation;
    const cacheNote = page.querySelector('[data-about-cache-note]');
    if (cacheNote) {
      cacheNote.hidden = false;
      cacheNote.textContent = explanation;
    }
  });
}

function parseSemanticVersion(value) {
  const match = String(value).match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  return {
    core: match.slice(1, 4).map(Number),
    prerelease: match[4] ? match[4].split('.') : null
  };
}

function compareSemanticVersions(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left.core[index] !== right.core[index]) return left.core[index] < right.core[index] ? -1 : 1;
  }
  if (!left.prerelease && !right.prerelease) return 0;
  if (!left.prerelease) return 1;
  if (!right.prerelease) return -1;
  for (let index = 0; index < Math.max(left.prerelease.length, right.prerelease.length); index += 1) {
    const leftPart = left.prerelease[index];
    const rightPart = right.prerelease[index];
    if (leftPart === undefined) return -1;
    if (rightPart === undefined) return 1;
    if (leftPart === rightPart) continue;
    const leftNumeric = /^\d+$/.test(leftPart);
    const rightNumeric = /^\d+$/.test(rightPart);
    if (leftNumeric && rightNumeric) return Number(leftPart) < Number(rightPart) ? -1 : 1;
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
    return leftPart < rightPart ? -1 : 1;
  }
  return 0;
}

async function checkForGlintUpdates(button) {
  const status = document.querySelector('[data-about-update-status]');
  if (!status || button.disabled) return;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  status.textContent = 'Checking for updates…';

  try {
    const metadata = await getAboutMetadata();
    const installedIdentifier = metadata.channel === 'Development' || metadata.channel === 'Beta'
      ? metadata.buildId : metadata.version;
    const currentVersion = parseSemanticVersion(installedIdentifier);
    if (!currentVersion) throw new Error(`Invalid Glint version: ${metadata.version}`);

    let release;
    let checkedAt;
    let usingCachedRelease = false;
    try {
      const response = await fetch('https://api.github.com/repos/PletzelOnYT/PletzelGo/releases?per_page=100', {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store'
      });
      if (!response.ok) throw new Error(`GitHub Releases returned HTTP ${response.status}`);

      const releases = await response.json();
      if (!Array.isArray(releases)) throw new Error('GitHub returned invalid release information.');
      release = releases.filter((candidate) =>
        !candidate.draft && parseSemanticVersion(candidate.tag_name) &&
        (metadata.channel !== 'Stable' || !candidate.prerelease)
      ).sort((left, right) => compareSemanticVersions(
        parseSemanticVersion(right.tag_name), parseSemanticVersion(left.tag_name)
      ))[0];
      if (!release) {
        status.textContent = `Installed: ${installedIdentifier}. No published release is available for this channel.`;
        return;
      }
      if (release) {
        const releaseUrl = new URL(release.html_url);
        if (!release.tag_name || releaseUrl.hostname !== 'github.com' || releaseUrl.protocol !== 'https:') {
          throw new Error('GitHub returned invalid release information.');
        }
        release = {
          tag_name: release.tag_name,
          html_url: releaseUrl.href,
          prerelease: Boolean(release.prerelease)
        };
        checkedAt = new Date().toISOString();
        try {
          localStorage.setItem(ABOUT_RELEASE_CACHE_KEY, JSON.stringify({
            schemaVersion: 1,
            channel: metadata.channel,
            checkedAt,
            release
          }));
        } catch (error) {
          console.warn('Could not cache the latest GitHub release information:', error);
        }
      }
    } catch (error) {
      console.warn('Live GitHub release information could not be refreshed:', error);
    }

    if (!release) {
      try {
        const cached = JSON.parse(localStorage.getItem(ABOUT_RELEASE_CACHE_KEY) || 'null');
        if (cached?.schemaVersion === 1 && cached.channel === metadata.channel &&
            cached.release?.tag_name && cached.release?.html_url &&
            !Number.isNaN(Date.parse(cached.checkedAt))) {
          const cachedUrl = new URL(cached.release.html_url);
          if (cachedUrl.protocol === 'https:' && cachedUrl.hostname === 'github.com') {
            release = cached.release;
            checkedAt = cached.checkedAt;
            usingCachedRelease = true;
          }
        }
      } catch (error) {
        console.warn('Could not read the cached GitHub release information:', error);
      }
    }
    if (!release) {
      status.textContent = 'Unable to check for updates. GitHub has no published release for this channel, and no successful release check is cached.';
      return;
    }

    const latestVersion = parseSemanticVersion(release.tag_name);
    const releaseUrl = new URL(release.html_url);
    if (!latestVersion || releaseUrl.hostname !== 'github.com') {
      throw new Error('GitHub returned invalid release information.');
    }
    const cacheNote = usingCachedRelease
      ? ` Last successful GitHub check: ${new Date(checkedAt).toLocaleString()}.`
      : '';
    if (compareSemanticVersions(latestVersion, currentVersion) > 0) {
      status.replaceChildren(document.createTextNode(`Installed: ${installedIdentifier}. Latest published: ${release.tag_name}. An update is available. `));
      const link = document.createElement('a');
      link.href = releaseUrl.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'View release';
      status.append(link);
      if (cacheNote) status.append(document.createTextNode(cacheNote));
    } else {
      status.textContent = `Installed: ${installedIdentifier}. Latest published: ${release.tag_name}. ${compareSemanticVersions(currentVersion, latestVersion) > 0 ? "This installation is ahead of the published release." : "Glint is up to date."}${cacheNote}`;
    }
  } catch (error) {
    console.error('Could not check for Glint updates:', error);
    const message = error instanceof Error ? error.message : String(error);
    status.textContent = `Unable to check for updates. ${message}`;
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}

function renderAboutChangelog(list, entries) {
  list.replaceChildren(...entries.map((entry) => {
    const item = document.createElement('li');
    const title = document.createElement('h2');
    title.textContent = `Glint ${entry.version} · ${entry.releaseChannel} · ${entry.updateType}`;
    const date = document.createElement('time');
    date.dateTime = entry.releaseDate;
    date.textContent = entry.releaseDate;
    item.append(title, date);
    for (const [key, label] of [['added', 'Added features'], ['improvements', 'Improvements'], ['bugFixes', 'Bug fixes']]) {
      if (!entry[key]?.length) continue;
      const heading = document.createElement('h3');
      heading.textContent = label;
      const notes = document.createElement('ul');
      for (const text of entry[key]) {
        const note = document.createElement('li');
        note.textContent = text;
        notes.append(note);
      }
      item.append(heading, notes);
    }
    return item;
  }));
}

async function loadAboutChangelog(page) {
  const list = page.querySelector('[data-about-changelog]');
  const status = page.querySelector('[data-about-changelog-status]');
  if (!list) return;
  try {
    const data = await fetchAboutJson('/changelog.json', 'Local release notes');
    if (data.schemaVersion !== 1 || !Array.isArray(data.entries)) {
      throw new Error('The local changelog format is invalid.');
    }
    if (!page.isConnected) return;
    renderAboutChangelog(list, data.entries);
    if (status) status.textContent = 'Release notes included with this installation, newest first.';
  } catch (error) {
    if (!page.isConnected) return;
    list.textContent = 'Release notes could not be loaded. Please try again.';
    if (status) status.textContent = error.message;
  }
}

function renderSettingsNavIcon(name) {
  return `<svg class="settings-ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${SETTINGS_NAV_ICON_PATHS[name]}</svg>`;
}

function getSettingsNavigation(activeUrl) {
  const sections = [
    { title: 'You and Glint', icon: 'user', url: 'glint://settings' },
    { title: 'Autofill and passwords', icon: 'key' },
    { title: 'Privacy and security', icon: 'shield' },
    { title: 'Performance', icon: 'performance' },
    { title: 'AI in Glint', icon: 'ai' },
    { title: 'Appearance', icon: 'appearance', url: 'glint://settings/appearance' },
    { title: 'Search engine', icon: 'search', url: 'glint://settings/search', activeRoutes: ['glint://settings/searchEngines'] },
    { title: 'Default browser', icon: 'browser' },
    { title: 'On startup', icon: 'startup', separatorAfter: true },
    { title: 'Languages', icon: 'language' },
    { title: 'Downloads', icon: 'download' },
    { title: 'Accessibility', icon: 'accessibility' },
    { title: 'System', icon: 'system' },
    { title: 'Reset settings', icon: 'reset', separatorAfter: true },
    { title: 'Extensions', icon: 'extensions' },
    {
      title: 'About Glint',
      icon: 'about',
      url: 'glint://settings/help',
      activeRoutes: [
        'glint://settings/help/whats-new',
        'glint://settings/help/technical',
        'glint://settings/help/licenses'
      ]
    }
  ];

  return sections.map(({ title, icon, url, activeRoutes = [], separatorAfter }) => {
    const isCurrent = url === activeUrl || activeRoutes.includes(activeUrl);
    const isAvailable = Boolean(url);
    const item = `
      <button class="settings-nav-item" type="button"
        ${isCurrent ? 'aria-current="page"' : ''}
        ${isAvailable ? `data-settings-url="${url}"` : 'disabled'}
        ${isAvailable ? '' : 'title="Not available yet"'}
        aria-label="${title}${isAvailable ? '' : ' (not available yet)'}">
        ${renderSettingsNavIcon(icon)}
        <span>${title}</span>
      </button>
    `;
    return item + (separatorAfter
      ? '<div class="settings-nav-divider" role="separator"></div>'
      : '');
  }).join('');
}

function escapeSettingsHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function renderSettingsBackButton(targetUrl) {
  return `
    <button class="settings-back-button" type="button"
      data-settings-url="${escapeSettingsHtml(targetUrl)}" aria-label="Back" title="Back">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M20 12H4m0 0 7-7m-7 7 7 7"></path>
      </svg>
    </button>
  `;
}

function renderSearchEngineIcon(engine, size = '') {
  if (!engine.iconUrl) {
    return `<span class="search-engine-icon search-engine-icon-custom ${size}" aria-hidden="true">${renderSettingsNavIcon('globe')}</span>`;
  }
  const customIconAttribute = engine.id.startsWith('custom-')
    ? 'data-custom-search-engine-icon'
    : '';
  return `<img class="search-engine-icon ${size}" src="${escapeSettingsHtml(engine.iconUrl)}" alt="" ${customIconAttribute}>`;
}

function renderSearchEngineModal(currentEngineId) {
  const searchEngines = window.glintSearchEngines;
  const engines = searchEngines?.getCatalog() || [];
  return `
    <div class="settings-modal-backdrop" id="search-engine-modal"
      data-default-engine="${escapeSettingsHtml(currentEngineId)}" hidden>
      <section class="settings-selection-modal" role="dialog" aria-modal="true"
        aria-labelledby="search-engine-modal-title" tabindex="-1">
        <h2 id="search-engine-modal-title">Change search engine</h2>
        <fieldset class="search-engine-choice-list">
          <legend>Choose your default search engine</legend>
          ${engines.map((engine) => `
            <label class="search-engine-choice">
              <input type="radio" name="default-search-engine" value="${escapeSettingsHtml(engine.id)}"
                ${engine.id === currentEngineId ? 'checked' : ''}>
              ${renderSearchEngineIcon(engine)}
              <span class="search-engine-choice-name">${escapeSettingsHtml(engine.name)}</span>
            </label>
          `).join('')}
        </fieldset>
        <footer class="settings-modal-actions">
          <button class="settings-action-button" type="button" data-search-engine-cancel>Cancel</button>
          <button class="settings-action-button settings-action-primary" type="button"
            data-search-engine-apply disabled>
            Set as default
          </button>
        </footer>
        <p class="search-engine-modal-error" role="alert" hidden></p>
      </section>
    </div>
  `;
}

function renderSearchSettingsPage() {
  const searchEngines = window.glintSearchEngines;
  const selectedId = searchEngines?.getDefaultId() || 'minisearch';
  const selectedEngine = searchEngines?.get(selectedId);
  if (!selectedEngine) return '<h1>Search engine</h1>';

  return `
    <h1>Search engine</h1>
    <section class="settings-card search-engine-settings-card">
      <h2>Search engine</h2>
      <p class="settings-lead">The search engine you choose will be used when searching from the address bar and the new tab page.</p>
      <div class="search-engine-current">
        ${renderSearchEngineIcon(selectedEngine)}
        <span class="search-engine-current-name">${escapeSettingsHtml(selectedEngine.name)}</span>
        <button class="settings-action-button search-engine-change-button" type="button"
          data-search-engine-change>Change</button>
      </div>
      <div class="search-engine-divider"></div>
      <button class="search-engine-manage-row" type="button"
        data-settings-url="glint://settings/searchEngines">
        <span>Manage search engines and site search</span>
        ${renderSettingsNavIcon('chevron')}
      </button>
    </section>
    <section class="settings-card settings-suggestion-card" aria-label="Search suggestions">
      <h2>Search suggestions</h2>
      ${[
        ['ai', 'Glinter AI search suggestions', 'Get intelligent search suggestions as you type using the local Glinter model.'],
        ['web', 'Optional Wikipedia knowledge', 'With Glinter suggestions on, send sparse search text to Wikipedia after a pause. Off by default; browsing history is never sent.'],
        ['minisearchKnowledge', 'Use MiniSearch result titles', 'Use public result titles and their search context for local Glinter suggestions. Stored on this device; off by default.'],
        ['searches', 'Previous search suggestions', 'Suggest searches you entered before.'],
        ['history', 'Browsing history suggestions', 'Suggest pages and domains you visited in Glint.']
      ].map(([key, label, description]) => `
        <label class="settings-suggestion-option">
          <span><strong>${label}</strong><small>${description}</small></span>
          <input type="checkbox" data-suggestion-preference="${key}"
            ${window.glintSuggestions?.getPreferences()[key] ? 'checked' : ''}>
        </label>
      `).join('')}
    </section>
    ${renderSearchEngineModal(selectedId)}
  `;
}

function renderManagedSearchEngine(engine, defaultEngineId) {
  const isDefault = engine.id === defaultEngineId;
  const isCustom = engine.id.startsWith('custom-');
  const detail = engine.shortcut
    ? escapeSettingsHtml(engine.shortcut)
    : escapeSettingsHtml(new URL(engine.searchUrl.split('%s').join('query')).hostname);
  return `
    <div class="managed-search-engine">
      ${renderSearchEngineIcon(engine)}
      <span class="managed-search-engine-name">${escapeSettingsHtml(engine.name)}${isDefault ? ' (Default)' : ''}</span>
      <span class="managed-search-engine-detail">${detail}</span>
      <div class="managed-search-engine-actions">
        ${isDefault
          ? ''
          : `<button class="settings-action-button managed-engine-default" type="button"
              data-search-engine-default="${escapeSettingsHtml(engine.id)}">Set as default</button>`}
        ${isCustom ? `
          <button class="settings-icon-button" type="button"
            data-search-engine-edit="${escapeSettingsHtml(engine.id)}" aria-label="Edit ${escapeSettingsHtml(engine.name)}">
            ${renderSettingsNavIcon('edit')}
          </button>
          <button class="settings-icon-button" type="button"
            data-search-engine-delete="${escapeSettingsHtml(engine.id)}" aria-label="Delete ${escapeSettingsHtml(engine.name)}">
            ${renderSettingsNavIcon('delete')}
          </button>
        ` : ''}
      </div>
    </div>
  `;
}

function renderSearchEnginesManagementPage() {
  const searchEngines = window.glintSearchEngines;
  const engines = searchEngines?.getCatalog() || [];
  const defaultId = searchEngines?.getDefaultId() || 'minisearch';
  return `
    <div class="settings-subpage-heading">
      ${renderSettingsBackButton('glint://settings/search')}
      <h1>Manage search engines and site search</h1>
    </div>
    <section class="settings-card search-engine-management-card">
      <h2>Search engines</h2>
      <p class="search-engine-management-description">To use a search engine other than the default, type its shortcut in the address bar. You can also change your default search engine here.</p>
      <p class="search-engine-form-error" id="search-engine-management-error" role="alert" hidden></p>
      <div class="managed-search-engine-table-header" aria-hidden="true">
        <span></span><span>Name</span><span>Shortcut</span><span></span>
      </div>
      <div class="managed-search-engine-list">
        ${engines.map((engine) => renderManagedSearchEngine(engine, defaultId)).join('')}
      </div>
    </section>
    <section class="settings-card custom-search-engine-card">
      <h2 id="custom-search-engine-heading">Add a search engine</h2>
      <p class="settings-lead">Add a search provider using its search URL and a shortcut.</p>
      <form id="custom-search-engine-form" class="custom-search-engine-form">
        <label>
          <span>Search engine name</span>
          <input name="name" type="text" maxlength="80" required autocomplete="off">
        </label>
        <label>
          <span>Shortcut</span>
          <input name="shortcut" type="text" maxlength="40" required autocomplete="off"
            aria-describedby="search-engine-shortcut-help">
          <small id="search-engine-shortcut-help">Type the shortcut followed by a search term in the address bar.</small>
        </label>
        <label class="custom-search-url-field">
          <span>Search URL</span>
          <input name="searchUrl" type="text" required autocomplete="off"
            aria-describedby="search-engine-url-help" placeholder="https://example.com/search?q=%s">
          <small id="search-engine-url-help">Use %s where the search term should be inserted.</small>
        </label>
        <p class="search-engine-form-error" id="search-engine-form-error" role="alert" hidden></p>
        <div class="custom-search-engine-actions">
          <button class="settings-action-button custom-engine-cancel-edit" type="button" data-cancel-engine-edit hidden>Cancel edit</button>
          <button class="settings-action-button settings-action-primary custom-engine-submit" type="submit">Add</button>
        </div>
      </form>
    </section>
  `;
}

function renderSettingsPage(url) {
  const internalPage = document.getElementById('internal-page');
  if (!internalPage) return;

  const isAppearance = url === 'glint://settings/appearance';
  const isSearch = url === 'glint://settings/search';
  const isSearchManagement = url === 'glint://settings/searchEngines';
  const isAbout = url === 'glint://settings/help';
  const isAboutTechnical = url === 'glint://settings/help/technical';
  const isAboutChangelog = url === 'glint://settings/help/whats-new';
  const isAboutLicenses = url === 'glint://settings/help/licenses';
  const theme = document.documentElement.dataset.theme || 'dark';
  const content = isAppearance
    ? `
      <h1>Appearance</h1>
      <section class="settings-card settings-theme-card" aria-labelledby="appearance-theme-heading">
        <h2 id="appearance-theme-heading">Theme</h2>
        ${['light', 'dark'].map((option) => `
          <label class="settings-theme-option">
            <input type="radio" name="glint-theme" value="${option}"
              ${theme === option ? 'checked' : ''}>
            <span>${option === 'light' ? 'Light' : 'Dark'}</span>
          </label>
        `).join('')}
      </section>
    `
    : isSearch
      ? renderSearchSettingsPage()
      : isSearchManagement
        ? renderSearchEnginesManagementPage()
        : isAbout
          ? renderAboutPage()
          : isAboutTechnical
            ? renderAboutTechnicalPage()
            : isAboutChangelog
              ? renderAboutChangelogPage()
              : isAboutLicenses
                ? renderAboutLicensesPage()
        : `
      <h1>You and Glint</h1>
      <section class="settings-profile-card" aria-label="Profile status">
        <span class="settings-avatar" aria-hidden="true">
          ${renderSettingsNavIcon('user')}
        </span>
        <div>
          <h2>Signed out</h2>
          <p>You are not signed in to Glint</p>
        </div>
      </section>
    `;

  internalPage.innerHTML = `
    <div class="settings-shell">
      <aside class="settings-sidebar">
        <div class="settings-sidebar-heading">
          <img class="settings-logo" src="/images/logo.png" alt="">
          <span>Settings</span>
        </div>
        <nav class="settings-nav" aria-label="Settings sections">
          ${getSettingsNavigation(url)}
        </nav>
      </aside>
      <div class="settings-main-area">
        <header class="settings-topbar">
          <label class="settings-search">
            ${renderSettingsNavIcon('search')}
            <input type="search" placeholder="Search settings" aria-label="Search settings"
              title="Settings search is not available yet" disabled>
          </label>
        </header>
        <div class="settings-content-scroll" tabindex="0" role="region" aria-label="Settings content">
          <main class="settings-content${isAbout ? ' settings-content-about' : ''}">${content}</main>
        </div>
      </div>
      <div class="settings-right-spacer" aria-hidden="true"></div>
    </div>
  `;

  internalPage.hidden = false;
  internalPage.classList.add('is-visible');
  if (isAbout || isAboutTechnical || isAboutChangelog || isAboutLicenses) {
    fillAboutMetadata(internalPage.querySelector('.settings-content'));
  }
  if (isAboutChangelog) loadAboutChangelog(internalPage);
}

function initializeSettingsPageEvents() {
  const internalPage = document.getElementById('internal-page');
  if (!internalPage || internalPage.dataset.eventsAttached) return;
  internalPage.dataset.eventsAttached = 'true';

  internalPage.addEventListener('change', (event) => {
    const key = event.target.dataset.suggestionPreference;
    if (key) window.glintSuggestions?.setPreference(key, event.target.checked);
  });

  internalPage.addEventListener('click', (event) => {
    const navigationButton = event.target.closest('[data-settings-url]');
    if (navigationButton && !navigationButton.disabled) {
      window.navigateTo(navigationButton.dataset.settingsUrl, window.activeTabId || 'newtab');
      return;
    }

    const updateButton = event.target.closest('[data-check-for-updates]');
    if (updateButton) {
      checkForGlintUpdates(updateButton);
      return;
    }

    const changeButton = event.target.closest('[data-search-engine-change]');
    if (changeButton) {
      const modal = document.getElementById('search-engine-modal');
      if (!modal) return;
      modal.hidden = false;
      modal.querySelector('input[name="default-search-engine"]:checked')?.focus();
      return;
    }

    if (event.target.closest('[data-search-engine-cancel]') ||
        event.target.id === 'search-engine-modal') {
      closeSearchEngineModal();
      return;
    }

    if (event.target.closest('[data-search-engine-apply]')) {
      const modal = document.getElementById('search-engine-modal');
      const selected = modal?.querySelector('input[name="default-search-engine"]:checked');
      if (!selected) return;

      if (!window.glintSearchEngines?.setDefault(selected.value)) {
        const error = modal.querySelector('.search-engine-modal-error');
        if (error) {
          error.textContent = 'Could not save the selected search engine.';
          error.hidden = false;
        }
        return;
      }

      renderSettingsPage('glint://settings/search');
      return;
    }

    const defaultButton = event.target.closest('[data-search-engine-default]');
    if (defaultButton) {
      if (window.glintSearchEngines?.setDefault(defaultButton.dataset.searchEngineDefault)) {
        renderSettingsPage('glint://settings/searchEngines');
      } else {
        showSearchEngineManagementError('Could not save the selected default search engine.');
      }
      return;
    }

    const editButton = event.target.closest('[data-search-engine-edit]');
    if (editButton) {
      beginCustomSearchEngineEdit(editButton.dataset.searchEngineEdit);
      return;
    }

    const deleteButton = event.target.closest('[data-search-engine-delete]');
    if (deleteButton) {
      const engine = window.glintSearchEngines?.get(deleteButton.dataset.searchEngineDelete);
      if (!engine || !window.confirm(`Delete ${engine.name}?`)) return;
      if (window.glintSearchEngines.deleteCustom(engine.id)) {
        renderSettingsPage('glint://settings/searchEngines');
      } else {
        showSearchEngineManagementError('Could not delete this search engine.');
      }
      return;
    }

    if (event.target.closest('[data-cancel-engine-edit]')) {
      resetCustomSearchEngineForm();
    }
  });

  internalPage.addEventListener('change', (event) => {
    if (event.target.matches('input[name="glint-theme"]')) {
      setGlintTheme(event.target.value);
      return;
    }

    if (event.target.matches('input[name="default-search-engine"]')) {
      const modal = document.getElementById('search-engine-modal');
      const applyButton = modal?.querySelector('[data-search-engine-apply]');
      if (applyButton) {
        applyButton.disabled = event.target.value === modal.dataset.defaultEngine;
      }
    }
  });

  internalPage.addEventListener('submit', (event) => {
    if (event.target.id !== 'custom-search-engine-form') return;
    event.preventDefault();

    const form = event.target;
    const formData = new FormData(form);
    const candidate = {
      name: formData.get('name'),
      shortcut: formData.get('shortcut'),
      searchUrl: formData.get('searchUrl')
    };
    const result = window.glintSearchEngines?.saveCustom(
      candidate,
      form.dataset.editId || null
    );
    if (!result || result.error) {
      showCustomSearchEngineError(result?.error || 'Could not save this search engine.');
      return;
    }
    renderSettingsPage('glint://settings/searchEngines');
  });

  internalPage.addEventListener('error', (event) => {
    const image = event.target;
    if (!image.matches?.('img[data-custom-search-engine-icon]')) return;

    const fallback = document.createElement('span');
    fallback.className = 'search-engine-icon search-engine-icon-custom';
    fallback.setAttribute('aria-hidden', 'true');
    fallback.innerHTML = renderSettingsNavIcon('globe');
    image.replaceWith(fallback);
  }, true);

  internalPage.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !document.getElementById('search-engine-modal')?.hidden) {
      closeSearchEngineModal();
    }
  });
}

function closeSearchEngineModal() {
  const modal = document.getElementById('search-engine-modal');
  if (!modal) return;
  modal.hidden = true;
  document.querySelector('[data-search-engine-change]')?.focus();
}

function showCustomSearchEngineError(message) {
  const error = document.getElementById('search-engine-form-error');
  if (!error) return;
  error.textContent = message;
  error.hidden = false;
}

function showSearchEngineManagementError(message) {
  const error = document.getElementById('search-engine-management-error');
  if (!error) return;
  error.textContent = message;
  error.hidden = false;
}

function resetCustomSearchEngineForm() {
  const form = document.getElementById('custom-search-engine-form');
  if (!form) return;
  form.reset();
  delete form.dataset.editId;
  document.getElementById('custom-search-engine-heading').textContent = 'Add a search engine';
  form.querySelector('[type="submit"]').textContent = 'Add';
  form.querySelector('[data-cancel-engine-edit]').hidden = true;
  const error = document.getElementById('search-engine-form-error');
  if (error) {
    error.textContent = '';
    error.hidden = true;
  }
}

function beginCustomSearchEngineEdit(id) {
  const engine = window.glintSearchEngines?.get(id);
  const form = document.getElementById('custom-search-engine-form');
  if (!engine || !id.startsWith('custom-') || !form) return;

  form.dataset.editId = engine.id;
  form.querySelector('[name="name"]').value = engine.name;
  form.querySelector('[name="shortcut"]').value = engine.shortcut;
  form.querySelector('[name="searchUrl"]').value = engine.searchUrl;
  document.getElementById('custom-search-engine-heading').textContent = 'Edit search engine';
  form.querySelector('[type="submit"]').textContent = 'Save';
  form.querySelector('[data-cancel-engine-edit]').hidden = false;
  form.querySelector('[name="name"]').focus();
}

function showInternalPage(tabId) {
  const tabs = window.tabs || {};
  const tabData = tabs[tabId];
  const url = normalizeInternalPageUrl(tabData?.url);
  const internalPage = document.getElementById('internal-page');
  const browserContent = document.querySelector('.browser-content');
  if (!url || !tabData || !internalPage || !browserContent) return false;

  const newTabPage = document.querySelector('.new-tab-page');
  const proxyFramesContainer = document.getElementById('proxy-frames-container');
  if (newTabPage) newTabPage.style.display = 'none';
  document.querySelectorAll('.proxy-frame').forEach((frame) => {
    frame.style.display = 'none';
    frame.classList.remove('visible');
    frame.style.pointerEvents = 'none';
  });

  proxyFramesContainer?.classList.remove('active');
  if (proxyFramesContainer) {
    proxyFramesContainer.style.pointerEvents = 'none';
    proxyFramesContainer.style.zIndex = '1';
  }
  browserContent.classList.remove('frame-active');
  browserContent.classList.add('internal-page-active');

  tabData.url = url;
  tabData.title = url.startsWith('glint://search?q=')
    ? `${new URL(url).searchParams.get('q')} - MiniSearch`
    : INTERNAL_PAGE_TITLES[url];
  tabData.isNewTab = false;
  tabData.isInternalPage = true;
  tabData.favicon = url.startsWith('glint://search')
    ? '/minisearch/favicon.svg' : '/images/logo.png';

  const tabTitle = document.querySelector(`.tab[data-tab-id="${tabId}"] .tab-title`);
  if (tabTitle) tabTitle.textContent = tabData.title;
  window.setTabFavicon?.(tabId, tabData.favicon);

  if (window.activeTabId === tabId) {
    const addressBarInput = document.querySelector('.address-bar-input');
    if (addressBarInput) addressBarInput.value = url;
    document.title = `${tabData.title} - Glint`;
  }

  if (url.startsWith('glint://search')) {
    internalPage.hidden = true;
    internalPage.classList.remove('is-visible');
    window.showMiniSearchPage?.(tabId, url);
  } else {
    window.hideMiniSearchPage?.();
    renderSettingsPage(url);
  }
  updateInternalPageIdentity();
  if (!url.startsWith('glint://search')) initializeSettingsPageEvents();
  window.saveTabsToStorage?.(true);
  window.updateNavigationButtons?.();
  return true;
}

function hideInternalPage() {
  const internalPage = document.getElementById('internal-page');
  const browserContent = document.querySelector('.browser-content');
  if (internalPage) {
    internalPage.hidden = true;
    internalPage.classList.remove('is-visible');
  }
  window.hideMiniSearchPage?.();
  browserContent?.classList.remove('internal-page-active');
  document.title = 'Glint Browser';
  updateInternalPageIdentity();
}

function openInternalPage(value, tabId, isHistoryNavigation = false) {
  const url = normalizeInternalPageUrl(value);
  if (!url) {
    console.error('Unsupported Glint internal URL:', value);
    return false;
  }

  const tabs = window.tabs || (window.tabs = {});
  const targetTabId = tabId || window.activeTabId || 'newtab';
  window.cleanupNavigationMonitor?.(targetTabId);
  window.glintDevtools?.onTabClosed(targetTabId);
  window.closeTabRuntime?.(targetTabId);
  tabs[targetTabId] ||= {
    url: '',
    title: 'New Tab',
    favicon: '',
    isNewTab: true
  };
  tabs[targetTabId].url = url;
  tabs[targetTabId].isHistoryNavigation = isHistoryNavigation;

  if (!isHistoryNavigation) window.addToHistory?.(targetTabId, url);

  const success = showInternalPage(targetTabId);
  if (!success) return false;
  tabs[targetTabId].isHistoryNavigation = false;
  return true;
}

const savedTheme = localStorage.getItem(SETTINGS_THEME_KEY);
applyGlintTheme(savedTheme === 'light' ? 'light' : 'dark');

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeInternalPageIdentity, { once: true });
} else {
  initializeInternalPageIdentity();
}

window.addEventListener('storage', (event) => {
  if (event.key === SETTINGS_THEME_KEY) {
    applyGlintTheme(event.newValue === 'light' ? 'light' : 'dark');
  }
});

window.normalizeInternalPageUrl = normalizeInternalPageUrl;
window.isInternalPageUrl = isInternalPageUrl;
window.updateInternalPageIdentity = updateInternalPageIdentity;
window.applyGlintTheme = applyGlintTheme;
window.setGlintTheme = setGlintTheme;
window.showInternalPage = showInternalPage;
window.hideInternalPage = hideInternalPage;
window.openInternalPage = openInternalPage;
