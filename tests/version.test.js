import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { nextVersion, validateVersion, bumpVersion } from '../scripts/version.js';
import { generateAboutArtifacts } from '../src/about-metadata.js';

const json = file => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, value) => writeFileSync(file, JSON.stringify(value));

test('integer SemVer transitions and major approval', () => {
  assert.equal(nextVersion('2.0.9', 'patch'), '2.0.10');
  assert.equal(nextVersion('2.0.10', 'minor'), '2.1.0');
  assert.throws(() => nextVersion('2.1.0', 'major'), /approval/);
  assert.equal(nextVersion('2.1.9', 'major', true), '3.0.0');
  assert.throws(() => nextVersion('2.01.0', 'patch'));
});

test('release update preserves history and dependency versions; invalid notes do not mutate', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'glint-version-'));
  try {
    mkdirSync(path.join(root, 'public'));
    for (const name of ['package.json', 'public/version.json', 'public/changelog.json']) {
      write(path.join(root, name), json(new URL(`../${name}`, import.meta.url)));
    }
    const before = validateVersion(root);
    writeFileSync(path.join(root, 'README.md'), `<!-- glint-release:start -->Version ${before.version.version}; build ${before.version.build}; ${before.version.releaseChannel}; Node.js 22.12.0<!-- glint-release:end -->\nScreenshot captured in ${before.version.version}`);
    write(path.join(root, 'package-lock.json'), { version: before.version.version, packages: { '': {version:before.version.version}, 'node_modules/example': {version:'1.7.2'} } });
    assert.throws(() => bumpVersion(root, 'patch', {}));
    assert.equal(validateVersion(root).version.version, before.version.version);
    bumpVersion(root, 'patch', { releaseDate: '2026-12-12', added: [], improvements: ['Improved release validation.'], bugFixes: [] });
    const after = validateVersion(root);
    assert.equal(after.version.version, nextVersion(before.version.version, 'patch'));
    assert.equal(after.version.build, `${after.version.version}-dev.1`);
    assert.deepEqual(after.changelog.entries.slice(1), before.changelog.entries);
    assert.deepEqual(after.pkg.dependencies, before.pkg.dependencies);
    const readme = readFileSync(path.join(root, 'README.md'), 'utf8');
    assert.ok(readme.includes(`Version ${after.version.version}; build ${after.version.build}`));
    assert.ok(readme.includes('Node.js 22.12.0'));
    assert.ok(readme.includes(`Screenshot captured in ${before.version.version}`));
    assert.equal(json(path.join(root, 'package-lock.json')).packages['node_modules/example'].version, '1.7.2');
    write(path.join(root, 'package.json'), { ...after.pkg, version: '9.0.0' });
    assert.throws(() => validateVersion(root), /must match/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('generated build, runtime and license metadata share the installed version', () => {
  const expected = validateVersion();
  const now = new Date('2026-12-12T12:34:56Z');
  const { runtimeMetadata, licensesManifest } = generateAboutArtifacts({ now, env: {} });
  assert.equal(runtimeMetadata.version, expected.version.version);
  assert.equal(runtimeMetadata.buildIdentifier, expected.version.build);
  assert.equal(runtimeMetadata.buildDate, now.toISOString());
  assert.equal(licensesManifest.project.version, expected.version.version);
});

// Exercise the browser functions without starting unrelated browser/proxy code.
const source = readFileSync(new URL('../public/js/settings/settings.js', import.meta.url), 'utf8');
function browserContext(extra = {}) {
  const context = vm.createContext({ URL, console, ...extra });
  vm.runInContext(source.slice(source.indexOf('function parseSemanticVersion('), source.indexOf('function renderSettingsNavIcon(')), context);
  return context;
}
test('update checker compares integer versions and distinguishes development builds', () => {
  const context = browserContext();
  const compare = (a, b) => context.compareSemanticVersions(context.parseSemanticVersion(a), context.parseSemanticVersion(b));
  assert.equal(compare('2.0.10', '2.0.9'), 1);
  assert.equal(compare('2.0.0', '2.0.0-dev.1'), 1);
  assert.equal(compare('2.0.0-dev.1', '1.9.9'), 1);
});
test('update checker selects highest published version and labels installed version', async () => {
  const status = { textContent: '', replaceChildren(node) { this.textContent = node.textContent; }, append() {} };
  const context = browserContext({
    document: { querySelector: () => status, createTextNode: textContent => ({textContent}), createElement: () => ({}) },
    getAboutMetadata: async () => ({version:'2.0.0', channel:'Development', buildId:'2.0.0-dev.1'}),
    fetch: async () => ({ok:true, json: async () => ['v1.0.0', 'v2.0.10', 'v2.0.9'].map(tag_name => ({tag_name,html_url:`https://github.com/PletzelOnYT/PletzelGo/releases/tag/${tag_name}`}))}),
    localStorage: {setItem() {}}, ABOUT_RELEASE_CACHE_KEY: 'test'
  });
  const button = {disabled:false, setAttribute() {}, removeAttribute() {}};
  await context.checkForGlintUpdates(button);
  assert.match(status.textContent, /Installed: 2.0.0-dev.1/);
  assert.match(status.textContent, /Latest published: v2.0.10/);
  assert.equal(button.disabled, false);
});
test('What’s new loads the local structured changelog and renders text safely', async () => {
  const node = () => ({ children: [], append(...children) {this.children.push(...children);}, replaceChildren(...children) {this.children = children;} });
  const list = node(), status = node();
  const context = browserContext({ document: {createElement:node}, fetchAboutJson: async url => {
    assert.equal(url, '/changelog.json');
    return json(new URL('../public/changelog.json', import.meta.url));
  }});
  await context.loadAboutChangelog({isConnected:true, querySelector: selector => selector === '[data-about-changelog]' ? list : status});
  assert.ok(list.children[0].children[0].textContent.includes(`Glint ${validateVersion().version.version}`));
  assert.match(status.textContent, /newest first/);
});

function metadataContext(fetch) {
  const context = vm.createContext({ fetch, console: { warn() {} } });
  vm.runInContext(source.slice(source.indexOf('async function fetchAboutJson('), source.indexOf('function getAboutMetadata(')), context);
  return context;
}
test('technical information falls back to generated metadata when the API returns 404', async () => {
  const calls = [];
  const data = {version:'2.0.0', buildIdentifier:'2.0.0-dev.1', buildDate:'2026-12-12T00:00:00Z', transportEngine:{components:[{name:'Epoxy',version:'3.0.2'}]}};
  const context = metadataContext(async url => {
    calls.push(url);
    return url.startsWith('/api/') ? {ok:false,status:404} : {ok:true,json:async()=>data};
  });
  const result = await context.fetchRuntimeMetadata();
  assert.equal(result.metadataSource, 'build');
  assert.equal(result.transportEngine.components[0].version, '3.0.2');
  assert.deepEqual(calls, ['/api/about/metadata', '/runtime-metadata.json']);
});
test('technical information prefers live metadata and reports unavailable data honestly', async () => {
  const context = metadataContext(async url => {
    assert.equal(url, '/api/about/metadata');
    return {ok:true,json:async()=>({version:'2.0.0',buildIdentifier:'2.0.0-dev.1',buildDate:'2026-12-12'})};
  });
  assert.equal((await context.fetchRuntimeMetadata()).metadataSource, 'runtime');
  const missing = metadataContext(async()=>({ok:false,status:404}));
  await assert.rejects(missing.fetchRuntimeMetadata(), /Rebuild Glint and restart/);
});
