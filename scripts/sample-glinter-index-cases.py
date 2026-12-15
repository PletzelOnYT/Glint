"""Sample reproducible development cases from licensed training indexes.

These are training-derived stress cases, not independent validation or test
queries. Use frozen source test fixtures for final generalization reporting.

Usage: python3 scripts/sample-glinter-index-cases.py 500000 > cases.jsonl
"""
import gzip
import hashlib
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / 'public/models'


def queries(name):
    index = json.loads((MODELS / f'glinter-{name}-index.json').read_text())['ranges']
    with (MODELS / f'glinter-{name}.bin').open('rb') as source:
        for offset, length, _ in index.values():
            source.seek(offset)
            for line in gzip.decompress(source.read(length)).decode().splitlines():
                yield line.rsplit('\t', 1)[0] if name.startswith('human') else line


def sample_source(name, limit, rng):
    sample = []
    seen = 0
    for query in queries(name):
        if not 3 <= len(query.split()) <= 18 or len(query) > 120:
            continue
        seen += 1
        if len(sample) < limit:
            sample.append(query)
        else:
            position = rng.randrange(seen)
            if position < limit:
                sample[position] = query
    return sample


def main(limit):
    rng = random.Random(260715)
    counts = [('paq', limit // 2), ('human', limit * 3 // 10),
              ('large', limit - limit // 2 - limit * 3 // 10)]
    sample = [query for name, count in counts for query in sample_source(name, count, rng)]
    # Group nearby prefixes to avoid measuring a cache miss on every case.
    # Throughput from this stream is not a normal typing-latency estimate.
    sample.sort()
    for query in sample:
        digest = hashlib.blake2b(query.encode(), digest_size=8).digest()
        target = max(2, min(len(query) - 1, int(len(query) * (.35 + digest[0] / 850))))
        if digest[1] & 1:
            spaces = [i + 1 for i, char in enumerate(query[:target + 8]) if char == ' ' and i > 1]
            if spaces:
                target = min(spaces, key=lambda item: abs(item - target))
        prefix = query[:target]
        if prefix.strip() and prefix != query:
            print(json.dumps({'input': prefix, 'expected': query}, ensure_ascii=False))


if __name__ == '__main__':
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 500000)
