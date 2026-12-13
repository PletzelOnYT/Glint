"""Resume Glinter's quantized next-word model; retain the best validation checkpoint.

Usage: OPENBLAS_NUM_THREADS=2 python3 scripts/finetune-glinter-neural-words.py [epochs]
Uses frozen human-query and Wikipedia validation fixtures, never the official test.
"""
import gzip
import json
import os
import random
import re
import struct
import sys
import time
from collections import Counter
from pathlib import Path

os.environ.setdefault('OPENBLAS_NUM_THREADS', '2')
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / 'public/models'
FIXTURES = ROOT / 'tests/fixtures'
CHECKPOINT = ROOT / 'training/checkpoints/glinter-neural-words-best.npz'
STATE = ROOT / 'training/checkpoints/glinter-neural-words-state.json'
TOKEN = re.compile(r"[a-z0-9]+(?:'[a-z]+)?")
SEED = 2607
DIM = 96


def indexed_queries(stem):
    index = json.loads((MODELS / f'glinter-{stem}-index.json').read_text())['ranges']
    with (MODELS / f'glinter-{stem}.bin').open('rb') as source:
        for offset, length, _ in index.values():
            source.seek(offset)
            for line in gzip.decompress(source.read(length)).decode().splitlines():
                yield line.rsplit('\t', 1)[0] if stem.startswith('human') else line


def wiki_queries():
    for name in ('queries', 'simulated', 'squad-queries', 'topics', 'simple-topics'):
        yield from json.loads((MODELS / f'{name}.json').read_text())
    yield from indexed_queries('large')


def tokens(query):
    return TOKEN.findall(query.lower())[:18]


def load_model(path=None):
    raw = gzip.decompress((Path(path) if path else MODELS / 'glinter-neural-words.bin.gz').read_bytes())
    if raw[:5] != b'GLNW1':
        raise ValueError('Invalid neural model')
    size, dimensions, vocab_bytes, scale_in, scale_out = struct.unpack_from('<IIIff', raw, 5)
    if dimensions != DIM:
        raise ValueError('Unexpected dimensions')
    vocab = raw[25:25 + vocab_bytes].decode().splitlines()
    offset = 25 + vocab_bytes
    count = size * dimensions
    input_weights = np.frombuffer(raw, 'int8', count=count, offset=offset).astype('float32').reshape(size, DIM) * scale_in
    output_weights = np.frombuffer(raw, 'int8', count=count, offset=offset + count).astype('float32').reshape(size, DIM) * scale_out
    return vocab, input_weights, output_weights


def examples(queries, ids, limit, stride):
    contexts, targets, observed, query_count, token_count = [], [], 0, 0, 0
    sampled = 0
    rng = random.Random(SEED + limit + stride)
    for query in queries:
        words = tokens(query)
        query_count += 1
        token_count += len(words)
        encoded = [ids.get(word, 0) for word in words]
        for i in range(1, len(encoded)):
            if not encoded[i] or not encoded[i-1]:
                continue
            observed += 1
            if observed % stride:
                continue
            context = encoded[max(0, i-3):i]
            sampled += 1
            item = [0] * (3-len(context)) + context
            if len(targets) < limit:
                contexts.append(item)
                targets.append(encoded[i])
            else:
                replacement = rng.randrange(sampled)
                if replacement < limit:
                    contexts[replacement] = item
                    targets[replacement] = encoded[i]
    return np.asarray(contexts, dtype='int32'), np.asarray(targets, dtype='int32'), query_count, token_count


def fixture_examples(name, ids):
    data = json.loads((FIXTURES / name).read_text())
    return examples((row['query'] for row in data), ids, 12000, 1)[:2]


def evaluate(input_weights, output_weights, contexts, targets, negatives):
    correct, loss = 0, 0.0
    for start in range(0, len(targets), 512):
        ctx = contexts[start:start+512]
        truth = targets[start:start+512]
        choices = np.column_stack((truth, negatives[start:start+512]))
        divisor = np.maximum((ctx != 0).sum(axis=1), 1)[:, None]
        vector = input_weights[ctx].sum(axis=1) / divisor
        logits = np.einsum('bd,bkd->bk', vector, output_weights[choices], optimize=True)
        correct += int((logits.argmax(axis=1) == 0).sum())
        logits -= logits.max(axis=1, keepdims=True)
        loss += float((np.log(np.exp(logits).sum(axis=1)) - logits[:, 0]).sum())
    return {'examples': len(targets), 'sampled32Accuracy': correct / len(targets),
            'sampled32Loss': loss / len(targets)}


