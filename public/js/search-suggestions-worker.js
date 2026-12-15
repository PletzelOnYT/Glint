importScripts('/js/suggestion-guardrails.js');
let model, ngrams, wordModel, bridge, spellingIndex, queries, topicSet, topicPopularity, firstWords, largeIndex, humanIndex, extraIndex, paqIndex, neuralWords, prefixCore, prefixCoreLoading, prefixHeads, prefixHeadsLoading, loading, enrichmentLoading, enrichmentReady = false, latestId;
let onlineController, onlineGeneration = 0, lastOnlineAt = 0, onlineBlockedUntil = 0, onlineRequests = 0;
const onlineCache = new Map();
function postSuggestionResult(result) {
  const suggestions = (result.suggestions || []).filter(text =>
    !glintSuggestionGuardrails.unsafe(text) && glintSuggestionGuardrails.meaningful(text));
  const tails = result.tails ? Object.fromEntries(Object.entries(result.tails)
    .filter(([text]) => suggestions.includes(text))) : undefined;
  const knowledge = result.knowledge ? Object.fromEntries(Object.entries(result.knowledge)
    .filter(([text]) => suggestions.includes(text))) : undefined;
  self.postMessage({ ...result, suggestions, ...(tails && { tails }), ...(knowledge && { knowledge }) });
}
async function retrieveKnowledge(key, id, local, tails, generation) {
  // A user-enabled, low-rate public API lookup. Never send history or page URLs.
  if (key.length < 5 || key.length > 90 || /[:/@]|\b\d{8,}\b/.test(key) ||
      glintSuggestionGuardrails.unsafe(key)) return;
  await new Promise(resolve => setTimeout(resolve, 800));
  if (latestId !== id || onlineGeneration !== generation) return;
  const cached = onlineCache.get(key);
  let knowledge = cached && Date.now() - cached.time < 43200000 ? cached.items : null;
  if (!knowledge) {
    if (onlineRequests >= 30 || Date.now() < onlineBlockedUntil || Date.now() - lastOnlineAt < 5000) return;
    onlineRequests++;
    lastOnlineAt = Date.now();
    const controller = new AbortController();
    onlineController = controller;
    const timeout = setTimeout(() => controller.abort(), 3500);
    try {
      const url = new URL('https://en.wikipedia.org/w/api.php');
      for (const [name, value] of Object.entries({ action:'query', generator:'search',
          gsrsearch:key, gsrlimit:'5', prop:'extracts', exintro:'1', explaintext:'1',
          exsentences:'1', format:'json', origin:'*', maxlag:'5' })) url.searchParams.set(name, value);
      const response = await fetch(url, { signal:controller.signal, credentials:'omit',
        referrerPolicy:'no-referrer', headers:{'Api-User-Agent':'Glint autocomplete (https://github.com/PletzelOnYT/Glint)'} });
      if (response.status === 429 || response.status === 503) {
        const retrySeconds = Number(response.headers.get('Retry-After'));
        onlineBlockedUntil = Date.now() + (Number.isFinite(retrySeconds) ?
          Math.max(30000, retrySeconds * 1000) : 30000);
        return;
      }
      if (!response.ok) return;
      const body = await response.json();
      const pages = Object.values(body?.query?.pages || {}).sort((a, b) => (a.index || 99) - (b.index || 99));
      const words = key.trim().split(/\s+/), fragment = words.at(-1);
      const before = key.slice(0, key.length - fragment.length);
      knowledge = Object.create(null);
      for (const page of pages) {
        if (typeof page.title !== 'string' || page.title.length > 75 || page.ns !== 0) continue;
        const title = page.title.toLowerCase();
        const text = title.startsWith(fragment) && before ? before + title : title;
        const contextTerms = words.filter(word => word.length >= 4);
        const evidence = `${title} ${(page.extract || '').slice(0, 400)}`.toLowerCase();
        const related = word => title.includes(word.slice(0, Math.max(3, word.length - 2)));
        if (!contextTerms.some(word => related(word)) ||
            !contextTerms.some(word => evidence.includes(word.slice(0, Math.max(3, word.length - 2)))) ||
            text === key.trim() || glintSuggestionGuardrails.unsafe(text) ||
            !glintSuggestionGuardrails.meaningful(text)) continue;
        knowledge[text] = true;
        if (Object.keys(knowledge).length >= 3) break;
      }
      onlineCache.set(key, { time:Date.now(), items:knowledge });
      if (onlineCache.size > 100) onlineCache.delete(onlineCache.keys().next().value);
    } catch { return; }
    finally { clearTimeout(timeout); if (onlineController === controller) onlineController = null; }
  }
  if (latestId !== id || onlineGeneration !== generation || !Object.keys(knowledge).length) return;
  const suggestions = [...local];
  for (const text of Object.keys(knowledge)) if (!suggestions.includes(text) && suggestions.length < 7) suggestions.push(text);
  postSuggestionResult({ id, suggestions, tails, knowledge, online:true, elapsed:0 });
}
const cache = new Map();
const largePartitions = new Map();
const largePartitionLoads = new Map();
const humanPartitions = new Map();
const humanPartitionLoads = new Map();
const extraPartitions = new Map();
const extraPartitionLoads = new Map();
const paqPartitions = new Map();
const paqPartitionLoads = new Map();
let largePartitionRows = 0;
let humanPartitionRows = 0;
let extraPartitionRows = 0;
let paqPartitionRows = 0;
const alphabet = ' abcdefghijklmnopqrstuvwxyz0123456789-?';
function loadPrefixCore() {
  if (!prefixCoreLoading) prefixCoreLoading = fetch('/models/glinter-prefix-heads-core.json')
    .then(response => response.ok ? response.json() : {})
    .then(data => { prefixCore = data && typeof data === 'object' ? data : {}; })
    .catch(() => { prefixCore = {}; });
  return prefixCoreLoading;
}
function loadPrefixHeads() {
  if (!prefixHeadsLoading) prefixHeadsLoading = fetch('/models/glinter-prefix-heads.json')
    .then(response => response.ok ? response.json() : {})
    .then(data => { prefixHeads = data && typeof data === 'object' ? data : {}; })
    .catch(() => { prefixHeads = {}; });
  return prefixHeadsLoading;
}
function headCandidates(key) { return prefixCore?.[key] || prefixHeads?.[key] || []; }
function decodeNgrams(buffer) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer);
  if (String.fromCharCode(...bytes.subarray(0, 5)) !== 'GLNG1') throw Error('invalid Glinter model');
  let offset = 41;
  const readVarint = () => {
    let value = 0, multiplier = 1, byte;
    do { byte = bytes[offset++]; value += (byte & 127) * multiplier; multiplier *= 128; } while (byte & 128);
    return value;
  };
  const levels = [];
  for (let order = 0; order <= 8; order++) {
    const length = view.getUint32(5 + order * 4, true);
    const keys = new Float64Array(length), counts = new Uint32Array(length);
    let key = 0;
    for (let i = 0; i < length; i++) {
      key += readVarint();
      keys[i] = key;
      counts[i] = readVarint();
    }
    levels.push({ keys, counts });
  }
  if (offset !== bytes.length) throw Error('invalid Glinter model length');
  const total = levels[0].counts.reduce((sum, count) => sum + count, 0);
  const base = Float32Array.from({ length: alphabet.length }, (_, i) =>
    (lookupCount(levels[0], i + 1 + 40) + .5) / (total + .5 * alphabet.length));
  return { levels, base };
}
function decodeNeuralWords(buffer) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer);
  if (String.fromCharCode(...bytes.subarray(0, 5)) !== 'GLNW1') throw Error('invalid neural word model');
  const count = view.getUint32(5, true), dimensions = view.getUint32(9, true);
  const vocabBytes = view.getUint32(13, true), offset = 25;
  if (count < 2 || count > 100000 || dimensions < 8 || dimensions > 256 ||
      offset + vocabBytes + count * dimensions * 2 !== buffer.byteLength) throw Error('invalid neural word model length');
  const vocabulary = new TextDecoder().decode(bytes.subarray(offset, offset + vocabBytes)).trimEnd().split('\n');
  if (vocabulary.length !== count) throw Error('invalid neural vocabulary');
  const input = new Int8Array(buffer, offset + vocabBytes, count * dimensions);
  const output = new Int8Array(buffer, offset + vocabBytes + input.length, count * dimensions);
  return { vocabulary, ids:new Map(vocabulary.map((word, index) => [word, index])),
    input, output, dimensions, inputScale:view.getFloat32(17, true), outputScale:view.getFloat32(21, true) };
}
function lookupCount(level, key) {
  const keys = level.keys;
  let low = 0, high = keys.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (keys[middle] < key) low = middle + 1;
    else high = middle;
  }
  return low < keys.length && keys[low] === key ? level.counts[low] : 0;
}
function ngramProbabilities(prefix) {
  const context = (' '.repeat(8) + prefix.toLowerCase()).slice(-8);
  let probabilities = ngrams.base;
  for (let order = 1; order <= 8; order++) {
    const stem = context.slice(-order);
    let key = 1;
    for (const char of stem) key = key * 40 + Math.max(0, alphabet.indexOf(char)) + 1;
    const counts = new Float32Array(alphabet.length);
    let total = 0, types = 0;
    for (let i = 0; i < counts.length; i++) {
      const count = lookupCount(ngrams.levels[order], key * 40 + i + 1);
      counts[i] = count;
      total += count;
      if (count) types++;
    }
    if (total) {
      const smoothing = 12 * types;
      probabilities = counts.map((count, i) => (count + smoothing * probabilities[i]) / (total + smoothing));
    }
  }
  return probabilities;
}
function mergeSorted(lists) {
  const offsets = lists.map(() => 0), result = [];
  for (;;) {
    let smallest = null;
    for (let i = 0; i < lists.length; i++) {
      const value = lists[i][offsets[i]];
      if (value !== undefined && (smallest === null || value < smallest)) smallest = value;
    }
    if (smallest === null) break;
    if (result[result.length - 1] !== smallest) result.push(smallest);
    for (let i = 0; i < lists.length; i++) {
      if (lists[i][offsets[i]] === smallest) offsets[i]++;
    }
  }
  return result;
}
async function load() {
  if (loading) return loading;
  loading = Promise.allSettled([
    fetch('/models/queries.json').then(r => { if (!r.ok) throw Error('corpus unavailable'); return r.json(); }),
    fetch('/models/topics.json').then(r => { if (!r.ok) throw Error('topics unavailable'); return r.json(); }),
    fetch('/models/simple-topics.json').then(r => { if (!r.ok) throw Error('simple topics unavailable'); return r.json(); }),
    fetch('/models/topic-popularity.json').then(r => { if (!r.ok) throw Error('popularity unavailable'); return r.json(); }),
    fetch('/models/glinter-ngrams.bin.gz').then(async r => {
      if (!r.ok || !r.body || typeof DecompressionStream === 'undefined') throw Error('local Glinter model unavailable');
      const data = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      return decodeNgrams(data);
    }),
    fetch('/models/glinter-words.json.gz').then(async r => {
      if (!r.ok || !r.body || typeof DecompressionStream === 'undefined') throw Error('word model unavailable');
      return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();
    }),
    fetch('/models/glinter-large-index.json').then(r => { if (!r.ok) throw Error('large index unavailable'); return r.json(); }),
    fetch('/models/glinter-human-index.json').then(r => { if (!r.ok) throw Error('human index unavailable'); return r.json(); }),
    fetch('/models/glinter-human-extra-index.json').then(r => { if (!r.ok) throw Error('extra human index unavailable'); return r.json(); }),
    fetch('/models/glinter-paq-index.json').then(r => { if (!r.ok) throw Error('question index unavailable'); return r.json(); })
  ]).then(async ([corpusResult, topicsResult, simpleResult, popularityResult, ngramResult, wordsResult, largeResult, humanResult, extraResult, paqResult]) => {
    if (corpusResult.status !== 'fulfilled') throw Error('corpus unavailable');
    const topics = topicsResult.status === 'fulfilled' ? topicsResult.value : [];
    const simpleTopics = simpleResult.status === 'fulfilled' ? simpleResult.value : [];
    ngrams = ngramResult.status === 'fulfilled' ? ngramResult.value : null;
    if (!ngrams) {
      const weights = await fetch('/models/glinter-model.json')
        .then(r => { if (!r.ok) throw Error('neural fallback unavailable'); return r.json(); })
        .catch(() => null);
      if (weights) {
        const decode = tensor => {
          const bytes = atob(tensor.data);
          return Float32Array.from(bytes, character => ((character.charCodeAt(0) << 24) >> 24) * tensor.scale);
        };
        model = { ...weights, embedding: decode(weights.embedding), w1: decode(weights.w1),
          b1: decode(weights.b1), wmid: decode(weights.wmid), bmid: decode(weights.bmid),
          w2: decode(weights.w2), b2: decode(weights.b2) };
      }
    }
    wordModel = wordsResult.status === 'fulfilled' ? wordsResult.value : null;
    largeIndex = largeResult.status === 'fulfilled' && largeResult.value?.schemaVersion === 1 ? largeResult.value : null;
    humanIndex = humanResult.status === 'fulfilled' && humanResult.value?.schemaVersion === 1 ? humanResult.value : null;
    extraIndex = extraResult.status === 'fulfilled' && extraResult.value?.schemaVersion === 1 ? extraResult.value : null;
    paqIndex = paqResult.status === 'fulfilled' && paqResult.value?.schemaVersion === 1 ? paqResult.value : null;
    queries = mergeSorted([corpusResult.value, topics, simpleTopics]);
    topicSet = new Set(topics.concat(simpleTopics));
    topicPopularity = popularityResult.status === 'fulfilled' ? popularityResult.value : {};
    firstWords = new Map();
    for (const query of queries) {
      const word = query.split(/[\s?]/, 1)[0];
      if (word.length > 2) firstWords.set(word, (firstWords.get(word) || 0) + 1);
    }
    enrichmentLoading = Promise.allSettled([
    fetch('/models/glinter-neural-words.bin.gz').then(async r => {
      if (!r.ok || !r.body || typeof DecompressionStream === 'undefined') throw Error('neural word model unavailable');
      return decodeNeuralWords(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    }),
    fetch('/models/glinter-bridge.json.gz').then(async r => {
      if (!r.ok || !r.body || typeof DecompressionStream === 'undefined') throw Error('word bridge unavailable');
      return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();
    })
    ]).then(([neuralResult, bridgeResult]) => {
      neuralWords = neuralResult.status === 'fulfilled' ? neuralResult.value : null;
      bridge = bridgeResult.status === 'fulfilled' ? bridgeResult.value : null;
      enrichmentReady = true;
    });
  });
  return loading;
}
function partitionKey(key, index) {
  if (!index || key.length < 2) return null;
  for (let length = Math.min(key.length, 20); length >= 2; length--) {
    const prefix = key.slice(0, length);
    if (index.ranges[prefix]) return prefix;
  }
  return null;
}
function humanHead(key) {
  if (!humanIndex?.heads || key.length < 1) return null;
  const rows = humanIndex.heads[key.slice(0, 3)] || humanIndex.heads[key.slice(0, 2)] ||
    humanIndex.heads[key.slice(0, 1)] || [];
  const queries = [], popularity = new Map();
  for (const [query, score] of rows) if (query.startsWith(key)) {
    queries.push(query);
    popularity.set(query, score);
  }
  queries.sort();
  return { queries, popularity };
}
function mergeHuman(primary, secondary) {
  if (!secondary?.queries?.length) return primary;
  if (!primary?.queries?.length) return secondary;
  return { queries:mergeSorted([primary.queries, secondary.queries]),
    popularity:new Map([...primary.popularity, ...secondary.popularity]) };
}
async function fetchHumanPartition(prefix) {
  if (!prefix) return { queries:[], popularity:new Map() };
  if (humanPartitions.has(prefix)) {
    const cached = humanPartitions.get(prefix);
    humanPartitions.delete(prefix);
    humanPartitions.set(prefix, cached);
    return cached;
  }
  if (humanPartitionLoads.has(prefix)) return humanPartitionLoads.get(prefix);
  const pending = (async () => {
    const [offset, length] = humanIndex.ranges[prefix];
    const response = await fetch(humanIndex.file, { headers:{ Range:`bytes=${offset}-${offset + length - 1}` } });
    if (response.status !== 206 || !response.body || typeof DecompressionStream === 'undefined')
      return { queries:[], popularity:new Map() };
    const text = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).text();
    const queries = [], popularity = new Map();
    for (const line of text.trimEnd().split('\n')) {
      const separator = line.lastIndexOf('\t');
      if (separator < 0) continue;
      const query = line.slice(0, separator);
      queries.push(query);
      popularity.set(query, Number(line.slice(separator + 1)) || 0);
    }
    const partition = { queries, popularity };
    humanPartitions.set(prefix, partition);
    humanPartitionRows += queries.length;
    while (humanPartitions.size > 8 || humanPartitionRows > 30000) {
      const oldest = humanPartitions.keys().next().value;
      if (oldest === prefix && humanPartitions.size === 1) break;
      humanPartitionRows -= humanPartitions.get(oldest).queries.length;
      humanPartitions.delete(oldest);
    }
    return partition;
  })();
  humanPartitionLoads.set(prefix, pending);
  try { return await pending; }
  finally { humanPartitionLoads.delete(prefix); }
}
async function fetchExtraPartition(prefix) {
  if (!prefix) return { queries:[], popularity:new Map() };
  if (extraPartitions.has(prefix)) {
    const cached = extraPartitions.get(prefix);
    extraPartitions.delete(prefix);
    extraPartitions.set(prefix, cached);
    return cached;
  }
  if (extraPartitionLoads.has(prefix)) return extraPartitionLoads.get(prefix);
  const pending = (async () => {
    const [offset, length] = extraIndex.ranges[prefix];
    const response = await fetch(extraIndex.file, { headers:{ Range:`bytes=${offset}-${offset + length - 1}` } });
    if (response.status !== 206 || !response.body || typeof DecompressionStream === 'undefined')
      return { queries:[], popularity:new Map() };
    const text = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).text();
    const queries = [], popularity = new Map();
    for (const line of text.trimEnd().split('\n')) {
      const separator = line.lastIndexOf('\t');
      if (separator < 0) continue;
      const query = line.slice(0, separator);
      queries.push(query);
      popularity.set(query, Number(line.slice(separator + 1)) || 0);
    }
    const partition = { queries, popularity };
    extraPartitions.set(prefix, partition);
    extraPartitionRows += queries.length;
    while (extraPartitions.size > 8 || extraPartitionRows > 30000) {
      const oldest = extraPartitions.keys().next().value;
      if (oldest === prefix && extraPartitions.size === 1) break;
      extraPartitionRows -= extraPartitions.get(oldest).queries.length;
      extraPartitions.delete(oldest);
    }
    return partition;
  })();
  extraPartitionLoads.set(prefix, pending);
  try { return await pending; }
  finally { extraPartitionLoads.delete(prefix); }
}
async function fetchLargePartition(prefix) {
  if (!prefix) return [];
  if (largePartitions.has(prefix)) {
    const cached = largePartitions.get(prefix);
    largePartitions.delete(prefix);
    largePartitions.set(prefix, cached);
    return cached;
  }
  if (largePartitionLoads.has(prefix)) return largePartitionLoads.get(prefix);
  const pending = (async () => {
    const [offset, length] = largeIndex.ranges[prefix];
    const response = await fetch(largeIndex.file, { headers:{ Range:`bytes=${offset}-${offset + length - 1}` } });
    if (response.status !== 206 || !response.body || typeof DecompressionStream === 'undefined') return [];
    const text = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).text();
    const rows = text.trimEnd().split('\n');
    largePartitions.set(prefix, rows);
    largePartitionRows += rows.length;
    while (largePartitions.size > 8 || largePartitionRows > 30000) {
      const oldest = largePartitions.keys().next().value;
      if (oldest === prefix && largePartitions.size === 1) break;
      largePartitionRows -= largePartitions.get(oldest).length;
      largePartitions.delete(oldest);
    }
    return rows;
  })();
  largePartitionLoads.set(prefix, pending);
  try { return await pending; }
  finally { largePartitionLoads.delete(prefix); }
}
async function fetchPaqPartition(prefix) {
  if (!prefix) return [];
  if (paqPartitions.has(prefix)) {
    const cached = paqPartitions.get(prefix);
    paqPartitions.delete(prefix);
    paqPartitions.set(prefix, cached);
    return cached;
  }
  if (paqPartitionLoads.has(prefix)) return paqPartitionLoads.get(prefix);
  const pending = (async () => {
    const [offset, length] = paqIndex.ranges[prefix];
    const response = await fetch(paqIndex.file, { headers:{ Range:`bytes=${offset}-${offset + length - 1}` } });
    if (response.status !== 206 || !response.body || typeof DecompressionStream === 'undefined') return [];
    const rows = (await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).text()).trimEnd().split('\n');
    paqPartitions.set(prefix, rows);
    paqPartitionRows += rows.length;
    while (paqPartitions.size > 8 || paqPartitionRows > 30000) {
      const oldest = paqPartitions.keys().next().value;
      if (oldest === prefix && paqPartitions.size === 1) break;
      paqPartitionRows -= paqPartitions.get(oldest).length;
      paqPartitions.delete(oldest);
    }
    return rows;
  })();
  paqPartitionLoads.set(prefix, pending);
  try { return await pending; }
  finally { paqPartitionLoads.delete(prefix); }
}
function nextCharacter(prefix) {
  const m = model, alphabet = m.alphabet;
  const { contextLength: n, embeddingSize: e, hiddenSize: h } = m;
  const chars = (' '.repeat(n) + prefix.toLowerCase()).slice(-n).split('').map(c => Math.max(0, alphabet.indexOf(c)));
  const x = new Float32Array(n * e);
  for (let i=0;i<n;i++) x.set(m.embedding.subarray(chars[i]*e, chars[i]*e+e),i*e);
  const hidden = new Float32Array(h);
  for (let j=0;j<h;j++) { let value=m.b1[j]; for(let i=0;i<x.length;i++)value+=x[i]*m.w1[i*h+j];hidden[j]=Math.tanh(value); }
  const second = new Float32Array(h);
  for (let j=0;j<h;j++) { let value=m.bmid[j]; for(let i=0;i<h;i++)value+=hidden[i]*m.wmid[i*h+j];second[j]=Math.tanh(value); }
  const logits = new Float32Array(alphabet.length);
  for (let j=0;j<logits.length;j++){let value=m.b2[j];for(let i=0;i<h;i++)value+=second[i]*m.w2[i*logits.length+j];logits[j]=value;}
  const max = Math.max(...logits), exp = logits.map(v => Math.exp(v - max)), sum = exp.reduce((a,b) => a+b,0);
  return exp.map(v => v / sum);
}
function lowerBound(items, key) {
  let low = 0, high = items.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (items[middle] < key) low = middle + 1;
    else high = middle;
  }
  return low;
}
function oneEditApart(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const differences = [];
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) differences.push(i);
    return differences.length === 1 ||
      (differences.length === 2 && differences[1] === differences[0] + 1 &&
        a[differences[0]] === b[differences[1]] && a[differences[1]] === b[differences[0]]);
  }
  const [shorter, longer] = a.length < b.length ? [a, b] : [b, a];
  let i = 0, j = 0, skipped = false;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] === longer[j]) { i++; j++; }
    else if (skipped) return false;
    else { skipped = true; j++; }
  }
  return true;
}
function typoSuggestions(key) {
  const boundary = key.lastIndexOf(' ') + 1;
  const stem = key.slice(0, boundary), word = key.slice(boundary);
  if (word.length < 4 || word.length > 24 || !/^[a-z]+$/.test(word)) return [];
  const counts = new Map();
  const add = (candidate, count) => {
    if (candidate[0] === word[0] && oneEditApart(word, candidate)) counts.set(candidate, (counts.get(candidate) || 0) + count);
  };
  if (!stem) for (const [candidate, count] of firstWords) add(candidate, count);
  else {
    for (let i = lowerBound(queries, stem); i < queries.length && queries[i].startsWith(stem); i++) {
      add(queries[i].slice(stem.length).split(/[\s?]/, 1)[0], 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([candidate]) => stem + candidate);
}
function spellingGrams(word) {
  const wrapped = `^${word}$`, result = new Set();
  for (let i = 0; i <= wrapped.length - 3; i++) result.add(wrapped.slice(i, i + 3));
  return result;
}
function phoneticKey(word) {
  return word.toLowerCase().replace(/ph/g, 'f').replace(/[ckq]/g, 'k')
    .replace(/[vz]/g, 's').replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1');
}
function prepareSpelling() {
  if (spellingIndex || !wordModel) return;
  const grams = new Map(), sounds = new Map();
  const vocabulary = Object.entries(wordModel.vocabulary);
  for (const [word, frequency] of vocabulary) {
    if (frequency < 2 || word.length < 3 || word.length > 20 || !/^[a-z]+$/.test(word)) continue;
    for (const gram of spellingGrams(word)) {
      if (!grams.has(gram)) grams.set(gram, []);
      grams.get(gram).push(word);
    }
    const sound = phoneticKey(word);
    if (sound.length >= 2) {
      if (!sounds.has(sound)) sounds.set(sound, []);
      sounds.get(sound).push(word);
    }
  }
  spellingIndex = { grams, sounds, vocabulary: vocabulary.map(([word]) => word).sort() };
}
function editDistance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  let before = previous;
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      let value = Math.min(previous[j] + 1, current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, before[j - 2] + 1);
      }
      current[j] = value;
    }
    before = previous;
    previous = current;
  }
  return previous[b.length];
}
function contextualCount(previousWords, word) {
  if (!wordModel) return 0;
  const prior = previousWords.slice(-2).join(' ');
  const exact = wordModel.next[prior]?.find(([candidate]) => candidate === word)?.[1] || 0;
  const backoff = wordModel.next[previousWords.at(-1)]?.find(([candidate]) => candidate === word)?.[1] || 0;
  return exact * 3 + backoff;
}
function correctionOptions(word, previousWords, allowPrefix) {
  if (!wordModel || !/^[a-z]{3,24}$/.test(word) || topicSet.has(word) ||
      (wordModel.vocabulary[word] || 0) > 3) return [];
  prepareSpelling();
  const overlap = new Map();
  for (const gram of spellingGrams(word)) for (const candidate of spellingIndex.grams.get(gram) || []) {
    if (Math.abs(candidate.length - word.length) <= 3) overlap.set(candidate, (overlap.get(candidate) || 0) + 1);
  }
  for (const candidate of spellingIndex.sounds.get(phoneticKey(word)) || []) {
    overlap.set(candidate, Math.max(overlap.get(candidate) || 0, 2));
  }
  const shortlist = [...overlap].sort((a, b) => b[1] - a[1]).slice(0, 250);
  const options = [];
  for (const [candidate, shared] of shortlist) {
    if (candidate === word) continue;
    const distance = editDistance(word, candidate);
    if (distance > (word.length >= 9 ? 3 : 2)) continue;
    const frequency = wordModel.vocabulary[candidate] || 0;
    const context = contextualCount(previousWords, candidate);
    const score = Math.log1p(frequency) * .4 + Math.log1p(context) * 1.2 +
      shared * .25 - distance * 1.15 + (candidate[0] === word[0] ? 1 : -2);
    if (score > -.1) options.push({ word:candidate, score });
  }
  if (allowPrefix && word.length >= 3) {
    const dictionary = spellingIndex.vocabulary;
    const start = lowerBound(dictionary, word);
    for (let i = start; i < dictionary.length && dictionary[i].startsWith(word) && i < start + 80; i++) {
      const candidate = dictionary[i], frequency = wordModel.vocabulary[candidate] || 0;
      if (candidate.length - word.length > 12 || frequency < 3) continue;
      options.push({ word:candidate, score:Math.log1p(frequency) * .5 +
        Math.log1p(contextualCount(previousWords, candidate)) * 1.2 - (candidate.length - word.length) * .1 });
    }
  }
  const prefixes = options.filter(option => option.word.startsWith(word) && option.word !== word);
  return (prefixes.some(option => option.score > 1.5) ? prefixes : options)
    .sort((a, b) => b.score - a.score).slice(0, 6);
}
function correctedQueries(input) {
  if (!wordModel || /[:/@]/.test(input)) return [];
  const words = input.toLowerCase().trim().split(/\s+/);
  if (words.length > 18 || words.some(word => !/^[a-z0-9]+$/.test(word))) return [];
  const multiword = words.length > 1;
  let beams = [{ words:[], score:0, changed:false }];
  for (let index = 0; index < words.length; index++) {
    const next = [];
    for (const beam of beams) {
      next.push({ words:[...beam.words, words[index]], score:beam.score, changed:beam.changed });
      for (const option of correctionOptions(words[index], beam.words, index === words.length - 1)
        .slice(0, multiword ? 6 : 4)) {
        next.push({ words:[...beam.words, option.word], score:beam.score + option.score,
          changed:true });
      }
    }
    beams = next.sort((a, b) => b.score - a.score).slice(0, multiword ? (words.length > 10 ? 20 : 40) : 12);
  }
  const corrections = beams.filter(beam => beam.changed).map(beam => {
    const text = beam.words.join(' ');
    const exact = multiword && queries[lowerBound(queries, text)] === text;
    return { text, score:beam.score + (exact ? 5 : 0) };
  });
  for (let index = 0; index < words.length; index++) {
    const token = words[index];
    if (!wordModel.vocabulary[token] && token.length >= 6 && token.length <= 24) {
      for (let cut = 2; cut <= token.length - 2; cut++) {
        const left = token.slice(0, cut), right = token.slice(cut);
        if ((wordModel.vocabulary[left] || 0) < 5 || (wordModel.vocabulary[right] || 0) < 5) continue;
        const revised = [...words.slice(0, index), left, right, ...words.slice(index + 1)].join(' ');
        corrections.push({ text:revised, score:Math.log1p(contextualCount([left], right)) + 1 });
      }
    }
    if (index + 1 < words.length && token.length >= 2 && words[index + 1].length >= 2) {
      const joined = token + words[index + 1];
      if ((wordModel.vocabulary[joined] || 0) >= 5) {
        const revised = [...words.slice(0, index), joined, ...words.slice(index + 2)].join(' ');
        corrections.push({ text:revised, score:Math.log1p(wordModel.vocabulary[joined]) });
      }
    }
  }
  return [...new Map(corrections.sort((a, b) => b.score - a.score)
    .map(item => [item.text, item])).values()].slice(0, multiword ? 5 : 3).map(item => item.text);
}
function wordChoices(words, partial = '') {
  if (!wordModel) return [];
  const three = words.slice(-3).join(' '), two = words.slice(-2).join(' '), one = words.at(-1);
  const primary = wordModel.next[three] || wordModel.next[two] || wordModel.next[one] || [];
  const choices = new Map(primary.filter(([word]) => word.startsWith(partial))
    .map(([word, count]) => [word, Math.log1p(count) * 1.2]));
  if (partial.length >= 3) {
    prepareSpelling();
    const dictionary = spellingIndex.vocabulary, start = lowerBound(dictionary, partial);
    for (let i = start; i < dictionary.length && dictionary[i].startsWith(partial) && i < start + 250; i++) {
      const word = dictionary[i], frequency = wordModel.vocabulary[word] || 0;
      choices.set(word, (choices.get(word) || 0) + Math.log1p(frequency) * .3 +
        (topicSet.has(word) ? .5 : 0));
    }
  }
  return [...choices].sort((a, b) => b[1] - a[1]).slice(0, 12);
}
function wordCompletions(key) {
  if (!wordModel || /[:/@0-9]/.test(key) || !/^[a-z ]+$/.test(key) || /\s$/.test(key)) return [];
  const words = key.split(' '), partial = words.pop();
  if (partial.length < 3) return [];
  return wordChoices(words, partial).filter(([word]) => word !== partial)
    .slice(0, 5).map(([word]) => [...words, word].join(' '));
}
function generatedSuggestions(key) {
  if (!wordModel?.suffixes || /[:/@0-9]/.test(key) || !/^[a-z ]+$/.test(key)) return [];
  const words = key.trim().split(/\s+/);
  if (words.length < 2 || words.length > 5 || (!key.endsWith(' ') &&
      (wordModel.vocabulary[words.at(-1)] || 0) < 20)) return [];
  const context = wordModel.suffixes[words.slice(-3).join(' ')] ||
    (words.length <= 3 ? wordModel.suffixes[words.slice(-2).join(' ')] : null) || [];
  const vector = neuralContext(words);
  return context.map(([suffix, count]) => {
    const next = suffix.split(' ')[0];
    const text = `${key.trim()} ${suffix}`;
    const neural = neuralWordScore(vector, next);
    return { text, score:Math.log1p(count) +
      (Number.isFinite(neural) ? Math.max(-2, Math.min(2, neural)) * .25 : 0) -
      suffix.length * .008 };
  }).filter(({ text }) => text.length <= 100 &&
    queries[lowerBound(queries, text)] !== text &&
    !glintSuggestionGuardrails.unsafe(text) &&
    glintSuggestionGuardrails.meaningful(text))
    .sort((a, b) => b.score - a.score || a.text.localeCompare(b.text))
    .slice(0, 5).map(item => item.text);
}
function neuralContext(words) {
  if (!neuralWords) return null;
  const { ids, input, dimensions } = neuralWords;
  const known = words.slice(-3).map(word => ids.get(word) || 0).filter(Boolean);
  if (!known.length) return null;
  const vector = new Float32Array(dimensions);
  for (const id of known) {
    const offset = id * dimensions;
    for (let i = 0; i < dimensions; i++) vector[i] += input[offset + i] / known.length;
  }
  return vector;
}
function neuralWordScore(context, word) {
  if (!context || !neuralWords) return -Infinity;
  const id = neuralWords.ids.get(word);
  if (!id) return -Infinity;
  const { output, dimensions } = neuralWords;
  let score = 0;
  const offset = id * dimensions;
  for (let i = 0; i < dimensions; i++) score += context[i] * output[offset + i];
  return score * neuralWords.inputScale * neuralWords.outputScale;
}
function neuralCompletions(key) {
  if (!neuralWords || !bridge || !/^[a-z ]+$/.test(key) || key.length < 3) return [];
  const trailingSpace = key.endsWith(' ');
  const words = key.trimEnd().split(' '), typed = trailingSpace ? '' : words.at(-1);
  const partial = typed.length <= 2 || (!neuralWords.ids.has(typed) && typed.length <= 4) ? typed : '';
  const contextWords = trailingSpace ? words : partial ? words.slice(0, -1) : words;
  const last = contextWords.at(-1);
  if (!last || !(neuralWords.ids.has(last) || wordModel?.vocabulary[last])) return [];
  const context = neuralContext(contextWords);
  if (!context) return [];
  const candidates = new Map();
  for (const [word, count] of bridge[last] || []) candidates.set(word, count);
  const curated = new Map(wordModel?.next[last] || []);
  for (const [word, count] of wordModel?.next[contextWords.slice(-2).join(' ')] || []) {
    candidates.set(word, Math.max(count, candidates.get(word) || 0));
  }
  // Score only observed continuation candidates. A full vocabulary scan on
  // each keypress was slow and produced syntactically implausible completions.
  const ranked = [];
  for (const [word, count] of candidates) {
    if (count < 3 || (partial && !word.startsWith(partial)) ||
        (curated.size && (curated.get(word) || 0) < 2 && count < 12) ||
        !/^[a-z]{3,}$/.test(word) || word === last ||
        /^(the|and|for|from|with|into|that|this|are|was|were|has|had|not|can|but|you|your)$/.test(word)) continue;
    const learned = neuralWordScore(context, word);
    if (Number.isFinite(learned)) ranked.push([word,
      learned + Math.log1p(count) * .2 + Math.log1p(curated.get(word) || 0) * 2.5, count]);
  }
  ranked.sort((a, b) => b[1] - a[1]);
  return ranked.slice(0, 3).map(([word]) => trailingSpace ? `${key}${word}` :
    partial ? `${key.slice(0, -partial.length)}${word}` : `${key} ${word}`);
}
function rankCandidates(key, probabilities, extra = [], human = null, paq = []) {
  const candidates = [], continuations = new Map(), legacyContinuations = new Map();
  const addCandidate = (query, expanded, humanPopularity = 0) => {
    if (query === key || /\b(?:[a-z] ){3,}[a-z]\b/.test(query)) return;
    const word = query.slice(key.length).trimStart().split(/[\s?]/, 1)[0];
    continuations.set(word, (continuations.get(word) || 0) + 1);
    if (!humanPopularity) legacyContinuations.set(word, (legacyContinuations.get(word) || 0) + 1);
    candidates.push({ text: query, word, expanded, humanPopularity });
  };
  for (let i = lowerBound(queries, key); i < queries.length && queries[i].startsWith(key); i++) {
    addCandidate(queries[i], false);
  }
  for (let i = lowerBound(extra, key); i < extra.length && extra[i].startsWith(key); i++) {
    addCandidate(extra[i], true);
  }
  const legacyCandidates = candidates.slice();
  for (let i = lowerBound(paq, key); i < paq.length && paq[i].startsWith(key); i++) {
    if (/\b(?:a|an|the|and|or|because|of)$/.test(paq[i])) continue;
    addCandidate(paq[i], true);
  }
  if (human) for (let i = lowerBound(human.queries, key);
      i < human.queries.length && human.queries[i].startsWith(key); i++) {
    const query = human.queries[i];
    addCandidate(query, true, human.popularity.get(query) || 0);
  }
  const question = /^(how|what|when|where|who|why|which)\s/.test(key);
  const lastToken = key.split(' ').at(-1);
  const preferWordBoundary = question && (wordModel?.vocabulary[lastToken] || 0) > 100 &&
    candidates.filter(candidate => /[ ?]/.test(candidate.text[key.length] || '')).length >= 2;
  const context = (wordModel?.vocabulary[lastToken] || 0) > 20 ? neuralContext(key.split(' ')) : null;
  const learnedScores = new Map();
  for (const candidate of candidates) {
    const query = candidate.text, next = query[key.length] || ' ';
    const probability = probabilities ? probabilities[Math.max(0, alphabet.indexOf(next))] || 0 : 0;
    const popularity = Math.log1p(topicPopularity[query] || 0) * .015;
    const topicBoost = topicSet.has(query) ? (question ? -.12 : .04) : 0;
    let learned = 0;
    if (context && query[key.length] === ' ') {
      if (!learnedScores.has(candidate.word)) learnedScores.set(candidate.word,
        neuralWordScore(context, candidate.word));
      const value = learnedScores.get(candidate.word);
      if (Number.isFinite(value)) learned = Math.max(-2, Math.min(2, value)) * .012;
    }
    candidate.score = probability + Math.log1p((candidate.humanPopularity ? continuations : legacyContinuations).get(candidate.word) || 0) * .025 +
      popularity + Math.log1p(candidate.humanPopularity) * .018 + topicBoost -
      query.length * .001 - (candidate.expanded && !candidate.humanPopularity ? .012 : 0) + learned;
  }
  candidates.sort((a, b) => b.score - a.score || a.text.localeCompare(b.text));
  const selected = [], groups = new Map();
  for (const candidate of candidates) {
    if (preferWordBoundary && !/[ ?]/.test(candidate.text[key.length] || '')) continue;
    const count = groups.get(candidate.word) || 0;
    if (count >= 2) continue;
    selected.push(candidate.text);
    groups.set(candidate.word, count + 1);
    if (selected.length === 5) break;
  }
  // Keep the strongest earlier-source matches discoverable when a dense
  // shopping prefix would otherwise occupy every row.
  const retained = legacyCandidates.filter(candidate => !preferWordBoundary ||
    /[ ?]/.test(candidate.text[key.length] || '')).sort((a, b) => b.score - a.score || a.text.localeCompare(b.text))
    .slice(0, 2).map(candidate => candidate.text).filter(text => !selected.includes(text));
  if (retained.length) selected.splice(Math.max(0, 5 - retained.length), retained.length, ...retained);
  if (retained[0] && retained[0].length - key.length <= 12) {
    const position = selected.indexOf(retained[0]);
    if (position > 1) selected.splice(1, 0, ...selected.splice(position, 1));
  }
  return selected;
}
function suggest(input, key, probabilities, expanded = [], human = null, paq = []) {
    const retrieved = rankCandidates(key, probabilities, expanded, human, paq);
    const corrected = correctedQueries(input);
    const generated = generatedSuggestions(corrected[0] || key);
    const completedWords = wordCompletions(key);
    const neuralGenerated = neuralCompletions(key);
    const suggestions = [];
    const limit = 7;
    const add = text => { if (text && !suggestions.includes(text) && suggestions.length < limit) suggestions.push(text); };
    // Reserve room for whole-query evidence after the quick word heads. The
    // early partial response can still show all seven heads while indexes load.
    if (key.endsWith(' ')) {
      const headQuota = key.trim().split(/\s+/).length === 1 ? 7 :
        key.trim().split(/\s+/).length <= 3 ? 5 : 3;
      for (const text of headCandidates(key).slice(0, headQuota)) add(text);
    }
    const prefixCompletion = corrected[0]?.startsWith(key);
    const lastWord = key.split(' ').at(-1);
    const correctedWord = corrected[0]?.split(' ').at(-1);
    const strongCorrection = correctedWord && !prefixCompletion &&
      (wordModel?.vocabulary[correctedWord] || 0) > (wordModel?.vocabulary[lastWord] || 0) * 10 &&
      correctedWord.length >= lastWord.length && editDistance(lastWord, correctedWord) <= 1;
    const shortPrefix = !key.includes(' ') && key.length <= 4 && retrieved.length > 0 && !strongCorrection;
    const shorterCorrection = retrieved.length > 0 && correctedWord &&
      correctedWord.length < lastWord.length;
    if (shortPrefix) {
      for (const match of retrieved) add(match);
      for (const term of corrected) add(term);
    } else if (corrected.length && !shorterCorrection &&
               (retrieved.length < 3 || strongCorrection ||
               (key.includes(' ') && !prefixCompletion)) &&
               (!prefixCompletion || retrieved.length < 2)) {
      add(corrected[0]);
      for (const match of generated) add(match);
      for (const term of corrected) {
        if (term !== corrected[0]) add(term);
        for (const match of rankCandidates(term, null).slice(0, 1)) add(match);
      }
      for (const match of retrieved) add(match);
    } else {
      if (lastWord.length <= 2 && neuralGenerated.length && key.includes(' ') &&
          retrieved.length < 2 && !headCandidates(key).length) add(neuralGenerated[0]);
      // A complete known word is usually followed by a word boundary. A
      // prefix match that merely extends that word (sky -> skyway) should
      // not outrank a contextual continuation (sky -> sky blue).
      if ((wordModel?.vocabulary[lastWord] || 0) > 20 &&
          retrieved[0]?.[key.length] !== ' ' && retrieved[0]?.[key.length] !== '?') {
        for (const match of neuralGenerated.slice(0, 1)) add(match);
      }
      if (prefixCompletion && retrieved.length < 3 && key.endsWith(' ')) {
        add(corrected[0]);
        for (const match of retrieved.slice(0, 1)) add(match);
      } else {
        if (/^(?:why|what|where|how|which) (?:is|are|was|were)\b/.test(key) &&
            retrieved.length >= 3 && (wordModel?.vocabulary[lastWord] || 0) > 3 &&
            neuralGenerated[0]) {
          if (retrieved.includes(neuralGenerated[0])) add(neuralGenerated[0]);
          add(retrieved[0]);
          add(neuralGenerated[0]);
        }
        for (const match of retrieved) add(match);
      }
      if (retrieved.length < 5 || key.endsWith(' ')) {
        for (const match of generated) add(match);
      }
      if (retrieved.length < 4) for (const match of neuralGenerated) add(match);
      if (retrieved.length < 3 && !(wordModel?.vocabulary[lastWord] > 3)) {
        for (const match of completedWords) add(match);
      }
      for (const match of retrieved) add(match);
    }
    if (key.endsWith(' ')) for (const text of headCandidates(key)) add(text);
    if (!suggestions.length && queries[lowerBound(queries, key)] !== key) {
      for (const term of typoSuggestions(key)) { add(term); for (const match of rankCandidates(term, null).slice(0, 2)) add(match); }
    }
    return suggestions;
}
async function contextualTails(key) {
  const words = key.trim().split(/\s+/);
  if (words.length < 4 || /[^a-z0-9' -]/.test(key) || words.at(-1).length < 3) return [];
  const matches = new Map();
  const vector = neuralContext(words);
  // Retrieve only phrases that share the final words, then attach their
  // continuation to the original query. The hidden prefix stays in `text`;
  // `display` is only the abbreviated label shown in the popup.
  for (const count of [3, 2, 1]) {
    const anchor = words.slice(-count).join(' ');
    const hidden = key.slice(0, -anchor.length).trim();
    if (hidden.split(' ').length < 2 || (count === 1 && anchor.length < 5) ||
        /^(?:the|and|for|with|from|that|this|have|what|when|where|into|about|an|a|to|on|in)$/.test(anchor)) continue;
    const largeKey = partitionKey(anchor, largeIndex);
    const humanKey = partitionKey(anchor, humanIndex);
    const extraKey = partitionKey(anchor, extraIndex);
    const [largeResult, humanResult, extraResult] = await Promise.allSettled([
      largeKey ? fetchLargePartition(largeKey) : Promise.resolve([]),
      humanKey ? fetchHumanPartition(humanKey) : Promise.resolve(null),
      extraKey ? fetchExtraPartition(extraKey) : Promise.resolve(null)
    ]);
    const large = largeResult.status === 'fulfilled' ? largeResult.value : [];
    const human = mergeHuman(humanResult.status === 'fulfilled' ? humanResult.value : null,
      extraResult.status === 'fulfilled' ? extraResult.value : null);
    const consider = (text, popularity = 0) => {
      if (!text.startsWith(anchor + ' ') || text.length > 75 ||
          text.split(' ').length > count + 5 || /\b(?:[a-z] ){3,}[a-z]\b/.test(text)) return;
      const rawSuffix = text.slice(anchor.length).trim().split(/\s+/);
      const connector = /^(?:in|on|for|with|without|using|after|before|during|near|from|to|and|or|that|which|when|while)$/.test(rawSuffix[0]);
      const suffix = ' ' + rawSuffix.slice(0, connector ? 2 : 1).join(' ');
      const next = rawSuffix[0];
      if (!/^[a-z0-9'-]+$/.test(next) || next === words.at(-1) ||
          /^(?:a|an|the|of|to|in|on|for|with|and|or|by|from)$/.test(rawSuffix[connector ? 1 : 0])) return;
      const exact = wordModel?.next[words.slice(-2).join(' ')]?.find(([candidate]) => candidate === next)?.[1] || 0;
      if (exact < 2) return;
      const observed = contextualCount(words, next);
      const neural = neuralWordScore(vector, next);
      const full = key + suffix;
      if (full.length > 130 || glintSuggestionGuardrails.unsafe(full) ||
          !glintSuggestionGuardrails.meaningful(full)) return;
      const score = count * .6 + Math.log1p(popularity) * .15 +
        Math.log1p(observed) * .35 +
        (Number.isFinite(neural) ? Math.max(-2, Math.min(2, neural)) * .2 : 0) -
        suffix.length * .015;
      if (!matches.has(full) || score > matches.get(full).score) {
        matches.set(full, { text:full, score,
          tail:{ display:anchor + suffix, prefix:anchor, kind:'contextual' } });
      }
    };
    for (let i = lowerBound(queries, anchor); i < queries.length && queries[i].startsWith(anchor); i++) consider(queries[i]);
    for (let i = lowerBound(large, anchor); i < large.length && large[i].startsWith(anchor); i++) consider(large[i]);
    if (human) for (let i = lowerBound(human.queries, anchor);
        i < human.queries.length && human.queries[i].startsWith(anchor); i++) {
      consider(human.queries[i], human.popularity.get(human.queries[i]) || 0);
    }
    if (matches.size >= 8) break;
  }
  return [...matches.values()].sort((a, b) => b.score - a.score || a.text.localeCompare(b.text)).slice(0, 1);
}
self.onmessage = async ({ data }) => {
  if (data.type === 'stop-online') { onlineGeneration++; onlineController?.abort(); return; }
  if (data.type === 'warm-core') { await loadPrefixCore(); return; }
  if (data.type === 'warm') {
    try { loadPrefixCore(); await load(); prepareSpelling(); }
    catch { /* local suggestions remain available */ }
    return;
  }
  if (data.type === 'stop') { cache.clear(); latestId = null; return; }
  const { id, input } = data;
  onlineGeneration++;
  onlineController?.abort();
  const thisOnlineGeneration = onlineGeneration;
  latestId = id;
  if (!input || !input.trim() || input.length > 160 || /[:/]/.test(input)) {
    return postSuggestionResult({ id, suggestions: [], elapsed: 0 });
  }
  const start = performance.now();
  try {
    const earlyKey = input.toLowerCase().trimStart().replace(/\s+/g, ' ');
    if (earlyKey.endsWith(' ')) {
      await loadPrefixCore();
      if (!headCandidates(earlyKey).length) await loadPrefixHeads();
      if (latestId !== id) return;
      const fast = headCandidates(earlyKey);
      if (fast?.length) postSuggestionResult({ id, suggestions:fast.slice(0, 7), partial:true,
        elapsed:performance.now() - start });
    }
    await load();
    // Preserve a completed word boundary: "how" and "how " need different
    // continuations, even though the visible input must stay exactly as typed.
    const key = input.toLowerCase().trimStart().replace(/\s+/g, ' ');
    if (key.length === 1) {
      const head = humanHead(key);
      const suggestions = (head?.queries || []).sort((a, b) =>
        (head.popularity.get(b) || 0) - (head.popularity.get(a) || 0)).slice(0, 5);
      return postSuggestionResult({ id, suggestions, elapsed:performance.now() - start });
    }
    if (cache.has(key)) return postSuggestionResult({ id, ...cache.get(key), elapsed: performance.now() - start });
    const probabilities = ngrams ? ngramProbabilities(key) : model ? nextCharacter(key) : null;
    const prefix = partitionKey(key, largeIndex);
    const humanPrefix = partitionKey(key, humanIndex);
    const extraPrefix = partitionKey(key, extraIndex);
    const paqPrefix = /^(?:who|what|when|where|why|how|which|can|could|does|do|did|is|are|was|were|should|would|will)\s/.test(key)
      ? partitionKey(key, paqIndex) : null;
    let expanded = prefix ? largePartitions.get(prefix) : null;
    const humanCached = humanPrefix ? humanPartitions.get(humanPrefix) : null;
    const extraCached = extraPrefix ? extraPartitions.get(extraPrefix) : null;
    const paqCached = paqPrefix ? paqPartitions.get(paqPrefix) : null;
    let human = mergeHuman(humanCached || humanHead(key), extraCached);
    if ((prefix && !expanded) || (humanPrefix && !humanCached) ||
        (extraPrefix && !extraCached) || (paqPrefix && !paqCached) || !enrichmentReady) {
      const preliminary = suggest(input, key, probabilities, [], human, paqCached || []);
      postSuggestionResult({ id, suggestions:preliminary, partial:true, elapsed:performance.now() - start });
    }
    const [largeResult, humanResult, extraResult, paqResult] = await Promise.allSettled([
      prefix && !expanded ? fetchLargePartition(prefix) : Promise.resolve(expanded || []),
      humanPrefix && !humanCached ? fetchHumanPartition(humanPrefix) : Promise.resolve(humanCached),
      extraPrefix && !extraCached ? fetchExtraPartition(extraPrefix) : Promise.resolve(extraCached),
      paqPrefix && !paqCached ? fetchPaqPartition(paqPrefix) : Promise.resolve(paqCached || [])
    ]);
    expanded = largeResult.status === 'fulfilled' ? largeResult.value : [];
    human = mergeHuman(humanResult.status === 'fulfilled' ? humanResult.value : humanCached,
      extraResult.status === 'fulfilled' ? extraResult.value : extraCached);
    const paq = paqResult.status === 'fulfilled' ? paqResult.value : paqCached || [];
    if (!enrichmentReady) await enrichmentLoading;
    if (latestId !== id) return;
    let suggestions = suggest(input, key, probabilities, expanded || [], human, paq);
    let tails = {};
    const fullPrefix = rankCandidates(key, probabilities, expanded || [], human, paq)
      .filter(text => text.startsWith(key));
    const longQuery = key.trim().split(/\s+/).length >= 6;
    if (fullPrefix.length < 4) {
      const related = await contextualTails(key);
      if (latestId !== id) return;
      if (related.length) {
        suggestions = [...(longQuery ? [] : suggestions.slice(0, 7 - Math.min(2, related.length))),
          ...related.slice(0, 2).map(row => row.text)]
          .filter((text, index, all) => all.indexOf(text) === index).slice(0, 7);
        tails = Object.fromEntries(related.map(row => [row.text, row.tail]));
      }
    }
    if (longQuery && !Object.keys(tails).length) suggestions = suggestions.slice(0, 2);
    cache.set(key, { suggestions, tails });
    if (cache.size > 100) cache.delete(cache.keys().next().value);
    postSuggestionResult({ id, suggestions, tails, elapsed: performance.now() - start });
    if (data.online && suggestions.filter(text => text.startsWith(key) && text.length > key.length + 3).length < 4) {
      void retrieveKnowledge(key, id, suggestions, tails, thisOnlineGeneration);
    }
  } catch (error) { postSuggestionResult({ id, suggestions: [], error: String(error), elapsed: performance.now() - start }); }
};
