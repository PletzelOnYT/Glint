"""Train a compact neural next-word model on licensed query phrases.

The model is a 96-dimensional learned context embedding and learned target
embedding trained with negative sampling. It is not a transformer or a full
language model. Validation and test queries are excluded from training.
Requires NumPy. Set OPENBLAS_NUM_THREADS=2 for this CPU training pipeline.
"""
import gzip
import json
import os
import random
import re
import struct
import time
from collections import Counter
from pathlib import Path

os.environ.setdefault('OPENBLAS_NUM_THREADS', '2')
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / 'public/models'
FIXTURES = ROOT / 'tests/fixtures'
SEED = 2506
DIM = 96
VOCAB_SIZE = 30000
MAX_EXAMPLES = 1500000
TOKEN = re.compile(r"[a-z0-9]+(?:'[a-z]+)?")


def large_queries():
    index = json.loads((MODELS / 'glinter-large-index.json').read_text())['ranges']
    with (MODELS / 'glinter-large.bin').open('rb') as source:
        for offset, length, _ in index.values():
            source.seek(offset)
            yield from gzip.decompress(source.read(length)).decode().splitlines()


def training_queries():
    for name in ('queries', 'simulated', 'squad-queries', 'topics', 'simple-topics'):
        yield from json.loads((MODELS / f'{name}.json').read_text())
    yield from large_queries()


def tokenize(query):
    return TOKEN.findall(query.lower())[:18]


def examples_from(queries, ids, limit=None):
    examples = []
    seen = 0
    for query in queries:
        tokens = [ids.get(word, 0) for word in tokenize(query)]
        for i in range(1, len(tokens)):
            if tokens[i] and tokens[i - 1]:
                seen += 1
                if seen % 4:
                    continue
                examples.append((tokens[max(0, i - 3):i], tokens[i]))
                if limit and len(examples) >= limit:
                    return examples
    return examples


start = time.monotonic()
counts = Counter()
for query in training_queries():
    counts.update(tokenize(query))
vocab = ['<pad>'] + [word for word, _ in counts.most_common(VOCAB_SIZE - 1)]
ids = {word: i for i, word in enumerate(vocab)}
print(f'vocabulary {len(vocab)}, counted in {time.monotonic()-start:.1f}s', flush=True)
samples = examples_from(training_queries(), ids)
rng = np.random.default_rng(SEED)
rng.shuffle(samples)
samples = samples[:MAX_EXAMPLES]
contexts = np.zeros((len(samples), 3), dtype=np.int32)
targets = np.zeros(len(samples), dtype=np.int32)
for i, (context, target) in enumerate(samples):
    contexts[i, -len(context):] = context
    targets[i] = target
del samples
weights = np.array([max(1, counts[word]) ** .75 for word in vocab[1:]], dtype=np.float64)
weights /= weights.sum()
negative_cdf = np.cumsum(weights)
del weights
input_weights = rng.normal(0, .04, (len(vocab), DIM)).astype('float32')
output_weights = rng.normal(0, .04, (len(vocab), DIM)).astype('float32')
input_weights[0] = 0
output_weights[0] = 0


def sigmoid(x):
    return 1 / (1 + np.exp(-np.clip(x, -20, 20)))


for epoch in range(4):
    order = rng.permutation(len(targets))
    loss_sum = 0
    for batch_start in range(0, len(order), 512):
        batch = order[batch_start:batch_start + 512]
        ctx_ids = contexts[batch]
        positive = targets[batch]
        negative = np.searchsorted(negative_cdf, rng.random((len(batch), 5))).astype('int32') + 1
        candidate_ids = np.column_stack((positive, negative))
        divisor = np.maximum((ctx_ids != 0).sum(axis=1), 1)[:, None]
        context_vector = input_weights[ctx_ids].sum(axis=1) / divisor
        candidate_vectors = output_weights[candidate_ids]
        logits = np.einsum('bd,bkd->bk', context_vector, candidate_vectors, optimize=True)
        probabilities = sigmoid(logits)
        labels = np.zeros_like(probabilities)
        labels[:, 0] = 1
        loss_sum += float((-labels * np.log(probabilities + 1e-8) -
                           (1-labels) * np.log(1-probabilities + 1e-8)).sum())
        grad = (probabilities - labels) / len(batch)
        grad_context = np.einsum('bk,bkd->bd', grad, candidate_vectors, optimize=True) / divisor
        grad_output = grad[:, :, None] * context_vector[:, None, :]
        rate = 8 / (1 + epoch * .5)
        np.add.at(output_weights, candidate_ids, -rate * grad_output)
        np.add.at(input_weights, ctx_ids, -rate * grad_context[:, None, :])
        input_weights[0] = 0
    print(f'epoch {epoch+1}: sampled train loss {loss_sum/(len(targets)*6):.4f}; elapsed {time.monotonic()-start:.1f}s', flush=True)


def evaluate(split):
    source = json.loads((FIXTURES / f'glinter-large-{split}.json').read_text())
    data = examples_from((row['query'] for row in source), ids, 12000)
    eval_rng = np.random.default_rng(SEED + (1 if split == 'validation' else 2))
    correct = 0
    losses = []
    for context, target in data:
        vector = input_weights[context].sum(axis=0) / len(context)
        negative = np.searchsorted(negative_cdf, eval_rng.random(31)).astype('int32') + 1
        choices = np.concatenate(([target], negative))
        logits = output_weights[choices] @ vector
        logits -= logits.max()
        probs = np.exp(logits)
        probs /= probs.sum()
        correct += int(logits.argmax() == 0)
        losses.append(-np.log(max(probs[0], 1e-12)))
    return {'examples': len(data), 'sampled32Accuracy': correct / len(data),
            'sampled32Loss': float(np.mean(losses))}


validation = evaluate('validation')
test = evaluate('test')
print('validation', validation, 'test', test, flush=True)


def quantize(matrix):
    scale = float(np.max(np.abs(matrix)) / 127) or 1.0
    return scale, np.clip(np.rint(matrix / scale), -127, 127).astype('int8').tobytes()


in_scale, in_data = quantize(input_weights)
out_scale, out_data = quantize(output_weights)
vocab_data = ('\n'.join(vocab) + '\n').encode()
output = MODELS / 'glinter-neural-words.bin.gz'
with output.open('wb') as file:
    with gzip.GzipFile(fileobj=file, mode='wb', compresslevel=6, mtime=0, filename='') as compressed:
        compressed.write(b'GLNW1' + struct.pack('<IIIff', len(vocab), DIM, len(vocab_data), in_scale, out_scale))
        compressed.write(vocab_data)
        compressed.write(in_data)
        compressed.write(out_data)
metadata = {'name': 'Glinter neural words', 'architecture': 'learned 96-dimensional context and target embeddings; negative-sampling next-word ranking',
            'trainableParameters': int(input_weights.size + output_weights.size),
            'vocabularySize': len(vocab), 'contextWords': 3, 'trainingExamples': len(targets),
            'epochs': 4, 'seed': SEED, 'negativeSamples': 5,
            'trainingSeconds': round(time.monotonic()-start, 1),
            'validation': validation, 'test': test, 'bytes': output.stat().st_size}
(MODELS / 'glinter-neural-words-metadata.json').write_text(json.dumps(metadata, indent=2) + '\n')
print(json.dumps(metadata, indent=2))
