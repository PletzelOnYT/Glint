// Benchmark the real worker and its neural fallback without a browser UI.
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = name => readFileSync(new URL(name, root));
const source = (process.env.GLINTER_WORKER ? readFileSync(process.env.GLINTER_WORKER) :
  read('public/js/search-suggestions-worker.js')).toString();
const corpus = new Map(['glinter-model', 'queries', 'topics', 'simple-topics', 'squad-queries', 'topic-popularity']
  .map(name => [name, JSON.parse(read(`public/models/${name}.json`))]));
const compressed = process.env.GLINTER_MODEL ? readFileSync(process.env.GLINTER_MODEL) : read('public/models/glinter-ngrams.bin.gz');
const compressedWords = read('public/models/glinter-words.json.gz');
const compressedBridge = process.env.GLINTER_BRIDGE ? readFileSync(process.env.GLINTER_BRIDGE) : read('public/models/glinter-bridge.json.gz');
const compressedNeuralWords = process.env.GLINTER_NEURAL_WORDS ? readFileSync(process.env.GLINTER_NEURAL_WORDS) : read('public/models/glinter-neural-words.bin.gz');
const largeIndex = JSON.parse(read('public/models/glinter-large-index.json'));
const largeFile = read('public/models/glinter-large.bin');
const humanIndex = JSON.parse(read('public/models/glinter-human-index.json'));
const humanFile = read('public/models/glinter-human.bin');
const extraIndex = JSON.parse(read('public/models/glinter-human-extra-index.json'));
const extraFile = read('public/models/glinter-human-extra.bin');
const paqIndex = JSON.parse(read('public/models/glinter-paq-index.json'));
const prefixHeads = JSON.parse(read('public/models/glinter-prefix-heads.json'));
const prefixCore = JSON.parse(read('public/models/glinter-prefix-heads-core.json'));
const paqFile = read('public/models/glinter-paq.bin');
const fixture = JSON.parse(read(`tests/fixtures/glinter-quality-${process.argv.includes('--test') ? 'test' : 'validation'}.json`));

async function predictor(withNgrams) {
  const messages = [];
  const sandbox = vm.createContext({
    importScripts: () => vm.runInContext(read('public/js/suggestion-guardrails.js').toString(), sandbox),
    self: { postMessage: message => messages.push(message) },
    fetch: async (url, options = {}) => {
      if (url.endsWith('glinter-ngrams.bin.gz')) return withNgrams ? new Response(compressed) : { ok: false };
      if (url.endsWith('glinter-neural-words.bin.gz')) return new Response(compressedNeuralWords);
      if (url.endsWith('glinter-bridge.json.gz')) return new Response(compressedBridge);
      if (url.endsWith('glinter-words.json.gz')) return new Response(compressedWords);
      if (url.endsWith('glinter-large-index.json')) return { ok:true, json:async () => largeIndex };
      if (url.endsWith('glinter-human-index.json')) return { ok:true, json:async () => humanIndex };
      if (url.endsWith('glinter-human-extra-index.json')) return { ok:true, json:async () => extraIndex };
      if (url.endsWith('glinter-paq-index.json')) return { ok:true, json:async () => paqIndex };
      if (url.endsWith('glinter-prefix-heads.json')) return { ok:true, json:async () => prefixHeads };
      if (url.endsWith('glinter-prefix-heads-core.json')) return { ok:true, json:async () => prefixCore };
      if (url.endsWith('glinter-large.bin')) {
        const [, from, to] = options.headers.Range.match(/bytes=(\d+)-(\d+)/);
        return new Response(largeFile.subarray(Number(from), Number(to) + 1), { status:206 });
      }
      if (url.endsWith('glinter-human.bin')) {
        const [, from, to] = options.headers.Range.match(/bytes=(\d+)-(\d+)/);
        return new Response(humanFile.subarray(Number(from), Number(to) + 1), { status:206 });
      }
      if (url.endsWith('glinter-human-extra.bin')) {
        const [, from, to] = options.headers.Range.match(/bytes=(\d+)-(\d+)/);
        return new Response(extraFile.subarray(Number(from), Number(to) + 1), { status:206 });
      }
      if (url.endsWith('glinter-paq.bin')) {
        const [, from, to] = options.headers.Range.match(/bytes=(\d+)-(\d+)/);
        return new Response(paqFile.subarray(Number(from), Number(to) + 1), { status:206 });
      }
      const name = url.split('/').pop().replace('.json', '');
      return { ok: true, json: async () => corpus.get(name) };
    },
    atob, Float32Array, Float64Array, Uint32Array, Uint8Array, Int8Array, DataView, TextDecoder,
    Response, DecompressionStream, Math, performance, Promise, Error
  });
  vm.runInContext(source, sandbox);
  let id = 0;
  const predict = async input => {
    await sandbox.self.onmessage({ data: { id: ++id, input } });
    return messages.at(-1);
  };
  predict.debug = expression => vm.runInContext(expression, sandbox);
  return predict;
}