def validation_score(human, extra, wiki, paq):
    if paq and extra:
        return sum(result['sampled32Loss'] for result in (human, extra, wiki, paq)) / 4
    human_loss = .35 * (human['sampled32Loss'] + extra['sampled32Loss']) if extra else .7 * human['sampled32Loss']
    return human_loss + .3 * wiki['sampled32Loss']


def save_model(vocab, input_weights, output_weights):
    def quantize(matrix):
        scale = float(np.max(np.abs(matrix)) / 127) or 1.0
        return scale, np.clip(np.rint(matrix / scale), -127, 127).astype('int8').tobytes()
    scale_in, encoded_in = quantize(input_weights)
    scale_out, encoded_out = quantize(output_weights)
    vocab_data = ('\n'.join(vocab) + '\n').encode()
    target = MODELS / 'glinter-neural-words.bin.gz'
    with target.open('wb') as file:
        with gzip.GzipFile(fileobj=file, mode='wb', compresslevel=6, mtime=0, filename='') as compressed:
            compressed.write(b'GLNW1' + struct.pack('<IIIff', len(vocab), DIM, len(vocab_data), scale_in, scale_out))
            compressed.write(vocab_data)
            compressed.write(encoded_in)
            compressed.write(encoded_out)
    return target.stat().st_size


