// Independent, unseen-query coverage benchmark. Exact-query and next-word
// recovery are deliberately separate; nonempty alone does not mean relevant.
import { readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = name => readFileSync(new URL(name, root));
const source = (process.env.GLINTER_WORKER ? readFileSync(process.env.GLINTER_WORKER) :
  read('public/js/search-suggestions-worker.js')).toString();
const split = process.argv.includes('--test') ? 'test' : 'validation';
const extraMode=process.argv.includes('--human-extra');
const paqMode=process.argv.includes('--paq');
const shortMode=process.argv.includes('--short-prefix');
const limit=Number(process.argv.find(arg=>arg.startsWith('--limit='))?.split('=')[1] || 5000);
const humanMode=process.argv.includes('--human') || extraMode;
const fixture = JSON.parse(read(paqMode ? `tests/fixtures/glinter-paq-${split}.json` :
  extraMode ? 'tests/fixtures/glinter-human-extra-validation.json' :
  humanMode ? 'tests/fixtures/glinter-human-validation.json' :
  `tests/fixtures/glinter-large-${split}.json`));
const corpus = Object.fromEntries(['glinter-model', 'queries', 'topics', 'simple-topics', 'topic-popularity']
  .map(name => [name, JSON.parse(read(`public/models/${name}.json`))]));
const ngrams = read('public/models/glinter-ngrams.bin.gz');
const words = read('public/models/glinter-words.json.gz');
const bridge = process.env.GLINTER_BRIDGE ? readFileSync(process.env.GLINTER_BRIDGE) : read('public/models/glinter-bridge.json.gz');
const neuralWords = process.env.GLINTER_NEURAL_WORDS ? readFileSync(process.env.GLINTER_NEURAL_WORDS) : read('public/models/glinter-neural-words.bin.gz');
const index = JSON.parse(read('public/models/glinter-large-index.json'));
const large = read('public/models/glinter-large.bin');
const humanIndex = JSON.parse(read('public/models/glinter-human-index.json'));
const human = read('public/models/glinter-human.bin');
const extraIndex = JSON.parse(read('public/models/glinter-human-extra-index.json'));
const extra = read('public/models/glinter-human-extra.bin');
const paqIndex = JSON.parse(read('public/models/glinter-paq-index.json'));
const prefixHeads = JSON.parse(read('public/models/glinter-prefix-heads.json'));
const prefixCore = JSON.parse(read('public/models/glinter-prefix-heads-core.json'));
const paq = read('public/models/glinter-paq.bin');
const messages = [];
const sandbox = vm.createContext({
  importScripts: () => vm.runInContext(read('public/js/suggestion-guardrails.js').toString(), sandbox),
  self:{postMessage:message=>messages.push(message)},
  fetch:async (url, options={}) => {
    if (url.endsWith('glinter-ngrams.bin.gz')) return new Response(ngrams);
    if (url.endsWith('glinter-neural-words.bin.gz')) return new Response(neuralWords);
    if (url.endsWith('glinter-words.json.gz')) return new Response(words);
    if (url.endsWith('glinter-bridge.json.gz')) return new Response(bridge);
    if (url.endsWith('glinter-large-index.json')) return {ok:true,json:async()=>index};
    if (url.endsWith('glinter-human-index.json')) return {ok:true,json:async()=>humanIndex};
    if (url.endsWith('glinter-human-extra-index.json')) return {ok:true,json:async()=>extraIndex};
    if (url.endsWith('glinter-paq-index.json')) return {ok:true,json:async()=>paqIndex};
    if (url.endsWith('glinter-prefix-heads.json')) return {ok:true,json:async()=>prefixHeads};
    if (url.endsWith('glinter-prefix-heads-core.json')) return {ok:true,json:async()=>prefixCore};
    if (url.endsWith('glinter-large.bin')) {
      const [,first,last]=options.headers.Range.match(/bytes=(\d+)-(\d+)/);
      return new Response(large.subarray(Number(first),Number(last)+1),{status:206});
    }
    if (url.endsWith('glinter-human.bin')) {
      const [,first,last]=options.headers.Range.match(/bytes=(\d+)-(\d+)/);
      return new Response(human.subarray(Number(first),Number(last)+1),{status:206});
    }
    if (url.endsWith('glinter-human-extra.bin')) {
      const [,first,last]=options.headers.Range.match(/bytes=(\d+)-(\d+)/);
      return new Response(extra.subarray(Number(first),Number(last)+1),{status:206});
    }
    if (url.endsWith('glinter-paq.bin')) {
      const [,first,last]=options.headers.Range.match(/bytes=(\d+)-(\d+)/);
      return new Response(paq.subarray(Number(first),Number(last)+1),{status:206});
    }
    return {ok:true,json:async()=>corpus[url.split('/').pop().replace('.json','')]};
  },
  atob,Float32Array,Float64Array,Uint32Array,Uint8Array,Int8Array,DataView,TextDecoder,
  Response,DecompressionStream,Math,performance,Promise,Error
});
vm.runInContext(source,sandbox);
const cases = fixture.map(row => {
  const words=row.query.split(' ');
  if (shortMode) {
    const digest=createHash('sha256').update(row.query).digest();
    const count=digest[0] % 2 ? 1 : 2;
    return {prefix:words.slice(0,count).join(' ')+' ',expectedNext:words[count],query:row.query,
      hash:digest.toString('hex')};
  }
  const cut=Math.max(1,Math.min(words.length-1,Math.floor(words.length*.55)));
  if (humanMode || paqMode) {
    const prefix=row.query.slice(0,Math.max(2,Math.floor(row.query.length*.55)));
    return {prefix, expectedNext:row.query.slice(prefix.length).split(/[\s?]/,1)[0],query:row.query,
      hash:createHash('sha256').update(row.query).digest('hex')};
  }
  return {prefix:words.slice(0,cut).join(' '), expectedNext:words[cut], query:row.query,
    hash:createHash('sha256').update(row.query).digest('hex')};
}).filter(row=>row.prefix.length>=3 && row.expectedNext?.length>=1)
  .sort((a,b)=>a.hash.localeCompare(b.hash)).slice(0,limit);
let id=0;
const times=[];
const counts={nonempty:0,exactTop1:0,exactTop3:0,exactTop5:0,nextTop1:0,nextTop3:0,nextTop5:0};
let correctCharacterTop1=0, correctCharacterTop5=0;
const failureCounts={empty:0,wrongNextCharacter:0,wrongNextWord:0,duplicate:0};
const failures=[];
const examples=[];
const start=performance.now();
for (const item of cases) {
  await sandbox.self.onmessage({data:{id:++id,input:item.prefix}});
  const result=messages.at(-1);
  if (result.error) throw Error(result.error);
  times.push(result.elapsed);
  if (result.suggestions.length) counts.nonempty++;
  const expectedCharacter=item.query[item.prefix.length];
  if (result.suggestions[0]?.startsWith(item.prefix) &&
      result.suggestions[0]?.[item.prefix.length]===expectedCharacter) correctCharacterTop1++;
  const characterFound=result.suggestions.some(s=>s.startsWith(item.prefix) &&
    s[item.prefix.length]===expectedCharacter);
  if (characterFound) correctCharacterTop5++;
  const exact=result.suggestions.findIndex(s=>s===item.query);
  const completedWord=humanMode || paqMode ? item.query.slice(0,Math.max(item.prefix.length+1,
    item.query.indexOf(' ',item.prefix.length) < 0 ? item.query.length : item.query.indexOf(' ',item.prefix.length))) :
    `${item.prefix} ${item.expectedNext}`;
  const next=result.suggestions.findIndex(s=>s===completedWord || s.startsWith(completedWord+' '));
  const reasons=[];
  if (!result.suggestions.length) reasons.push('empty');
  if (!characterFound) reasons.push('wrongNextCharacter');
  if (next<0) reasons.push('wrongNextWord');
  if (new Set(result.suggestions).size<result.suggestions.length) reasons.push('duplicate');
  for(const reason of reasons) failureCounts[reason]++;
  if(reasons.length) failures.push({input:item.prefix,expected:item.query,reasons,suggestions:result.suggestions});
  for (const [rank,name] of [[1,'Top1'],[3,'Top3'],[5,'Top5']]) {
    if (exact>=0 && exact<rank) counts['exact'+name]++;
    if (next>=0 && next<rank) counts['next'+name]++;
  }
  if (examples.length<12) examples.push({input:item.prefix,expectedNext:item.expectedNext,suggestions:result.suggestions});
}
times.sort((a,b)=>a-b);
const reportArg=process.argv.find(arg=>arg.startsWith('--failure-report='));
if(reportArg) writeFileSync(reportArg.slice('--failure-report='.length),
  failures.map(row=>JSON.stringify(row)).join('\n')+'\n');
console.log(JSON.stringify({split,humanMode,extraMode,paqMode,shortMode,cases:cases.length,counts,
  failureCounts,
  correctCharacterTop1:+(100*correctCharacterTop1/cases.length).toFixed(2),
  correctCharacterTop5:+(100*correctCharacterTop5/cases.length).toFixed(2),
  percentages:Object.fromEntries(Object.entries(counts).map(([key,value])=>[key,+(100*value/cases.length).toFixed(2)])),
  averageMs:+(times.reduce((a,b)=>a+b,0)/times.length).toFixed(2),
  p95Ms:+times[Math.floor(times.length*.95)].toFixed(2),
  totalSeconds:+((performance.now()-start)/1000).toFixed(1),
  rssMiB:+(process.memoryUsage().rss/1048576).toFixed(1),examples},null,2));
