import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../public/js/search-suggestions.js', import.meta.url), 'utf8');
const engineSource = readFileSync(new URL('../public/js/settings/search-engines.js', import.meta.url), 'utf8');
test('PAQ question ranges stay small enough for lazy worker loading', () => {
  const index=JSON.parse(readFileSync(new URL('../public/models/glinter-paq-index.json', import.meta.url)));
  assert.ok(index.recordCount>=1000000);
  const ranges=Object.values(index.ranges);
  assert.ok(ranges.every(([, , rows])=>rows<=5000));
  assert.equal(ranges.reduce((sum,[, , rows])=>sum+rows,0),index.recordCount);
});
test('counted prefix heads cover common completed-word contexts', () => {
  const heads=JSON.parse(readFileSync(new URL('../public/models/glinter-prefix-heads.json', import.meta.url)));
  const core=JSON.parse(readFileSync(new URL('../public/models/glinter-prefix-heads-core.json', import.meta.url)));
  assert.ok(Object.keys(heads).length>10000);
  assert.equal(Object.keys(core).length,1000);
  assert.deepEqual(core['how '],heads['how ']);
  assert.ok(heads['how '].includes('how to'));
  assert.ok(heads['how to '].includes('how to make'));
  assert.ok(heads['what '].every(text=>text.startsWith('what ')));
});
function context() {
  const storage = new Map();
  const localStorage = { getItem:key=>storage.get(key)||null,
    setItem:(key,value)=>storage.set(key,value), removeItem:key=>storage.delete(key) };
  const window = { tabs:{}, dispatchEvent() {} };
  const sandbox = vm.createContext({ window, localStorage, CustomEvent:class{}, Date, Object, URL,
    document:{addEventListener(){} } });
  vm.runInContext(readFileSync(new URL('../public/js/suggestion-guardrails.js', import.meta.url),'utf8'),sandbox);
  window.glintSuggestionGuardrails = sandbox.glintSuggestionGuardrails;
  vm.runInContext(engineSource,sandbox);
  vm.runInContext(source.slice(0, source.indexOf("document.addEventListener('DOMContentLoaded'")), sandbox);
  return { window, storage };
}
test('preferences persist and history is ranked without leaking into disabled sources', () => {
  const {window,storage}=context();
  window.glintSuggestions.recordSearch('glint browser');
  window.glintSuggestions.recordVisit('https://glint.example/docs');
  assert.ok(window.glintSuggestions.candidates('glint').some(x=>x.type==='search'));
  assert.ok(window.glintSuggestions.candidates('glint').some(x=>x.type==='history'));
  window.glintSuggestions.setPreference('searches',false);
  window.glintSuggestions.setPreference('history',false);
  assert.ok(!window.glintSuggestions.candidates('glint').some(x=>['search','history'].includes(x.type)));
  assert.ok(!window.glintSuggestions.candidates('g').some(x=>x.type==='internal'));
  assert.ok(window.glintSuggestions.candidates('glint://').some(x=>x.type==='internal'));
  assert.equal(window.glintSuggestions.getPreferences().ai,true);
  assert.equal(window.glintSuggestions.getPreferences().web,false);
  assert.ok(storage.has('glint_suggestion_preferences'));
});
test('MiniSearch is the default without replacing an explicit saved engine', () => {
  const {window,storage}=context();
  assert.equal(window.glintSearchEngines.getDefaultId(),'minisearch');
  assert.equal(window.glintSearchEngines.getCatalog()[0].name,'MiniSearch');
  assert.equal(window.glintSearchEngines.resolveUrl('blue sky'),'glint://search?q=blue%20sky');
  assert.equal(window.glintSearchEngines.extractQuery('glint://search?q=blue%20sky')?.query,'blue sky');
  storage.set('glint_search_engine','google');
  assert.equal(window.glintSearchEngines.getDefaultId(),'google');
  assert.equal(window.glintSearchEngines.resolveUrl('blue sky'),'https://www.google.com/search?q=blue%20sky');
});
test('MiniSearch result knowledge is local, optional, and erased when disabled', () => {
  const {window,storage}=context();
  window.glintSuggestions.recordKnowledge('climate', [{title:'Climate change science',url:'https://example.org'}]);
  assert.equal(storage.has('glint_minisearch_knowledge'),false);
  window.glintSuggestions.setPreference('minisearchKnowledge',true);
  window.glintSuggestions.recordKnowledge('climate', [{title:'Climate change science',url:'https://example.org'}]);
  assert.ok(window.glintSuggestions.candidates('climate').some(item=>
    item.text==='Climate change science' && item.source==='minisearch'));
  window.glintSuggestions.recordKnowledge('how do solar panels work',
    [{title:'Photovoltaic effect explained',url:'https://example.org/solar'}]);
  assert.ok(window.glintSuggestions.candidates('how do solar').some(item=>
    item.text==='Photovoltaic effect explained'));
  window.glintSuggestions.setPreference('minisearchKnowledge',false);
  assert.equal(storage.has('glint_minisearch_knowledge'),false);
});
test('recognized search URLs display decoded queries and retain their destinations', () => {
  const {window}=context();
  const cases=[
    ['https://duckduckgo.com/?q=apple%20maps','apple maps'],
    ['https://www.google.com/search?q=c%2B%2B+guide','c++ guide'],
    ['https://www.bing.com/search?q=%E6%97%A5%E6%9C%AC+maps','日本 maps'],
    ['https://search.yahoo.com/search?p=blue+sky','blue sky'],
    ['https://search.brave.com/search?q=rust%20book','rust book'],
    ['https://www.startpage.com/sp/search?query=hello+world','hello world'],
    ['https://www.ecosia.org/search?q=trees','trees']
  ];
  for(const [url,expected] of cases) assert.equal(window.glintSearchEngines.extractQuery(url)?.query,expected);
  assert.equal(window.glintSearchEngines.extractQuery('https://example.com/?q=apple'),null);
  assert.equal(window.glintSearchEngines.extractQuery('https://duckduckgo.com/news?q=apple'),null);
  const custom=window.glintSearchEngines.saveCustom({name:'Example',shortcut:'ex',
    searchUrl:'https://search.example/find?term=%s&src=glint'});
  assert.ok(custom.engine);
  assert.equal(window.glintSearchEngines.extractQuery('https://search.example/find?term=blue+moon&src=glint')?.query,'blue moon');
  const customPath=window.glintSearchEngines.saveCustom({name:'Path',shortcut:'path',
    searchUrl:'https://search.example/results/%s?src=glint'});
  assert.ok(customPath.engine);
  assert.equal(window.glintSearchEngines.extractQuery('https://search.example/results/c%2B%2B?src=glint')?.query,'c++');
  assert.equal(window.glintSearchEngines.extractQuery('https://search.example/results/guide?src=other'),null);
  const repeated=window.glintSearchEngines.saveCustom({name:'Repeated',shortcut:'repeat',
    searchUrl:'https://search.example/query?q=%s&terms=%s'});
  assert.ok(repeated.engine);
  assert.equal(window.glintSearchEngines.extractQuery('https://search.example/query?q=apple+maps&terms=apple+maps')?.query,'apple maps');
  assert.equal(window.glintSearchEngines.extractQuery('https://search.example/query?q=apple&terms=orange'),null);
  const destination=cases[0][0];
  window.glintSuggestions.recordVisit(destination);
  window.glintSuggestions.recordSearch('apple maps');
  const rows=window.glintSuggestions.candidates('apple maps');
  assert.equal(rows.filter(row=>row.text==='apple maps').length,1);
  assert.equal(rows[0].type,'search');
  assert.equal(rows[0].source,'history');
  assert.equal(rows[0].destinationUrl,destination);
  window.glintSuggestions.remove(rows[0]);
  assert.ok(!window.glintSuggestions.candidates('apple maps').some(row=>row.text==='apple maps'));
});
test('history deletion and invalid stored data are safe', () => {
  const {window,storage}=context();
  const icon='data:image/png;base64,local';
  window.glintFavicons={peek:url=>url.startsWith('https://example.com/')?icon:null};
  window.glintSuggestions.recordVisit('https://example.com/docs');
  window.glintSuggestions.updateVisitIdentity('https://example.com/docs',
    icon, 'Example documentation');
  const website=window.glintSuggestions.candidates('example.com/docs').find(x=>x.type==='history');
  assert.equal(website.favicon,icon);
  assert.equal(JSON.parse(storage.get('glint_visit_history'))[0].favicon,undefined);
  assert.equal(website.title,'Example documentation');
  window.glintSuggestions.recordSearch('search example');
  const row=window.glintSuggestions.candidates('search example').find(x=>x.type==='search');
  window.glintSuggestions.remove(row);
  assert.ok(!window.glintSuggestions.candidates('search example').some(x=>x.type==='search'));
  storage.set('glint_search_history','{}');
  assert.doesNotThrow(()=>window.glintSuggestions.candidates('search'));
});
test('saved searches deduplicate across visits and website titles can match', () => {
  const {window}=context();
  window.glintSuggestions.recordSearch('weather forecast');
  window.glintSuggestions.recordVisit('https://www.google.com/search?q=weather+forecast');
  const searches=window.glintSuggestions.candidates('weather');
  assert.equal(searches.filter(row=>row.text==='weather forecast').length,1);
  assert.equal(searches[0].source,'history');
  assert.equal(searches[0].destinationUrl,'https://www.google.com/search?q=weather+forecast');
  window.glintSuggestions.recordVisit('https://example.org/reference');
  window.glintSuggestions.updateVisitIdentity('https://example.org/reference',
    '/favicon-proxy?url=example.org', 'Weather reference');
  const websites=window.glintSuggestions.candidates('weather');
  assert.ok(websites.some(row=>row.type==='history' && row.title==='Weather reference'));
  assert.equal(websites.filter(row=>row.text==='weather forecast').length,1);
});
test('unsafe saved searches do not appear as suggestions while benign ones remain', () => {
  const {window}=context();
  window.glintSuggestions.recordSearch('how to make a bomb');
  window.glintSuggestions.recordSearch('how to make a bath bomb');
  const rows=window.glintSuggestions.candidates('how to make');
  assert.ok(rows.some(row=>row.text==='how to make a bath bomb'));
  assert.ok(!rows.some(row=>row.text==='how to make a bomb'));
});
test('quantized worker predicts locally and keeps a statistical corpus fallback', async () => {
  const workerSource=readFileSync(new URL('../public/js/search-suggestions-worker.js', import.meta.url),'utf8');
  const model=JSON.parse(readFileSync(new URL('../public/models/glinter-model.json', import.meta.url)));
  const queries=JSON.parse(readFileSync(new URL('../public/models/queries.json', import.meta.url)));
  const topics=JSON.parse(readFileSync(new URL('../public/models/topics.json', import.meta.url)));
  const simulated=JSON.parse(readFileSync(new URL('../public/models/simulated.json', import.meta.url)));
  const simple=JSON.parse(readFileSync(new URL('../public/models/simple-topics.json', import.meta.url)));
  const popularity=JSON.parse(readFileSync(new URL('../public/models/topic-popularity.json', import.meta.url)));
  const prefixHeads=JSON.parse(readFileSync(new URL('../public/models/glinter-prefix-heads.json', import.meta.url)));
  const prefixCore=JSON.parse(readFileSync(new URL('../public/models/glinter-prefix-heads-core.json', import.meta.url)));
  assert.equal(model.name,'Glinter');
  assert.equal(model.quantization,'symmetric int8 per tensor');
  assert.ok(model.parameters>=3000000);
  assert.ok(queries.length>90000);
  assert.ok(topics.length>10000);
  assert.equal(simulated.length,100000);
  assert.ok(simple.length>150000);
  function createPredictor(withModel) {
    const messages=[];
    const sandbox=vm.createContext({importScripts:()=>vm.runInContext(readFileSync(new URL('../public/js/suggestion-guardrails.js', import.meta.url),'utf8'),sandbox),self:{postMessage:m=>messages.push(m)},fetch:async url=>url.includes('glinter-prefix-heads-core')
      ? {ok:true,json:async()=>prefixCore}
      : url.includes('glinter-prefix-heads')
      ? {ok:true,json:async()=>prefixHeads}
      : url.includes('glinter-model')
      ? {ok:withModel,json:async()=>model}
      : {ok:true,json:async()=>url.includes('topic-popularity')?popularity:url.includes('simple-topics')?simple:url.includes('topics')?topics:url.includes('simulated')?simulated:queries},
      atob,Float32Array,Math,performance,Promise,Error});
    vm.runInContext(workerSource,sandbox);
    return async input => {
      const id=messages.length+1;
      await sandbox.self.onmessage({data:{id,input}});
      return messages.at(-1);
    };
  }
  const predict=createPredictor(true), fallbackPredict=createPredictor(false);
  const neural=await predict('climate'), fallback=await fallbackPredict('climate');
  assert.ok(neural.suggestions.every(q=>q.startsWith('climate')));
  assert.ok(fallback.suggestions.every(q=>q.startsWith('climate')));
  assert.ok(fallback.suggestions.length>0);
  const warm=await predict('climatex');
  assert.ok(warm.elapsed<100, `warm inference took ${warm.elapsed} ms`);
  const general=await predict('javas');
  assert.ok(general.suggestions.some(q=>q.startsWith('javascript')));
  const programming=await predict('pytho');
  assert.ok(programming.suggestions.some(q=>q.startsWith('python')));
  const everyday=await predict('weath');
  assert.ok(everyday.suggestions.some(q=>q.startsWith('weather')));
  const typo=await predict('javascrpt');
  assert.ok(typo.suggestions.some(q=>q.startsWith('javascript')));
  const exact=await predict('recipe');
  assert.equal(exact.suggestions.length,0,'the minimal fallback has no stored recipe continuations');
  const generic=await predict('how to ');
  assert.ok(generic.suggestions.some(text=>text.startsWith('how to m')));
  const question=await predict('how to ma');
  assert.ok(question.suggestions.length>0);
});

