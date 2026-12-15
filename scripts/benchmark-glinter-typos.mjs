// Deterministic typo benchmark using held-out queries excluded from word training.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root));
const parse = path => JSON.parse(read(path));
const sources = ['queries', 'topics', 'simulated', 'simple-topics', 'squad-queries'];
const corpus = new Map(sources.map(name => [name, parse(`public/models/${name}.json`)]));
corpus.set('glinter-model', parse('public/models/glinter-model.json'));
corpus.set('topic-popularity', parse('public/models/topic-popularity.json'));
const wordsCompressed = read('public/models/glinter-words.json.gz');
const words = JSON.parse(gunzipSync(wordsCompressed));
const modelCompressed = read('public/models/glinter-ngrams.bin.gz');
const neuralCompressed = process.env.GLINTER_NEURAL_WORDS ? readFileSync(process.env.GLINTER_NEURAL_WORDS) : read('public/models/glinter-neural-words.bin.gz');
const bridgeCompressed = process.env.GLINTER_BRIDGE ? readFileSync(process.env.GLINTER_BRIDGE) : read('public/models/glinter-bridge.json.gz');
const largeIndex = parse('public/models/glinter-large-index.json');
const humanIndex = parse('public/models/glinter-human-index.json');
const largeBinary = read('public/models/glinter-large.bin');
const humanBinary = read('public/models/glinter-human.bin');
const extraIndex = parse('public/models/glinter-human-extra-index.json');
const extraBinary = read('public/models/glinter-human-extra.bin');
const paqIndex = parse('public/models/glinter-paq-index.json');
const prefixHeads = parse('public/models/glinter-prefix-heads.json');
const prefixCore = parse('public/models/glinter-prefix-heads-core.json');
const paqBinary = read('public/models/glinter-paq.bin');
const excluded = new Set(parse('tests/fixtures/glinter-exclusions.json').queryHashes);
const heldOut = [...new Set(['queries', 'topics', 'simulated'].flatMap(name => corpus.get(name)))]
  .filter(query => excluded.has(createHash('sha256').update(query).digest('hex')));
let seed = 2304;
const random = max => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % max; };
const alphabet = 'abcdefghijklmnopqrstuvwxyz';
function mutate(word, kind) {
  const i = 1 + random(word.length - 2);
  if (kind === 'deletion') return word.slice(0, i) + word.slice(i + 1);
  if (kind === 'repetition') return word.slice(0, i) + word[i] + word.slice(i);
  if (kind === 'transposition') return word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2);
  if (kind === 'substitution') return word.slice(0, i) + alphabet[(alphabet.indexOf(word[i]) + 7) % 26] + word.slice(i + 1);
  return word.slice(0, i) + alphabet[random(26)] + word.slice(i);
}
const kinds = ['deletion', 'repetition', 'transposition', 'substitution', 'insertion'];
const cases = [], seen = new Set();
for (const query of heldOut) {
  const tokens = query.match(/\b[a-z]{5,13}\b/g) || [];
  if (!tokens.length) continue;
  const target = tokens[random(tokens.length)];
  if ((words.vocabulary[target] || 0) < 8) continue;
  const kind = kinds[random(kinds.length)], typo = mutate(target, kind);
  if (words.vocabulary[typo] || typo === target || seen.has(typo)) continue;
  seen.add(typo);
  cases.push({ input:typo, target, kind });
  if (cases.length >= 2500) break;
}
const contextCases = [];
for (const query of heldOut) {
  const tokens = query.match(/\b[a-z]+\b/g) || [];
  if (tokens.length < 4 || tokens.length > 12) continue;
  const eligible = tokens.map((word, index) => ({ word, index }))
    .filter(({ word }) => word.length >= 5 && word.length <= 13 && (words.vocabulary[word] || 0) >= 8);
  if (eligible.length < 2) continue;
  const picked = [eligible[0], eligible.at(-1)];
  if (picked[0].index === picked[1].index) continue;
  const mutated = [...tokens];
  for (const { word, index } of picked) mutated[index] = mutate(word, kinds[random(kinds.length)]);
  const input = mutated.join(' ');
  if (seen.has(input)) continue;
  seen.add(input);
  contextCases.push({ input, target:tokens.join(' '), kind:'two errors' });
  if (contextCases.length >= 600) break;
}
const cleanCases = [...new Set(heldOut.flatMap(query => query.match(/\b[a-z]{5,13}\b/g) || []))]
  .filter(word => (words.vocabulary[word] || 0) >= 2).slice(0, 500);

