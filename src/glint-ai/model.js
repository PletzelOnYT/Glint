import { createWriteStream, createReadStream, existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { cpus, freemem, totalmem } from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { dataDir } from './credentials.js';

const revision = '9217f5db79a29953eb74d5343926648285ec7e67';
const modelName = 'Qwen2.5-0.5B-Instruct Q4_K_M';
const modelUrl = `https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/${revision}/qwen2.5-0.5b-instruct-q4_k_m.gguf`;
const modelSha256 = '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db';
const modelPath = process.env.GLINT_AI_MODEL_PATH || path.join(dataDir, 'models', 'qwen2.5-0.5b-instruct-q4_k_m.gguf');
const maxModelBytes = 1024 * 1024 * 1024;

function availableMemory() {
  let free = freemem();
  try {
    const max = Number(readFileSync('/sys/fs/cgroup/memory.max', 'utf8').trim());
    const used = Number(readFileSync('/sys/fs/cgroup/memory.current', 'utf8').trim());
    if (Number.isFinite(max) && max > 0 && Number.isFinite(used)) free = Math.min(free, Math.max(0, max - used));
  } catch { /* Not running under a cgroup v2 memory limit. */ }
  return free;
}

async function sha256File(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

export class ModelManager {
  constructor() {
    this.state = 'not-loaded';
    this.progress = 0;
    this.error = null;
    this.loading = null;
    this.model = null;
    this.llama = null;
    this.active = 0;
    this.queueTail = Promise.resolve();
    this.lastHealthCheckAt = null;
    this.writeStatus();
  }

  status() {
    return { state: this.state, model: this.model ? modelName : null,
      modelCandidate: modelName, progress: this.progress, error: this.error,
      cpu: { logicalCores: cpus().length }, gpu: this.llama?.gpu || 'Not detected',
      memory: { totalBytes: totalmem(), freeBytes: availableMemory() },
      activeRequests: this.active, modelCached: existsSync(modelPath),
      lastHealthCheckAt: this.lastHealthCheckAt };
  }

  writeStatus() {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    const statusPath = path.join(dataDir, 'status.json');
    const partial = `${statusPath}.${process.pid}.tmp`;
    writeFileSync(partial, JSON.stringify({ pid: process.pid, at: Date.now(), ...this.status() }), { mode: 0o600 });
    renameSync(partial, statusPath);
  }

  async ensureModel() {
    if (this.model) return this.model;
    if (this.loading) return this.loading;
    this.loading = this.load();
    try { return await this.loading; }
    finally { this.loading = null; }
  }

  async load() {
    this.error = null;
    this.writeStatus();
    try {
      if (availableMemory() < 1073741824) throw new Error('At least 1 GiB of free memory is required to load the default model.');
      if (!existsSync(modelPath)) await this.download();
      if (statSync(modelPath).size < 1024 * 1024) throw new Error('Model file is incomplete.');
      if (!process.env.GLINT_AI_MODEL_PATH && await sha256File(modelPath) !== modelSha256) {
        rmSync(modelPath, { force: true });
        await this.download();
      }
      this.state = 'loading';
      this.writeStatus();
      const { getLlama } = await import('node-llama-cpp');
      this.llama = await getLlama();
      const loaded = await this.llama.loadModel({ modelPath });
      try {
        const context = await loaded.createContext({ contextSize: 512 });
        try {
          const { LlamaChatSession } = await import('node-llama-cpp');
          const session = new LlamaChatSession({ contextSequence: context.getSequence() });
          const answer = await session.prompt('Reply with the single word OK.', { maxTokens: 16, temperature: 0 });
          if (!answer?.trim()) throw new Error('Model health check returned no text.');
        } finally { await context.dispose(); }
        this.model = loaded;
      } catch (error) {
        await loaded.dispose();
        throw error;
      }
      this.lastHealthCheckAt = new Date().toISOString();
      this.state = 'ready';
      this.progress = 100;
      this.writeStatus();
      return this.model;
    } catch (error) {
      this.state = 'error';
      this.error = error?.message || 'Unable to load the model.';
      this.writeStatus();
      throw error;
    }
  }

  async download() {
    if (process.env.GLINT_AI_MODEL_PATH) throw new Error('Configured GLINT_AI_MODEL_PATH does not exist.');
    this.state = 'downloading';
    this.progress = 0;
    this.writeStatus();
    mkdirSync(path.dirname(modelPath), { recursive: true, mode: 0o700 });
    const response = await fetch(modelUrl, { signal: AbortSignal.timeout(180000) });
    if (!response.ok || !response.body) throw new Error(`Model download failed (HTTP ${response.status}).`);
    const length = Number(response.headers.get('content-length'));
    if (Number.isFinite(length) && length > maxModelBytes) throw new Error('Model exceeds configured size limit.');
    const partial = `${modelPath}.${process.pid}.part`;
    let received = 0;
    const limited = Readable.fromWeb(response.body).map(chunk => {
      received += chunk.length;
      if (received > maxModelBytes) throw new Error('Model exceeds configured size limit.');
      if (length > 0) this.progress = Math.min(99, Math.floor(received / length * 100));
      return chunk;
    });
    try {
      await pipeline(limited, createWriteStream(partial, { mode: 0o600 }));
      if (await sha256File(partial) !== modelSha256) throw new Error('Downloaded model checksum does not match the pinned source.');
      renameSync(partial, modelPath);
    }
    catch (error) { rmSync(partial, { force: true }); throw error; }
  }

  async generate(messages, { maxTokens = 512, temperature = 0.35, onTextChunk, onStart, signal } = {}) {
    const model = await this.ensureModel();
    const previous = this.queueTail;
    let release;
    this.queueTail = new Promise(resolve => { release = resolve; });
    await previous;
    if (signal?.aborted) { release(); throw new Error('Inference cancelled.'); }
    this.active++;
    this.writeStatus();
    let context;
    try {
      context = await model.createContext({ contextSize: 4096 });
      const { LlamaChatSession } = await import('node-llama-cpp');
      const session = new LlamaChatSession({ contextSequence: context.getSequence() });
      const prompt = messages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join('\n\n') + '\n\nASSISTANT:';
      onStart?.();
      return await session.prompt(prompt, { maxTokens: Math.min(1024, Math.max(1, maxTokens)),
        temperature, onTextChunk, signal });
    } finally {
      try { await context?.dispose(); }
      finally { this.active--; this.writeStatus(); release(); }
    }
  }
}
