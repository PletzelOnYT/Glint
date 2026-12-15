import { CredentialStore } from '../src/glint-ai/credentials.js';
import { dataDir } from '../src/glint-ai/credentials.js';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const store = new CredentialStore();
const [command, argument] = process.argv.slice(2);
try {
  if (command === 'generate-key') {
    const { id, raw, limit } = store.generateKey(argument === undefined ? undefined : Number(argument));
    console.log(`Glint AI access key generated\nKey ID: ${id}\nAccess Key: ${raw}\nDaily limit: ${limit}\nCopy this key now. It will not be displayed again.`);
  } else if (command === 'list-keys') {
    const keys = store.listKeys();
    if (!keys.length) console.log('No Glint AI access keys are registered.');
    for (const key of keys) console.log(`${key.id}  ${key.revoked_at ? 'Revoked' : 'Active'}  ${key.used}/${key.daily_limit} used today  ${key.remaining} remaining`);
  } else if (command === 'revoke-key') {
    if (!argument) throw new Error('Provide a key ID.');
    if (!store.revokeKey(argument)) throw new Error('Active key not found.');
    console.log(`Revoked ${argument}. Its sessions are invalid immediately.`);
  } else if (command === 'status') {
    console.log(`Glint AI credential store: ready\nRegistered keys: ${store.listKeys().length}`);
    try {
      const status = JSON.parse(readFileSync(path.join(dataDir, 'status.json'), 'utf8'));
      process.kill(status.pid, 0);
      console.log(`AI service: running (PID ${status.pid})\nModel: ${status.model || status.modelCandidate}\nState: ${status.state}\nCached: ${status.modelCached ? 'yes' : 'no'}\nActive requests: ${status.activeRequests}`);
    } catch { console.log('AI service: not running or status unavailable'); }
  } else throw new Error('Use generate-key, list-keys, revoke-key <key-id>, or status.');
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { store.close(); }
