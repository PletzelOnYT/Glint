"""Build observed one-word continuations for neural candidate generation.

These are corpus counts, not trainable neural parameters. The neural model
scores the candidates in context before they are displayed.
"""
import gzip
import json
import re
import argparse
import struct
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / 'public/models'
TOKEN = re.compile(r"[a-z0-9]+(?:'[a-z]+)?")
continuations = defaultdict(Counter)
parser = argparse.ArgumentParser()
parser.add_argument('--titles', type=Path, help='English Wikipedia namespace-0 title dump')
args = parser.parse_args()
neural_path = MODELS / 'glinter-neural-words.bin.gz'
neural_bytes = gzip.decompress(neural_path.read_bytes())
vocabulary_bytes = struct.unpack_from('<I', neural_bytes, 13)[0]
neural_vocabulary = set(neural_bytes[25:25 + vocabulary_bytes].decode().splitlines())


def queries():
    for name in ('queries', 'simulated', 'squad-queries', 'topics', 'simple-topics'):
        yield from json.loads((MODELS / f'{name}.json').read_text())
    index = json.loads((MODELS / 'glinter-large-index.json').read_text())['ranges']
    with (MODELS / 'glinter-large.bin').open('rb') as source:
        for offset, length, _ in index.values():
            source.seek(offset)
            yield from gzip.decompress(source.read(length)).decode().splitlines()
    human_index = json.loads((MODELS / 'glinter-human-index.json').read_text())['ranges']
    with (MODELS / 'glinter-human.bin').open('rb') as source:
        for offset, length, _ in human_index.values():
            source.seek(offset)
            for line in gzip.decompress(source.read(length)).decode().splitlines():
                yield line.rsplit('\t', 1)[0]
    extra_index_path = MODELS / 'glinter-human-extra-index.json'
    if extra_index_path.exists():
        extra_index = json.loads(extra_index_path.read_text())['ranges']
        with (MODELS / 'glinter-human-extra.bin').open('rb') as source:
            for offset, length, _ in extra_index.values():
                source.seek(offset)
                for line in gzip.decompress(source.read(length)).decode().splitlines():
                    yield line.rsplit('\t', 1)[0]
    paq_index_path = MODELS / 'glinter-paq-index.json'
    if paq_index_path.exists():
        paq_index = json.loads(paq_index_path.read_text())['ranges']
        with (MODELS / 'glinter-paq.bin').open('rb') as source:
            for offset, length, _ in paq_index.values():
                source.seek(offset)
                yield from gzip.decompress(source.read(length)).decode().splitlines()


for query in queries():
    words = TOKEN.findall(query.lower())[:18]
    for left, right in zip(words, words[1:]):
        continuations[left][right] += 1

# Wikipedia titles supply short entity relationships, not standalone
# suggestions. Only strengthen contexts already observed in query data.
if args.titles:
    observed = set(continuations)
    with gzip.open(args.titles, 'rt', errors='replace') as titles:
        for title in titles:
            if '(' in title or ':' in title or ',' in title:
                continue
            words = TOKEN.findall(title.replace('_', ' ').lower())
            if len(words) != 2 or words[0] not in observed or len(words[1]) < 3:
                continue
            continuations[words[0]][words[1]] += 4

result = {}
for word, counts in continuations.items():
    if word not in neural_vocabulary or sum(counts.values()) < 3:
        continue
    eligible = [(right, count) for right, count in counts.items() if right in neural_vocabulary]
    if eligible:
        result[word] = sorted(eligible, key=lambda item: (-item[1], item[0]))[:32]
output = MODELS / 'glinter-bridge.json.gz'
with output.open('wb') as file:
    with gzip.GzipFile(fileobj=file, mode='wb', compresslevel=6, mtime=0, filename='') as compressed:
        compressed.write((json.dumps(result, separators=(',', ':')) + '\n').encode())
print(json.dumps({'contexts':len(result), 'bytes':output.stat().st_size,
                  'gaming':result.get('gaming', [])[:12], 'sky':result.get('sky', [])[:12]}))
