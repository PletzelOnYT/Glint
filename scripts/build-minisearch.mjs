import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const upstream = path.join(root, 'vendor', 'MiniSearch');
const output = path.join(root, 'public', 'minisearch');
const built = path.join(upstream, 'client', 'dist');

function run(args) {
  const result = spawnSync('npm', args, { cwd: upstream, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status || 1);
}

if (!existsSync(path.join(upstream, 'node_modules'))) {
  run(['ci', '--ignore-scripts', '--no-audit', '--no-fund']);
}
run(['run', 'build']);
if (!existsSync(path.join(built, 'index.html'))) {
  throw new Error('MiniSearch did not produce client/dist/index.html.');
}
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
for (const name of readdirSync(built)) {
  cpSync(path.join(built, name), path.join(output, name), { recursive: true });
}
console.log('Built MiniSearch into public/minisearch.');