async function benchmark(label, withNgrams) {
  global.gc?.();
  const rssBefore = process.memoryUsage().rss;
  let peakRss = rssBefore;
  const sampling = setInterval(() => { peakRss = Math.max(peakRss, process.memoryUsage().rss); }, 5);
  const predict = await predictor(withNgrams);
  const start = performance.now();
  const first = await predict('python');
  if (first.error) throw Error(first.error);
  const loadMs = performance.now() - start;
  const results = [];
  for (const item of fixture) {
    const result = await predict(item.input);
    if (result.error) throw Error(result.error);
    const rank = result.suggestions.findIndex(value => value === item.expected || value.startsWith(item.expected + ' ')) + 1;
    results.push({ ...item, actual: result.suggestions, elapsed: result.elapsed,
      relevant: rank > 0, rank });
  }
  const times = results.map(result => result.elapsed);
  for (const input of ['climat', 'javascrip', 'weath', 'minecraf', 'machine learn', 'how to cod',
    'new yor', 'python tutoria', 'science new', 'best lapto', 'recipe fo', 'solar syste']) {
    const response = await predict(input);
    if (response.error) throw Error(response.error);
    times.push(response.elapsed);
  }
  times.sort((a, b) => a - b);
  clearInterval(sampling);
  const endRss = process.memoryUsage().rss;
  peakRss = Math.max(peakRss, endRss);
  console.log(JSON.stringify({ label, loadMs: +loadMs.toFixed(1),
    quality: `${results.filter(result => result.relevant).length}/${results.length}`,
    meanReciprocalRank: +(results.reduce((sum, result) => sum + (result.rank ? 1 / result.rank : 0), 0) / results.length).toFixed(4),
    averageMs: +(times.reduce((sum, value) => sum + value, 0) / times.length).toFixed(2),
    p95Ms: +times[Math.floor(times.length * .95)].toFixed(2),
    rssMiB: +(endRss / 1048576).toFixed(1),
    rssIncreaseMiB: +((endRss - rssBefore) / 1048576).toFixed(1),
    peakRssMiB: +(peakRss / 1048576).toFixed(1),
    peakRssIncreaseMiB: +((peakRss - rssBefore) / 1048576).toFixed(1),
    ...(process.argv.includes('--ranks') ? {ranks:results.map(({input,rank})=>({input,rank}))} : {}),
    failures: results.filter(result => !result.relevant).map(({ input, expected, actual }) => ({ input, expected, actual }))
  }, null, 2));
}

if (process.argv.includes('--probe')) {
  const predict = await predictor(true);
  for (const input of ['g', 'a', 'h', 'ho', 'how', 'app', 'califor', 'how ', 'what ', 'javas', 'computer s', 'how to beco', 'how to lern pythn', 'wether', 'wethr', 'weatehr',
    'wheather', 'githb', 'minecarft', 'youtbe', 'resturants near me', 'what is the int',
    'best gaming', 'why is the sky', 'how do computers', 'weather r', '1 gallon', 'guitar c']) {
    const result = await predict(input);
    console.log(input, JSON.stringify(result.suggestions), result.error || '', result.elapsed.toFixed(2));
  }
  for (const [query, choices] of [['why is the sky',['blue','sports','news','main','difference']],
    ['best gaming',['console','laptop','computer','monitor','keyboard','industry']],
    ['how do computers',['work','use','affect','calculate']]]) {
    const expression = `(() => { const context=neuralContext(${JSON.stringify(query.split(' '))}); return ${JSON.stringify(choices)}.map(word => [word,neuralWordScore(context,word)]); })()`;
    console.log(query, JSON.stringify(predict.debug(expression)));
  }
  console.log('tail probe', JSON.stringify(await predict.debug(
    'contextualTails("how to improve performance on an old laptop")')));
  console.log('generated heads', JSON.stringify(predict.debug(
    'headCandidates("how ").slice(0, 5).map(head => [head, generatedSuggestions(head + " ").slice(0, 3)])')));
  for (const input of ['how to find cheap flights to new york',
    'best places to visit in new york', 'how to protect your computer from malware',
    'why is the sky blue at sunset', 'what are the benefits of drinking green tea']) {
    console.log('tail', input, JSON.stringify(await predict.debug(
      `contextualTails(${JSON.stringify(input)})`)));
  }
} else {
  if (!process.argv.includes('--ngram-only')) await benchmark('neural fallback', false);
  if (!process.argv.includes('--neural-only')) await benchmark('neural + statistical Glinter', true);
}
