// Stream millions of autocomplete cases from stdin without storing their results.
// Input: one {"input":"typed prefix","expected":"final search"} JSON per line.
import { readFileSync, createWriteStream } from 'node:fs';
import readline from 'node:readline';
import vm from 'node:vm';
import { performance } from 'node:perf_hooks';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url));
const corpus = Object.fromEntries(['glinter-model','queries','topics','simple-topics','topic-popularity']
  .map(name=>[name,JSON.parse(read(`public/models/${name}.json`))]));
const files = Object.fromEntries(['glinter-ngrams.bin.gz','glinter-words.json.gz',
  'glinter-neural-words.bin.gz','glinter-bridge.json.gz','glinter-large.bin','glinter-human.bin',
  'glinter-human-extra.bin','glinter-paq.bin']
  .map(name=>[name,read(`public/models/${name}`)]));
const indexes = Object.fromEntries(['glinter-large-index.json','glinter-human-index.json',
  'glinter-human-extra-index.json','glinter-paq-index.json','glinter-prefix-heads.json',
  'glinter-prefix-heads-core.json']
  .map(name=>[name,JSON.parse(read(`public/models/${name}`))]));
let latest;
const sandbox=vm.createContext({
  importScripts: () => vm.runInContext(read('public/js/suggestion-guardrails.js').toString(), sandbox),
  self:{postMessage:message=>{latest=message;}},
  fetch:async (url,options={})=>{
    const name=url.split('/').at(-1);
    if(indexes[name])return {ok:true,json:async()=>indexes[name]};
    if(name.endsWith('.bin')){
      const [,first,last]=options.headers.Range.match(/bytes=(\d+)-(\d+)/);
      return new Response(files[name].subarray(Number(first),Number(last)+1),{status:206});
    }
    if(files[name])return new Response(files[name]);
    return {ok:true,json:async()=>corpus[name.replace('.json','')]};
  },
  atob,Float32Array,Float64Array,Uint32Array,Uint8Array,Int8Array,DataView,TextDecoder,
  Response,DecompressionStream,Math,performance,Promise,Error
});
vm.runInContext((process.env.GLINTER_WORKER ? readFileSync(process.env.GLINTER_WORKER) :
  read('public/js/search-suggestions-worker.js')).toString(),sandbox);
const failPath=process.argv.find(arg=>arg.startsWith('--failure-report='))?.split('=')[1];
const failures=failPath?createWriteStream(failPath):null;
const limit=Number(process.argv.find(arg=>arg.startsWith('--limit='))?.split('=')[1]||0);
const stats={cases:0,nonempty:0,exactTop1:0,exactTop3:0,exactTop5:0,
  nextCharacterTop1:0,nextCharacterTop5:0,typedPrefixOfFinal:0,duplicates:0,
  warmTotalMs:0,errors:0,latencySample:[]};
let random=2607;
for await(const line of readline.createInterface({input:process.stdin,crlfDelay:Infinity})){
  if(!line.trim())continue;
  const {input,expected}=JSON.parse(line);
  if(typeof input!=='string'||typeof expected!=='string')continue;
  await sandbox.self.onmessage({data:{id:++stats.cases,input}});
  const result=latest;
  if(result.error){stats.errors++;continue;}
  const suggestions=result.suggestions||[];
  if(suggestions.length)stats.nonempty++;
  const rank=suggestions.indexOf(expected);
  if(rank===0)stats.exactTop1++;
  if(rank>=0&&rank<3)stats.exactTop3++;
  if(rank>=0&&rank<5)stats.exactTop5++;
  const prefix=expected.startsWith(input);
  if(prefix){
    stats.typedPrefixOfFinal++;
    const char=expected[input.length];
    if(suggestions[0]?.startsWith(input)&&suggestions[0]?.[input.length]===char)stats.nextCharacterTop1++;
    if(suggestions.some(s=>s.startsWith(input)&&s[input.length]===char))stats.nextCharacterTop5++;
  }
  if(new Set(suggestions).size!==suggestions.length)stats.duplicates++;
  stats.warmTotalMs+=result.elapsed;
  random=(Math.imul(random,1664525)+1013904223)>>>0;
  if(stats.latencySample.length<10000)stats.latencySample.push(result.elapsed);
  else{const index=random%stats.cases;if(index<10000)stats.latencySample[index]=result.elapsed;}
  if(failures&&(!suggestions.length||rank<0))failures.write(JSON.stringify({input,expected,
    reason:!suggestions.length?'empty':'missingExpected',suggestions})+'\n');
  if(limit&&stats.cases>=limit)break;
}
if(failures)await new Promise(resolve=>failures.end(resolve));
stats.latencySample.sort((a,b)=>a-b);
const p95=stats.latencySample[Math.floor(stats.latencySample.length*.95)]||0;
console.log(JSON.stringify({cases:stats.cases,nonemptyPct:100*stats.nonempty/stats.cases,
  exactTop1Pct:100*stats.exactTop1/stats.cases,exactTop3Pct:100*stats.exactTop3/stats.cases,
  exactTop5Pct:100*stats.exactTop5/stats.cases,typedPrefixOfFinal:stats.typedPrefixOfFinal,
  nextCharacterTop1Pct:100*stats.nextCharacterTop1/Math.max(1,stats.typedPrefixOfFinal),
  nextCharacterTop5Pct:100*stats.nextCharacterTop5/Math.max(1,stats.typedPrefixOfFinal),
  duplicates:stats.duplicates,errors:stats.errors,
  averageMs:stats.warmTotalMs/stats.cases,p95SampleMs:p95,
  p95SampleSize:stats.latencySample.length},null,2));
