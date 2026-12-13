"""Build a licensed, prefix-partitioned query corpus from clean direct Parquet rows.

Usage: python3 scripts/prepare-glinter-large.py SHARD.parquet [SHARD.parquet ...]
The input shards come from hotchpotch/wikipedia-english-ir-simulated-search-queries.
Evaluation queries are frozen by hash before any model training and never shipped.
"""
import gzip
import hashlib
import json
import re
import sys
import unicodedata
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parents[1]
MODEL_DIR = ROOT / 'public/models'
FIXTURE_DIR = ROOT / 'tests/fixtures'
REVISION = 'b697bec9cf01849cde3282da3e51f00bcceeab61'
SOURCE = 'https://huggingface.co/datasets/hotchpotch/wikipedia-english-ir-simulated-search-queries'
VALID = re.compile(r"[a-z0-9 ,.?':()&+/-]+\Z")


def normalized(value):
    value = unicodedata.normalize('NFKC', value or '').lower().strip()
    value = re.sub(r'\s+', ' ', value)
    if not 8 <= len(value) <= 100 or not VALID.fullmatch(value):
        return None
    if not 2 <= len(value.split()) <= 18 or sum(c.isalpha() for c in value) < len(value) * .48:
        return None
    if value.count('?') > 1 or re.search(r'(.)\1{4}', value):
        return None
    return value.rstrip(' ?')


def file_hash(path):
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def main(paths):
    if not paths or any(not path.is_file() for path in paths):
        raise SystemExit(__doc__)
    existing = set().union(*(json.loads((MODEL_DIR / f'{name}.json').read_text())
                             for name in ('queries', 'topics', 'simple-topics')))
    frozen = set(json.loads((FIXTURE_DIR / 'glinter-exclusions.json').read_text())['queryHashes'])
    con = duckdb.connect()
    source_files = [str(path.resolve()) for path in paths]
    rows = con.execute('''SELECT query, title_section FROM read_parquet(?)
                          WHERE mode = 0 AND clean_or_noisy = 0 AND length(query) BETWEEN 8 AND 110''',
                       [source_files]).fetchall()
    records = {}
    rejected = Counter()
    for raw, title in rows:
        query = normalized(raw)
        if not query:
            rejected['format'] += 1
            continue
        if query in existing:
            rejected['existing'] += 1
            continue
        digest = hashlib.sha256(query.encode()).hexdigest()
        if digest in frozen:
            rejected['frozen_old'] += 1
            continue
        records.setdefault(query, title or '')
    del rows

    # Freeze independent, unseen queries by a stable hash, never by shuffle order.
    validation, test, training = [], [], []
    for query, title in sorted(records.items()):
        bucket = int(hashlib.sha256(('glinter-large-v1:' + query).encode()).hexdigest()[:8], 16) % 100
        if bucket == 0:
            validation.append({'query': query, 'topic': title})
        elif bucket == 1:
            test.append({'query': query, 'topic': title})
        else:
            training.append(query)
    if len(training) < 1_000_000 or len(validation) < 5_000 or len(test) < 5_000:
        raise SystemExit(f'Not enough clean data: {len(training)} train, {len(validation)} val, {len(test)} test')
    FIXTURE_DIR.mkdir(parents=True, exist_ok=True)
    for split, data in (('validation', validation), ('test', test)):
        target = FIXTURE_DIR / f'glinter-large-{split}.json'
        if target.exists():
            old = json.loads(target.read_text())
            if old != data:
                raise SystemExit(f'Frozen {split} fixture differs; refusing to overwrite {target}')
        else:
            target.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False) + '\n')

    # Split dense prefixes further. A broad question prefix must not load
    # hundreds of thousands of JavaScript strings on every keystroke.
    data_path = MODEL_DIR / 'glinter-large.bin'
    index_path = MODEL_DIR / 'glinter-large-index.json'
    groups = {}

    def partition(prefix, values):
        if len(values) <= 6000 or len(prefix) >= 12:
            groups[prefix] = values
            return
        children = {}
        for value in values:
            children.setdefault(value[len(prefix):len(prefix) + 1], []).append(value)
        for character, child in children.items():
            partition(prefix + character, child)

    roots = {}
    for query in training:
        roots.setdefault(query[:2], []).append(query)
    for prefix, values in roots.items():
        partition(prefix, values)
    index = {}
    with data_path.open('wb') as output:
        for prefix, values in sorted(groups.items()):
            raw = ('\n'.join(values) + '\n').encode()
            chunk = gzip.compress(raw, compresslevel=6, mtime=0)
            offset = output.tell()
            output.write(chunk)
            index[prefix] = [offset, len(chunk), len(values)]
    index_path.write_text(json.dumps({'schemaVersion': 1, 'minimumPrefixLength': 2,
        'recordCount': len(training), 'file': '/models/glinter-large.bin', 'ranges': index},
        separators=(',', ':'), ensure_ascii=False) + '\n')
    metadata = {
        'schemaVersion': 1, 'collectedAt': datetime.now(timezone.utc).date().isoformat(),
        'source': SOURCE, 'revision': REVISION,
        'license': 'CC BY-SA 4.0; GFDL where applicable; see source card',
        'selection': 'mode=direct, clean_or_noisy=clean, normalized format and length filters; exact duplicates removed',
        'inputShards': [{'name': path.name, 'sha256': file_hash(path)} for path in paths],
        'sourceRowsSelected': len(records),
        'trainingQueries': len(training), 'validationQueries': len(validation), 'testQueries': len(test),
        'rejected': dict(rejected), 'prefixGroups': len(groups), 'binaryBytes': data_path.stat().st_size,
        'indexBytes': index_path.stat().st_size
    }
    (MODEL_DIR / 'glinter-large-source.json').write_text(json.dumps(metadata, indent=2) + '\n')
    print(json.dumps(metadata, indent=2))


if __name__ == '__main__':
    main([Path(arg) for arg in sys.argv[1:]])
