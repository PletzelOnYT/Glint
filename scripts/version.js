import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, data) => writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
const pattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function nextVersion(version, type, approved = false) {
  if (!pattern.test(version)) throw new Error('Expected an integer MAJOR.MINOR.PATCH version.');
  const parts = version.split('.').map(BigInt);
  if (type === 'patch') parts[2] += 1n;
  else if (type === 'minor') { parts[1] += 1n; parts[2] = 0n; }
  else if (type === 'major' && approved) { parts[0] += 1n; parts[1] = parts[2] = 0n; }
  else throw new Error('Use patch or minor; major requires explicit user approval and --approve-major.');
  return parts.join('.');
}

export function validateVersion(projectRoot = root) {
  const version = read(path.join(projectRoot, 'public/version.json'));
  const pkg = read(path.join(projectRoot, 'package.json'));
  const changelog = read(path.join(projectRoot, 'public/changelog.json'));
  if (version.name !== 'Glint' || !pattern.test(version.version) || pkg.version !== version.version) {
    throw new Error('Glint package.json and version.json versions must match.');
  }
  const suffix = { Development: 'dev', Beta: 'beta', Stable: null }[version.releaseChannel];
  if (suffix === undefined || (suffix
    ? !new RegExp(`^${version.version.replaceAll('.', '\\.')}-${suffix}\\.[1-9]\\d*$`).test(version.build)
    : version.build !== version.version)) throw new Error('Invalid channel or build identifier.');
  if (changelog.schemaVersion !== 1 || !Array.isArray(changelog.entries) || !changelog.entries.length) {
    throw new Error('A structured changelog is required.');
  }
  let previous;
  for (const entry of changelog.entries) {
    if (!pattern.test(entry.version) || !['major', 'minor', 'patch'].includes(entry.updateType) ||
        !['Development', 'Beta', 'Stable'].includes(entry.releaseChannel) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(entry.releaseDate) ||
        Number.isNaN(Date.parse(entry.releaseDate)) ||
        new Date(entry.releaseDate).toISOString().slice(0, 10) !== entry.releaseDate ||
        !['added', 'improvements', 'bugFixes'].every(key => Array.isArray(entry[key]) &&
          entry[key].every(text => typeof text === 'string' && text.trim())) ||
        ![...entry.added, ...entry.improvements, ...entry.bugFixes].length) {
      throw new Error('Each changelog entry needs a valid version, date, channel, type and meaningful notes.');
    }
    const current = entry.version.split('.').map(BigInt);
    if (previous) {
      const index = previous.findIndex((part, i) => part !== current[i]);
      if (index < 0 || previous[index] < current[index]) throw new Error('Changelog versions must be unique, newest first.');
    }
    previous = current;
  }
  if (changelog.entries[0].version !== version.version || changelog.entries[0].releaseChannel !== version.releaseChannel) {
    throw new Error('Newest changelog entry must match the installed version and channel.');
  }
  for (const name of ['package-lock.json', 'npm-shrinkwrap.json']) {
    const file = path.join(projectRoot, name);
    if (!existsSync(file)) continue;
    const lock = read(file);
    if (lock.version !== pkg.version || (lock.packages?.[''] && lock.packages[''].version !== pkg.version)) {
      throw new Error(`${name} root version must match package.json.`);
    }
  }
  // pnpm-lock.yaml and bun.lock do not store a root application version.
  return { version, pkg, changelog };
}

export function bumpVersion(projectRoot, type, notes, approved = false) {
  const { version, pkg, changelog } = validateVersion(projectRoot);
  const previousVersion = { ...version };
  version.version = nextVersion(version.version, type, approved);
  const suffix = { Development: 'dev', Beta: 'beta', Stable: null }[version.releaseChannel];
  version.build = suffix ? `${version.version}-${suffix}.1` : version.version;
  pkg.version = version.version;
  const entry = { ...notes, version: version.version, releaseChannel: version.releaseChannel, updateType: type };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.releaseDate || '') || Number.isNaN(Date.parse(entry.releaseDate)) ||
      new Date(entry.releaseDate).toISOString().slice(0, 10) !== entry.releaseDate ||
      !['added', 'improvements', 'bugFixes'].every(key => Array.isArray(entry[key]) && entry[key].every(text => typeof text === 'string' && text.trim())) ||
      ![...entry.added, ...entry.improvements, ...entry.bugFixes].length) {
    throw new Error('Notes JSON needs releaseDate (YYYY-MM-DD), added, improvements and bugFixes arrays with meaningful notes.');
  }
  const writes = [
    ['public/version.json', version], ['package.json', pkg],
    ['public/changelog.json', { ...changelog, entries: [entry, ...changelog.entries] }]
  ];
  for (const name of ['package-lock.json', 'npm-shrinkwrap.json']) {
    const file = path.join(projectRoot, name);
    if (!existsSync(file)) continue;
    const lock = read(file);
    lock.version = version.version;
    if (lock.packages?.['']) lock.packages[''].version = version.version;
    writes.push([name, lock]);
  }
  const readmePath = path.join(projectRoot, 'README.md');
  const readme = existsSync(readmePath) ? readFileSync(readmePath, 'utf8') : null;
  const versionToken = new RegExp(`(?<![0-9.])${previousVersion.version.replaceAll('.', '\\.')}(?![0-9.])`, 'g');
  const updatedReadme = readme?.replace(
    /(<!-- glint-release:start -->)[\s\S]*?(<!-- glint-release:end -->)/,
    block => block.replaceAll(previousVersion.build, version.build)
      .replace(versionToken, version.version)
      .replaceAll(previousVersion.releaseChannel, version.releaseChannel)
  );
  for (const [name, data] of writes) write(path.join(projectRoot, name), data);
  if (updatedReadme !== null && updatedReadme !== undefined && updatedReadme !== readme) {
    writeFileSync(readmePath, updatedReadme);
  }
  return version;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [command, type, notesFile, flag] = process.argv.slice(2);
    if (command === 'check') validateVersion();
    else if (command === 'bump' && notesFile) bumpVersion(root, type, read(notesFile), flag === '--approve-major');
    else throw new Error('Usage: node scripts/version.js check | bump patch|minor|major notes.json [--approve-major]');
    console.log('Glint version metadata is consistent.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