def main(epochs):
    start = time.monotonic()
    old_vocab, old_input, old_output = load_model()
    if CHECKPOINT.exists():
        checkpoint = np.load(CHECKPOINT)
        vocab = checkpoint['vocab'].tolist()
        input_weights, output_weights = checkpoint['input'].copy(), checkpoint['output'].copy()
        state = json.loads(STATE.read_text())
        if (MODELS / 'glinter-paq-index.json').exists() and state.get('phase') != 'paq-v1':
            state['phase'] = 'paq-v1'
            state['phaseEpochs'] = 0
            state['bestScore'] = None
        if len(vocab) < 50000 and (MODELS / 'glinter-human-extra-index.json').exists():
            counts = Counter()
            for query in indexed_queries('human-extra'):
                counts.update(tokens(query))
            old_set = set(vocab)
            additions = [word for word, _ in counts.most_common() if word not in old_set][:50000-len(vocab)]
            rng = np.random.default_rng(SEED + 1)
            input_weights = np.vstack((input_weights, rng.normal(0, .02, (len(additions), DIM)).astype('float32')))
            output_weights = np.vstack((output_weights, rng.normal(0, .02, (len(additions), DIM)).astype('float32')))
            vocab += additions
            state['bestScore'] = None
            state['phaseEpochs'] = 0
            state['phase'] = 'human-extra-v1'
    else:
        counts = Counter()
        for query in indexed_queries('human'):
            counts.update(tokens(query))
        old_set = set(old_vocab)
        additions = [word for word, _ in counts.most_common() if word not in old_set][:10000]
        vocab = old_vocab + additions
        rng = np.random.default_rng(SEED)
        input_weights = np.vstack((old_input, rng.normal(0, .02, (len(additions), DIM)).astype('float32')))
        output_weights = np.vstack((old_output, rng.normal(0, .02, (len(additions), DIM)).astype('float32')))
        state = {'trainingRuns': 0, 'trainedEpochs': 0, 'bestScore': None, 'history': []}
    ids = {word: i for i, word in enumerate(vocab)}
    human_sources = [indexed_queries('human')]
    if (MODELS / 'glinter-human-extra-index.json').exists():
        human_sources.append(indexed_queries('human-extra'))
    from itertools import chain
    human_ctx, human_target, human_queries, human_tokens = examples(chain(*human_sources), ids, 1200000, 4)
    wiki_ctx, wiki_target, wiki_count, wiki_tokens = examples(wiki_queries(), ids, 350000, 5)
    context_parts, target_parts = [human_ctx, wiki_ctx], [human_target, wiki_target]
    paq_count = paq_tokens = 0
    if (MODELS / 'glinter-paq-index.json').exists():
        paq_ctx, paq_target, paq_count, paq_tokens = examples(indexed_queries('paq'), ids, 300000, 6)
        context_parts.append(paq_ctx)
        target_parts.append(paq_target)
    hard_count = 0
    hard_path = os.environ.get('GLINTER_HARD_EXAMPLES')
    if hard_path:
        hard_contexts, hard_targets = [], []
        seen = set()
        for line in Path(hard_path).read_text().splitlines():
            case = json.loads(line)
            prefix, final = case.get('input', ''), case.get('expected', '')
            if (prefix, final) in seen or not final.startswith(prefix):
                continue
            seen.add((prefix, final))
            complete = tokens(final)
            typed = tokens(prefix)
            position = len(typed) if prefix.endswith(' ') else len(typed) - 1
            if not 1 <= position < len(complete):
                continue
            context = [ids.get(word, 0) for word in complete[max(0, position-3):position]]
            target = ids.get(complete[position], 0)
            if not target or not any(context):
                continue
            hard_contexts.append([0] * (3-len(context)) + context)
            hard_targets.append(target)
        hard_count = len(hard_targets)
        if hard_count:
            context_parts.append(np.tile(np.asarray(hard_contexts, dtype='int32'), (12, 1)))
            target_parts.append(np.tile(np.asarray(hard_targets, dtype='int32'), 12))
    contexts = np.concatenate(context_parts)
    targets = np.concatenate(target_parts)
    val_human = fixture_examples('glinter-human-validation.json', ids)
    val_extra = fixture_examples('glinter-human-extra-validation.json', ids) if (FIXTURES / 'glinter-human-extra-validation.json').exists() else None
    val_wiki = fixture_examples('glinter-large-validation.json', ids)
    val_paq = fixture_examples('glinter-paq-validation.json', ids) if (FIXTURES / 'glinter-paq-validation.json').exists() else None
    counts = np.bincount(targets, minlength=len(vocab)).astype('float64')
    counts[0] = 0
    weights = np.maximum(counts, 1) ** .75
    weights[0] = 0
    weights /= weights.sum()
    cdf = np.cumsum(weights)
    rng = np.random.default_rng(SEED)
    neg_human = np.searchsorted(cdf, rng.random((len(val_human[1]), 31))).astype('int32')
    neg_extra = np.searchsorted(cdf, rng.random((len(val_extra[1]), 31))).astype('int32') if val_extra else None
    neg_wiki = np.searchsorted(cdf, rng.random((len(val_wiki[1]), 31))).astype('int32')
    neg_paq = np.searchsorted(cdf, rng.random((len(val_paq[1]), 31))).astype('int32') if val_paq else None
    baseline_human = evaluate(input_weights, output_weights, *val_human, neg_human)
    baseline_extra = evaluate(input_weights, output_weights, *val_extra, neg_extra) if val_extra else None
    baseline_wiki = evaluate(input_weights, output_weights, *val_wiki, neg_wiki)
    baseline_paq = evaluate(input_weights, output_weights, *val_paq, neg_paq) if val_paq else None
    baseline_score = validation_score(baseline_human, baseline_extra, baseline_wiki, baseline_paq)
    best_score = min(state['bestScore'] or float('inf'), baseline_score)
    best_input, best_output = input_weights.copy(), output_weights.copy()
    print('baseline', baseline_human, baseline_extra, baseline_wiki, baseline_paq, 'score', baseline_score, flush=True)
    for epoch in range(epochs):
        order = rng.permutation(len(targets))
        for offset in range(0, len(order), 512):
            batch = order[offset:offset+512]
            ctx = contexts[batch]
            choices = np.column_stack((targets[batch], np.searchsorted(cdf, rng.random((len(batch), 5))).astype('int32')))
            divisor = np.maximum((ctx != 0).sum(axis=1), 1)[:, None]
            vector = input_weights[ctx].sum(axis=1) / divisor
            candidate = output_weights[choices]
            logits = np.einsum('bd,bkd->bk', vector, candidate, optimize=True)
            probabilities = 1 / (1 + np.exp(-np.clip(logits, -20, 20)))
            probabilities[:, 0] -= 1
            gradient = probabilities / len(batch)
            gradient_context = np.einsum('bk,bkd->bd', gradient, candidate, optimize=True) / divisor
            gradient_output = gradient[:, :, None] * vector[:, None, :]
            rate = 3 / (1 + (state.get('phaseEpochs', state['trainedEpochs']) + epoch) * .3)
            np.add.at(output_weights, choices, -rate * gradient_output)
            np.add.at(input_weights, ctx, -rate * gradient_context[:, None, :])
            input_weights[0] = 0
        human = evaluate(input_weights, output_weights, *val_human, neg_human)
        extra = evaluate(input_weights, output_weights, *val_extra, neg_extra) if val_extra else None
        wiki = evaluate(input_weights, output_weights, *val_wiki, neg_wiki)
        paq = evaluate(input_weights, output_weights, *val_paq, neg_paq) if val_paq else None
        score = validation_score(human, extra, wiki, paq)
        accepted = (score < best_score and wiki['sampled32Loss'] < baseline_wiki['sampled32Loss'] * 1.05
                    and human['sampled32Loss'] < baseline_human['sampled32Loss'] * 1.05)
        state['history'].append({'run': state['trainingRuns'] + 1, 'epoch': epoch+1,
                                 'human': human, 'humanExtra': extra, 'wiki': wiki, 'paq': paq,
                                 'phase': state.get('phase', 'human-extra-v1'),
                                 'vocabularySize': len(vocab), 'score': score, 'accepted': accepted})
        print('epoch', epoch+1, human, wiki, paq, 'score', score, 'accepted', accepted, flush=True)
        if accepted:
            best_score = score
            best_input, best_output = input_weights.copy(), output_weights.copy()
    state.update({'trainingRuns': state['trainingRuns'] + 1, 'trainedEpochs': state['trainedEpochs'] + epochs,
                  'phaseEpochs': state.get('phaseEpochs', state['trainedEpochs']) + epochs,
                  'bestScore': best_score, 'vocabularySize': len(vocab),
                  'trainableParameters': int(best_input.size + best_output.size),
                  'trainingExamples': len(targets), 'humanTrainingQueriesRead': human_queries,
                  'humanTrainingTokensRead': human_tokens, 'wikiTrainingQueriesRead': wiki_count,
                  'wikiTrainingTokensRead': wiki_tokens,
                  'paqTrainingQueriesRead': paq_count, 'paqTrainingTokensRead': paq_tokens,
                  'hardTrainingExamples': hard_count,
                  'lastRunSeconds': round(time.monotonic() - start, 1)})
    CHECKPOINT.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(CHECKPOINT, vocab=np.asarray(vocab), input=best_input, output=best_output)
    STATE.write_text(json.dumps(state, indent=2) + '\n')
    if best_score < baseline_score:
        save_model(vocab, best_input, best_output)
    metadata_path = MODELS / 'glinter-neural-words-metadata.json'
    metadata = json.loads(metadata_path.read_text())
    if 'validation' in metadata:
        metadata['preFineTuningValidation'] = metadata.pop('validation')
    if 'test' in metadata:
        metadata['preFineTuningTest'] = metadata.pop('test')
    best_entry = min((entry for entry in state['history'] if entry['accepted'] and
                      entry.get('phase', 'human-extra-v1') == state.get('phase', 'human-extra-v1') and
                      entry.get('vocabularySize', 40000) == len(vocab)),
                     key=lambda entry: entry['score'], default=None)
    metadata.update({'architecture': 'learned 96-dimensional context and target embeddings; negative-sampling next-word ranking; continued on human searches, older queries, and PAQ questions',
                     'trainableParameters': state['trainableParameters'], 'vocabularySize': len(vocab),
                     'fineTuningRuns': state['trainingRuns'], 'fineTuningExamples': len(targets),
                     'fineTuningTokensRead': human_tokens + wiki_tokens + paq_tokens,
                     'validationHuman': best_entry['human'] if best_entry else baseline_human,
                     'validationHumanExtra': best_entry['humanExtra'] if best_entry else baseline_extra,
                     'validationWiki': best_entry['wiki'] if best_entry else baseline_wiki,
                     'validationPaq': best_entry['paq'] if best_entry else baseline_paq,
                     'checkpoint': str(CHECKPOINT.relative_to(ROOT)),
                     'bytes': (MODELS / 'glinter-neural-words.bin.gz').stat().st_size})
    metadata_path.write_text(json.dumps(metadata, indent=2) + '\n')
    print(json.dumps(state, indent=2))


if __name__ == '__main__':
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 2)
