// Independent, unseen-query coverage benchmark. Exact-query and next-word
// recovery are deliberately separate; nonempty alone does not mean relevant.
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = name => readFileSync(new URL(name, root));
const source = (process.env.GLINTER_WORKER ? readFileSync(process.env.GLINTER_WORKER) :
  read('public/js/search-suggestions-worker.js')).toString();
const split = process.argv.includes('--test') ? 'test' : 'validation';
const fixture = JSON.parse(read(`tests/fixtures/glinter-large-${split}.json`));
const corpus = Object.fromEntries(['glinter-model', 'queries', 'topics', 'simple-topics', 'topic-popularity']
  .map(name => [name, JSON.parse(read(`public/models/${name}.json`))]));
const ngrams = read('public/models/glinter-ngrams.bin.gz');
const words = read('public/models/glinter-words.json.gz');
const bridge = read('public/models/glinter-bridge.json.gz');
const neuralWords = read('public/models/glinter-neural-words.bin.gz');
const index = JSON.parse(read('public/models/glinter-large-index.json'));
const large = read('public/models/glinter-large.bin');
const messages = [];
const sandbox = vm.createContext({
  self:{postMessage:message=>messages.push(message)},
  fetch:async (url, options={}) => {
    if (url.endsWith('glinter-ngrams.bin.gz')) return new Response(ngrams);
    if (url.endsWith('glinter-neural-words.bin.gz')) return new Response(neuralWords);
    if (url.endsWith('glinter-words.json.gz')) return new Response(words);
    if (url.endsWith('glinter-bridge.json.gz')) return new Response(bridge);
    if (url.endsWith('glinter-large-index.json')) return {ok:true,json:async()=>index};
    if (url.endsWith('glinter-large.bin')) {
      const [,first,last]=options.headers.Range.match(/bytes=(\d+)-(\d+)/);
      return new Response(large.subarray(Number(first),Number(last)+1),{status:206});
    }
    return {ok:true,json:async()=>corpus[url.split('/').pop().replace('.json','')]};
  },
  atob,Float32Array,Float64Array,Uint32Array,Uint8Array,Int8Array,DataView,TextDecoder,
  Response,DecompressionStream,Math,performance,Promise,Error
});
vm.runInContext(source,sandbox);
const cases = fixture.map(row => {
  const words=row.query.split(' ');
  const cut=Math.max(1,Math.min(words.length-1,Math.floor(words.length*.55)));
  return {prefix:words.slice(0,cut).join(' '), expectedNext:words[cut], query:row.query};
}).filter(row=>row.prefix.length>=5 && row.expectedNext?.length>=2).slice(0,5000);
let id=0;
const times=[];
const counts={nonempty:0,exactTop1:0,exactTop3:0,exactTop5:0,nextTop1:0,nextTop3:0,nextTop5:0};
const examples=[];
const start=performance.now();
for (const item of cases) {
  await sandbox.self.onmessage({data:{id:++id,input:item.prefix}});
  const result=messages.at(-1);
  if (result.error) throw Error(result.error);
  times.push(result.elapsed);
  if (result.suggestions.length) counts.nonempty++;
  const exact=result.suggestions.findIndex(s=>s===item.query);
  const next=result.suggestions.findIndex(s=>s.startsWith(item.prefix+' ') &&
    s.slice(item.prefix.length+1).split(/\s+/)[0]===item.expectedNext);
  for (const [rank,name] of [[1,'Top1'],[3,'Top3'],[5,'Top5']]) {
    if (exact>=0 && exact<rank) counts['exact'+name]++;
    if (next>=0 && next<rank) counts['next'+name]++;
  }
  if (examples.length<12) examples.push({input:item.prefix,expectedNext:item.expectedNext,suggestions:result.suggestions});
}
times.sort((a,b)=>a-b);
console.log(JSON.stringify({split,cases:cases.length,counts,
  percentages:Object.fromEntries(Object.entries(counts).map(([key,value])=>[key,+(100*value/cases.length).toFixed(2)])),
  averageMs:+(times.reduce((a,b)=>a+b,0)/times.length).toFixed(2),
  p95Ms:+times[Math.floor(times.length*.95)].toFixed(2),
  totalSeconds:+((performance.now()-start)/1000).toFixed(1),
  rssMiB:+(process.memoryUsage().rss/1048576).toFixed(1),examples},null,2));
