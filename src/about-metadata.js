import { validateVersion } from '../scripts/version.js';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const commitPattern = /^[a-f\d]{40}(?:[a-f\d]{24})?$/i;

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function readPackageLicense(packageMetadata) {
  if (typeof packageMetadata.license === 'string') return packageMetadata.license;
  if (typeof packageMetadata.license?.type === 'string') return packageMetadata.license.type;
  if (Array.isArray(packageMetadata.licenses)) {
    return packageMetadata.licenses
      .map((license) => license?.type)
      .filter((license) => typeof license === 'string')
      .join(' OR ') || null;
  }
  return null;
}

function getRepositoryUrl(repository) {
  const source = typeof repository === 'string' ? repository : repository?.url;
  if (typeof source !== 'string' || !source.trim()) return null;

  let value = source.trim().replace(/^git\+/, '');
  if (value.startsWith('git://')) value = `https://${value.slice('git://'.length)}`;
  if (value.startsWith('git@github.com:')) value = `https://github.com/${value.slice('git@github.com:'.length)}`;

  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;
    url.pathname = url.pathname.replace(/\.git$/, '').replace(/\/+$/, '');
    url.search = '';
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

function getSpdxUrl(identifier) {
  if (typeof identifier !== 'string' || !/^[A-Za-z\d][A-Za-z\d.+-]*$/.test(identifier)) {
    return null;
  }
  const aliases = {
    'AGPL-3.0': 'AGPL-3.0-only',
    'GPL-3.0': 'GPL-3.0-only',
    'LGPL-3.0': 'LGPL-3.0-only'
  };
  return `https://spdx.org/licenses/${encodeURIComponent(aliases[identifier] || identifier)}.html`;
}

function getPnpmLockVersions(root) {
  const lockPath = path.join(root, 'pnpm-lock.yaml');
  if (!existsSync(lockPath)) return new Map();

  const lines = readFileSync(lockPath, 'utf8').split(/\r?\n/);
  const versions = new Map();
  let inRootImporter = false;
  let inDependencies = false;
  let currentPackage = null;

  for (const line of lines) {
    if (line === '  .:') {
      inRootImporter = true;
      continue;
    }
    if (inRootImporter && /^  [^ ]/.test(line)) break;
    if (!inRootImporter) continue;

    if (/^    dependencies:\s*$/.test(line)) {
      inDependencies = true;
      currentPackage = null;
      continue;
    }
    if (/^    (?:devDependencies|optionalDependencies|peerDependencies):\s*$/.test(line)) {
      inDependencies = false;
      currentPackage = null;
      continue;
    }
    if (!inDependencies) continue;

    const packageEntry = line.match(/^      (?:'([^']+)'|"([^"]+)"|([^:\s]+)):\s*$/);
    if (packageEntry) {
      currentPackage = packageEntry[1] || packageEntry[2] || packageEntry[3];
      continue;
    }

    const versionEntry = line.match(/^        version:\s*([^\s(]+)/);
    if (currentPackage && versionEntry) {
      versions.set(currentPackage, versionEntry[1]);
      currentPackage = null;
    }
  }

  return versions;
}

function readInstalledPackage(root, name, lockVersion) {
  const packageJsonPath = path.join(root, 'node_modules', ...name.split('/'), 'package.json');
  if (!existsSync(packageJsonPath)) {
    throw new Error(
      `Runtime dependency "${name}" is not installed${lockVersion ? ` (lockfile: ${lockVersion})` : ''}.`
    );
  }

  const realPackageJsonPath = realpathSync(packageJsonPath);
  const metadata = readJson(realPackageJsonPath);
  if (metadata.name !== name) {
    throw new Error(`Installed metadata at ${realPackageJsonPath} identifies "${metadata.name}", not "${name}".`);
  }

  return {
    metadata,
    packageRoot: path.dirname(realPackageJsonPath)
  };
}

function readLegalFiles(packageRoot) {
  const files = readdirSync(packageRoot).sort();
  const licenseFiles = files.filter((file) => /^(?:LICENSE|LICENCE|COPYING)(?:[._-].*)?$/i.test(file));
  const noticeFiles = files.filter((file) => /^NOTICE(?:[._-].*)?$/i.test(file));
  const readFiles = (names) => names.map((file) => ({
    file,
    text: readFileSync(path.join(packageRoot, file), 'utf8').trim()
  })).filter((entry) => entry.text);

  return {
    licenseFiles: readFiles(licenseFiles),
    noticeFiles: readFiles(noticeFiles)
  };
}

function readGitCommit(root) {
  const gitEntry = path.join(root, '.git');
  if (!existsSync(gitEntry)) return null;

  let gitDir = gitEntry;
  if (lstatSync(gitEntry).isFile()) {
    const gitDirLine = readFileSync(gitEntry, 'utf8').match(/^gitdir:\s*(.+)\s*$/m);
    if (!gitDirLine) return null;
    gitDir = path.resolve(root, gitDirLine[1]);
  }

  const gitDirs = [gitDir];
  const commonDirFile = path.join(gitDir, 'commondir');
  if (existsSync(commonDirFile)) {
    gitDirs.push(path.resolve(gitDir, readFileSync(commonDirFile, 'utf8').trim()));
  }

  const head = readFileSync(path.join(gitDir, 'HEAD'), 'utf8').trim();
  if (commitPattern.test(head)) return head;

  const reference = head.match(/^ref:\s*(.+)$/)?.[1];
  if (!reference) return null;

  for (const directory of gitDirs) {
    const referencePath = path.join(directory, ...reference.split('/'));
    if (existsSync(referencePath)) {
      const commit = readFileSync(referencePath, 'utf8').trim();
      if (commitPattern.test(commit)) return commit;
    }

    const packedRefsPath = path.join(directory, 'packed-refs');
    if (existsSync(packedRefsPath)) {
      const packedReference = readFileSync(packedRefsPath, 'utf8').split(/\r?\n/)
        .find((line) => line.endsWith(` ${reference}`));
      const commit = packedReference?.split(' ')[0];
      if (commitPattern.test(commit || '')) return commit;
    }
  }

  return null;
}

function getCommitIdentifier(root, env) {
  const supplied = [
    env.GIT_COMMIT,
    env.COMMIT_SHA,
    env.SOURCE_VERSION,
    env.GITHUB_SHA,
    env.VERCEL_GIT_COMMIT_SHA,
    env.CF_PAGES_COMMIT_SHA,
    env.RENDER_GIT_COMMIT
  ].find((value) => typeof value === 'string' && commitPattern.test(value.trim()));

  return supplied?.trim() || readGitCommit(root);
}

function getBuildDate(env, now) {
  if (typeof env.BUILD_DATE === 'string' && !Number.isNaN(Date.parse(env.BUILD_DATE))) {
    return new Date(env.BUILD_DATE).toISOString();
  }
  if (env.SOURCE_DATE_EPOCH && Number.isFinite(Number(env.SOURCE_DATE_EPOCH))) {
    return new Date(Number(env.SOURCE_DATE_EPOCH) * 1000).toISOString();
  }
  return now.toISOString();
}

function getProjectRepository(root, env) {
  if (env.GITHUB_REPOSITORY && /^[\w.-]+\/[\w.-]+$/.test(env.GITHUB_REPOSITORY)) {
    return `https://github.com/${env.GITHUB_REPOSITORY}`;
  }

  for (const directory of [path.join(root, '.git'), path.join(root, '.git', 'config')]) {
    const configPath = directory.endsWith('config') ? directory : path.join(directory, 'config');
    if (!existsSync(configPath)) continue;
    const config = readFileSync(configPath, 'utf8');
    const origin = config.match(/\[remote "origin"\][\s\S]*?^\s*url\s*=\s*(.+)$/m)?.[1]?.trim();
    const repository = getRepositoryUrl(origin);
    if (repository) return repository;
  }

  return null;
}

function licenseFamily(identifier) {
  return typeof identifier === 'string'
    ? identifier.replace(/-(?:only|or-later)$/i, '')
    : null;
}

function getFallbackBuildDate(env, now) {
  try {
    return getBuildDate(env, now);
  } catch (error) {
    throw new Error(`Could not determine the build date: ${error.message}`, { cause: error });
  }
}

export function generateAboutArtifacts({
  root = projectRoot,
  env = process.env,
  now = new Date()
} = {}) {
  validateVersion(root);
  const packageMetadata = readJson(path.join(root, 'package.json'));
  const versionMetadata = readJson(path.join(root, 'public', 'version.json'));
  if (!versionMetadata.version || !versionMetadata.releaseChannel || !versionMetadata.build) {
    throw new Error('public/version.json must include version, releaseChannel, and build.');
  }

  const lockVersions = getPnpmLockVersions(root);
  const projectLicenseTextPath = path.join(root, 'LICENSE');
  const projectLicenseText = existsSync(projectLicenseTextPath)
    ? readFileSync(projectLicenseTextPath, 'utf8').trim()
    : '';
  const dependencies = Object.entries(packageMetadata.dependencies || {})
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name]) => {
      const lockVersion = lockVersions.get(name) || null;
      const { metadata, packageRoot } = readInstalledPackage(root, name, lockVersion);
      const legalFiles = readLegalFiles(packageRoot);
      const license = readPackageLicense(metadata);

      return {
        name,
        version: metadata.version,
        lockfileVersion: lockVersion,
        license,
        licenseUrl: getSpdxUrl(license),
        repository: getRepositoryUrl(metadata.repository),
        licenseFiles: legalFiles.licenseFiles,
        licenseText: legalFiles.licenseFiles.map(({ text }) => text).join('\n\n'),
        licenseTextSource: legalFiles.licenseFiles.map(({ file }) => file).join(', ') || null,
        notices: legalFiles.noticeFiles
      };
    });

  const miniSearchRoot = path.join(root, 'vendor', 'MiniSearch');
  const miniSearchPackage = path.join(miniSearchRoot, 'package.json');
  const miniSearchLicense = path.join(miniSearchRoot, 'license.txt');
  if (existsSync(miniSearchPackage) && existsSync(miniSearchLicense)) {
    const upstream = readJson(miniSearchPackage);
    const licenseText = readFileSync(miniSearchLicense, 'utf8').trim();
    dependencies.push({
      name: 'MiniSearch',
      version: upstream.version,
      lockfileVersion: null,
      license: 'Apache-2.0',
      licenseUrl: getSpdxUrl('Apache-2.0'),
      repository: 'https://github.com/felladrin/MiniSearch',
      licenseFiles: [{ file: 'vendor/MiniSearch/license.txt', text: licenseText }],
      licenseText,
      licenseTextSource: 'vendor/MiniSearch/license.txt',
      notices: []
    });
  }

  const licenseTextsByFamily = new Map();
  for (const dependency of dependencies) {
    const family = licenseFamily(dependency.license);
    if (family && dependency.licenseText && !licenseTextsByFamily.has(family)) {
      licenseTextsByFamily.set(family, {
        text: dependency.licenseText,
        source: `${dependency.name}: ${dependency.licenseTextSource}`
      });
    }
  }
  const projectLicense = packageMetadata.license || null;
  const projectLicenseFamily = licenseFamily(projectLicense);
  if (projectLicenseFamily && projectLicenseText) {
    licenseTextsByFamily.set(projectLicenseFamily, {
      text: projectLicenseText,
      source: 'LICENSE'
    });
  }

  for (const dependency of dependencies) {
    if (dependency.licenseText || !dependency.license) continue;
    const fallback = licenseTextsByFamily.get(licenseFamily(dependency.license));
    if (fallback) {
      dependency.licenseText = fallback.text;
      dependency.licenseTextSource = fallback.source;
    }
  }

  const projectRepository = getProjectRepository(root, env);
  const licensesManifest = {
    schemaVersion: 1,
    generatedAt: now.toISOString(),
    project: {
      name: versionMetadata.name || 'Glint',
      version: versionMetadata.version,
      packageLicense: projectLicense,
      versionMetadataLicense: versionMetadata.declaredProjectLicense || null,
      repository: projectRepository,
      licenseUrl: getSpdxUrl(projectLicense),
      licenseText: projectLicenseText,
      licenseTextSource: projectLicenseText ? 'LICENSE' : null,
      licenseMismatch: Boolean(
        projectLicense && versionMetadata.declaredProjectLicense &&
        projectLicense !== versionMetadata.declaredProjectLicense
      )
    },
    dependencies
  };

  const commitId = getCommitIdentifier(root, env);
  const byName = new Map(dependencies.map((dependency) => [dependency.name, dependency]));
  const fastify = byName.get('fastify');
  const scramjet = byName.get('@mercuryworkshop/scramjet');
  const epoxy = byName.get('@mercuryworkshop/epoxy-transport');
  const wisp = byName.get('@mercuryworkshop/wisp-js');
  const runtimeMetadata = {
    schemaVersion: 1,
    generatedAt: now.toISOString(),
    version: versionMetadata.version,
    releaseChannel: versionMetadata.releaseChannel,
    buildIdentifier: versionMetadata.build,
    buildDate: getFallbackBuildDate(env, now),
    commitId,
    commitStatus: commitId ? null : 'This deployment did not include Git commit metadata.',
    serverRuntime: `Node.js ${process.version}`,
    serverRuntimeVersion: process.version,
    serverFramework: fastify ? `Fastify ${fastify.version}` : 'Fastify version is not in the installed dependency metadata.',
    serverFrameworkVersion: fastify?.version || null,
    serverArchitecture: process.arch,
    serverPlatform: process.platform,
    proxyEngine: {
      name: versionMetadata.proxyEngine || 'Scramjet',
      packageName: '@mercuryworkshop/scramjet',
      version: scramjet?.version || null
    },
    transportEngine: {
      name: versionMetadata.transportEngine || 'Epoxy / Wisp',
      components: [
        { name: 'Epoxy Transport', packageName: '@mercuryworkshop/epoxy-transport', version: epoxy?.version || null },
        { name: 'Wisp', packageName: '@mercuryworkshop/wisp-js', version: wisp?.version || null }
      ]
    }
  };

  const publicDir = path.join(root, 'public');
  mkdirSync(publicDir, { recursive: true });
  writeFileSync(path.join(publicDir, 'licenses.json'), `${JSON.stringify(licensesManifest, null, 2)}\n`);
  writeFileSync(path.join(publicDir, 'runtime-metadata.json'), `${JSON.stringify(runtimeMetadata, null, 2)}\n`);

  return { runtimeMetadata, licensesManifest };
}