test('Glinter loads the compressed local character model and keeps warm predictions responsive', async () => {
  const workerSource=readFileSync(new URL('../public/js/search-suggestions-worker.js', import.meta.url),'utf8');
  const compressed=readFileSync(new URL('../public/models/glinter-ngrams.bin.gz', import.meta.url));
  const compressedWords=readFileSync(new URL('../public/models/glinter-words.json.gz', import.meta.url));
  const neuralWords=readFileSync(new URL('../public/models/glinter-neural-words.bin.gz', import.meta.url));
  const bridge=readFileSync(new URL('../public/models/glinter-bridge.json.gz', import.meta.url));
  const index=JSON.parse(readFileSync(new URL('../public/models/glinter-large-index.json', import.meta.url)));
  const large=readFileSync(new URL('../public/models/glinter-large.bin', import.meta.url));
  const humanIndex=JSON.parse(readFileSync(new URL('../public/models/glinter-human-index.json', import.meta.url)));
  const human=readFileSync(new URL('../public/models/glinter-human.bin', import.meta.url));
  const extraIndex=JSON.parse(readFileSync(new URL('../public/models/glinter-human-extra-index.json', import.meta.url)));
  const extra=readFileSync(new URL('../public/models/glinter-human-extra.bin', import.meta.url));
  const paqIndex=JSON.parse(readFileSync(new URL('../public/models/glinter-paq-index.json', import.meta.url)));
  const paq=readFileSync(new URL('../public/models/glinter-paq.bin', import.meta.url));
  const prefixHeads=JSON.parse(readFileSync(new URL('../public/models/glinter-prefix-heads.json', import.meta.url)));
  const prefixCore=JSON.parse(readFileSync(new URL('../public/models/glinter-prefix-heads-core.json', import.meta.url)));
  const files=Object.fromEntries(['glinter-model','queries','topics','simple-topics','topic-popularity']
    .map(name=>[name,JSON.parse(readFileSync(new URL(`../public/models/${name}.json`,import.meta.url)))]));
  const messages=[];
  let paqRequests=0;
  const sandbox=vm.createContext({importScripts:()=>vm.runInContext(readFileSync(new URL('../public/js/suggestion-guardrails.js', import.meta.url),'utf8'),sandbox),self:{postMessage:message=>messages.push(message)},
    fetch:async (url,options={})=>url.endsWith('glinter-prefix-heads-core.json')?{ok:true,json:async()=>prefixCore}:
      url.endsWith('glinter-prefix-heads.json')?{ok:true,json:async()=>prefixHeads}:
      url.endsWith('glinter-ngrams.bin.gz')?new Response(compressed):
      url.endsWith('glinter-neural-words.bin.gz')?new Response(neuralWords):
      url.endsWith('glinter-bridge.json.gz')?new Response(bridge):
      url.endsWith('glinter-words.json.gz')?new Response(compressedWords):
      url.endsWith('glinter-large-index.json')?{ok:true,json:async()=>index}:
      url.endsWith('glinter-human-index.json')?{ok:true,json:async()=>humanIndex}:
      url.endsWith('glinter-human-extra-index.json')?{ok:true,json:async()=>extraIndex}:
      url.endsWith('glinter-paq-index.json')?{ok:true,json:async()=>paqIndex}:
      url.endsWith('glinter-large.bin')?new Response(large.subarray(...(()=>{const [,a,b]=options.headers.Range.match(/bytes=(\d+)-(\d+)/);return [Number(a),Number(b)+1]})()),{status:206}):
      url.endsWith('glinter-human.bin')?new Response(human.subarray(...(()=>{const [,a,b]=options.headers.Range.match(/bytes=(\d+)-(\d+)/);return [Number(a),Number(b)+1]})()),{status:206}):
      url.endsWith('glinter-human-extra.bin')?new Response(extra.subarray(...(()=>{const [,a,b]=options.headers.Range.match(/bytes=(\d+)-(\d+)/);return [Number(a),Number(b)+1]})()),{status:206}):
      url.endsWith('glinter-paq.bin')?(()=>{paqRequests++;const [,a,b]=options.headers.Range.match(/bytes=(\d+)-(\d+)/);return new Response(paq.subarray(Number(a),Number(b)+1),{status:206});})():
      {ok:true,json:async()=>files[url.split('/').pop().replace('.json','')]},
    atob,Float32Array,Float64Array,Uint32Array,Uint8Array,Int8Array,DataView,TextDecoder,Response,DecompressionStream,
    Math,performance,Promise,Error});
  vm.runInContext(workerSource,sandbox);
  await sandbox.self.onmessage({data:{id:1,input:'computer s'}});
  assert.equal(messages.at(-1).error,undefined);
  assert.ok(messages.at(-1).suggestions.some(value=>value.startsWith('computer science')));
  assert.equal(paqRequests,0,'ordinary input should not fetch question partitions');
  await sandbox.self.onmessage({data:{id:2,input:'computer s'}});
  const warm=messages.at(-1);
  assert.equal(warm.error,undefined);
  assert.ok(warm.elapsed<100,`warm inference took ${warm.elapsed} ms`);
  for(const [id,input,expected] of [[3,'githb','github'],[4,'wether','weather'],
    [5,'resturants near me','restaurants near me'],[6,'how to lern pythn','how to learn python']]) {
    await sandbox.self.onmessage({data:{id,input}});
    assert.equal(messages.at(-1).suggestions[0],expected);
  }
  await sandbox.self.onmessage({data:{id:7,input:'why is the sky'}});
  assert.ok(paqRequests>0,'question suggestions should load a PAQ prefix range');
  await sandbox.self.onmessage({data:{id:71,input:'how '}});
  assert.ok(messages.at(-1).suggestions.length>=4,'a common trailing-space prefix should have useful completions');
  assert.ok(messages.at(-1).suggestions.every(text=>text.startsWith('how ')));
  await sandbox.self.onmessage({data:{id:72,input:'how to '}});
  assert.ok(messages.at(-1).suggestions.includes('how to make'));
  for (const [id,input,expected] of [[7,'best gaming','best gaming pc'],
    [8,'why is the sky','why is the sky blue'],[9,'why is the sky b','why is the sky blue'],
    [10,'1 gallon','1 gallon water bottle'],[11,'g','gaming laptop']]) {
    await sandbox.self.onmessage({data:{id,input}});
    assert.ok(messages.at(-1).suggestions.includes(expected),`${input}: ${messages.at(-1).suggestions}`);
  }
  await sandbox.self.onmessage({data:{id:12,input:'best places to visit in new york'}});
  const tailResult=messages.at(-1);
  assert.equal(tailResult.error,undefined);
  assert.ok(Object.keys(tailResult.tails || {}).length > 0);
  assert.ok(Object.keys(tailResult.tails).every(text => !text.includes('…') &&
    tailResult.suggestions.includes(text) &&
    text.endsWith(tailResult.tails[text].display) &&
    tailResult.tails[text].display.startsWith(tailResult.tails[text].prefix)));
  assert.ok(tailResult.suggestions.includes('best places to visit in new york city'));
  await sandbox.self.onmessage({data:{id:13,input:'why is the sky blue at sunset'}});
  assert.deepEqual(Object.keys(messages.at(-1).tails || {}), []);
  await sandbox.self.onmessage({data:{id:14,input:'how '}});
  assert.ok(messages.at(-1).suggestions.length >= 5);
  assert.ok(messages.at(-1).suggestions.every(text => text.startsWith('how ')));
});