const messages = [];
const sandbox = vm.createContext({
  importScripts: () => vm.runInContext(read('public/js/suggestion-guardrails.js').toString(), sandbox),
  self:{postMessage:message => messages.push(message)},
  fetch:async (url,options={}) => {
    if (url.endsWith('glinter-ngrams.bin.gz')) return new Response(modelCompressed);
    if (url.endsWith('glinter-neural-words.bin.gz')) return new Response(neuralCompressed);
    if (url.endsWith('glinter-bridge.json.gz')) return new Response(bridgeCompressed);
    if (url.endsWith('glinter-words.json.gz')) return new Response(wordsCompressed);
    if (url.endsWith('glinter-large-index.json')) return {ok:true,json:async()=>largeIndex};
    if (url.endsWith('glinter-human-index.json')) return {ok:true,json:async()=>humanIndex};
    if (url.endsWith('glinter-human-extra-index.json')) return {ok:true,json:async()=>extraIndex};
    if (url.endsWith('glinter-paq-index.json')) return {ok:true,json:async()=>paqIndex};
    if (url.endsWith('glinter-prefix-heads.json')) return {ok:true,json:async()=>prefixHeads};
    if (url.endsWith('glinter-prefix-heads-core.json')) return {ok:true,json:async()=>prefixCore};
    if (url.endsWith('glinter-large.bin') || url.endsWith('glinter-human.bin') ||
        url.endsWith('glinter-human-extra.bin') || url.endsWith('glinter-paq.bin')) {
      const [,a,b]=options.headers.Range.match(/bytes=(\d+)-(\d+)/);
      const file=url.endsWith('glinter-paq.bin')?paqBinary:
        url.endsWith('glinter-human-extra.bin')?extraBinary:
        url.endsWith('glinter-human.bin')?humanBinary:largeBinary;
      return new Response(file.subarray(Number(a),Number(b)+1),{status:206});
    }
    return {ok:true,json:async()=>corpus.get(url.split('/').pop().replace('.json',''))};
  },
  atob,Float32Array,Float64Array,Uint32Array,Uint8Array,Int8Array,DataView,TextDecoder,Response,DecompressionStream,
  Math,performance,Promise,Error
});
vm.runInContext((process.env.GLINTER_WORKER ? readFileSync(process.env.GLINTER_WORKER) :
  read('public/js/search-suggestions-worker.js')).toString(),sandbox);
const split = process.argv.includes('--test') ? 'test' : 'validation';
const chosen = (array, count) => split === 'test' ? array.slice(-count) : array.slice(0, -count);
const wordCases = chosen(cases, 500), phraseCases = chosen(contextCases, 120);
let id = 0;
async function runCase(item) {
  await sandbox.self.onmessage({data:{id:++id,input:item.input}});
  const response = messages.at(-1);
  if (response.error) throw Error(response.error);
  const normalize = text => (text.toLowerCase().match(/[a-z]+/g) || []).join(' ');
  const target = normalize(item.target);
  const rank = response.suggestions.findIndex(text => {
    const candidate = normalize(text);
    return candidate === target || candidate.startsWith(target + ' ');
  }) + 1;
  return { ...item, rank, elapsed:response.elapsed };
}
const results = [];
for (const item of wordCases) results.push(await runCase(item));
const contextResults = [];
for (const item of phraseCases) contextResults.push(await runCase(item));
const cleanResults = [];
for (const word of chosen(cleanCases, 100)) {
  // A nonempty correction list for an already valid word is a false correction.
  cleanResults.push(vm.runInContext(`correctedQueries(${JSON.stringify(word)})`,sandbox).length > 0);
}
const times = results.map(item => item.elapsed).sort((a,b)=>a-b);
const rates = array => ({top1:array.filter(item=>item.rank===1).length/array.length,
  top3:array.filter(item=>item.rank>0&&item.rank<=3).length/array.length,
  top5:array.filter(item=>item.rank>0&&item.rank<=5).length/array.length});
const report = {split,wordCases:results.length,contextCases:contextResults.length,
  singleLetter:rates(results),contextual:rates(contextResults),
  falseCorrectionRate:cleanResults.filter(Boolean).length/cleanResults.length,
  averageMs:times.reduce((sum,value)=>sum+value,0)/times.length,p95Ms:times[Math.floor(times.length*.95)]};
if (process.argv.includes('--details')) {
  report.contextualFailures=contextResults.filter(item=>!item.rank).slice(0,20).map(({input,target})=>({input,target}));
  report.failures=results.filter(item=>!item.rank).slice(0,20).map(({input,target,kind})=>({input,target,kind}));
}
console.log(JSON.stringify(report,null,2));
