"""Build a second, disjoint AmazonQAC prefix index from the next pinned shard.

Usage: python3 scripts/prepare-glinter-human-extra.py TRAIN_2.parquet TEST.parquet
Existing validation and official test terms are never added to the index.
"""
import gzip
import hashlib
import json
import runpy
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / 'public/models'
FIXTURES = ROOT / 'tests/fixtures'
BASE = runpy.run_path(str(ROOT / 'scripts/prepare-glinter-human.py'))
normalized, sha256 = BASE['normalized'], BASE['sha256']
TARGET = 2_250_000


def indexed_queries(stem):
    index = json.loads((MODELS / f'glinter-{stem}-index.json').read_text())['ranges']
    with (MODELS / f'glinter-{stem}.bin').open('rb') as source:
        for offset, length, _ in index.values():
            source.seek(offset)
            for line in gzip.decompress(source.read(length)).decode().splitlines():
                yield line.rsplit('\t', 1)[0] if stem.startswith('human') else line


def main(train, test):
    if not train.is_file() or not test.is_file():
        raise SystemExit(__doc__)
    con = duckdb.connect()
    con.execute("SET memory_limit='4GB'")
    con.execute('SET threads=2')
    con.execute("SET temp_directory='/tmp/duckdb-glinter-human-extra'")
    official_test = {normalized(row[0]) for row in con.execute(
        'SELECT final_search_term FROM read_parquet(?)', [str(test)]).fetchall()}
    official_test.discard(None)
    existing = set(indexed_queries('human'))
    existing.update(indexed_queries('large'))
    for name in ('queries', 'topics', 'simple-topics', 'simulated', 'squad-queries'):
        existing.update(json.loads((MODELS / f'{name}.json').read_text()))
    for name in ('glinter-human-validation', 'glinter-large-validation', 'glinter-large-test'):
        existing.update(row['query'] for row in json.loads((FIXTURES / f'{name}.json').read_text()))
    print('existing phrases', len(existing), flush=True)
    selected, rejected = {}, Counter()
    cursor = con.execute('''SELECT lower(trim(regexp_replace(final_search_term, '\\s+', ' ', 'g'))) AS query,
                           max(popularity) AS popularity FROM read_parquet(?)
                           WHERE length(final_search_term) BETWEEN 4 AND 100
                           GROUP BY 1 HAVING max(popularity) >= 5
                           ORDER BY popularity DESC, query''', [str(train)])
    while len(selected) < TARGET:
        batch = cursor.fetchmany(20000)
        if not batch:
            break
        for raw, popularity in batch:
            query = normalized(raw)
            if not query:
                rejected['format_or_pii'] += 1
            elif query in official_test:
                rejected['official_test'] += 1
            elif query in existing:
                rejected['existing'] += 1
            else:
                selected.setdefault(query, int(popularity))
            if len(selected) >= TARGET:
                break
    if len(selected) < 1_000_000:
        raise SystemExit('Insufficient eligible queries in second shard')
    validation, training = {}, {}
    for query, popularity in selected.items():
        bucket = int(hashlib.sha256(('glinter-human-extra-v1:' + query).encode()).hexdigest()[:8], 16) % 100
        (validation if bucket == 0 else training)[query] = popularity
    fixture_path = FIXTURES / 'glinter-human-extra-validation.json'
    rows = [{'query': query, 'popularity': score} for query, score in sorted(validation.items())]
    if fixture_path.exists() and json.loads(fixture_path.read_text()) != rows:
        raise SystemExit('Frozen extra validation differs; refusing to overwrite')
    if not fixture_path.exists():
        fixture_path.write_text(json.dumps(rows, separators=(',', ':'), ensure_ascii=False) + '\n')
    groups = {}

    def partition(prefix, values):
        if len(values) <= 5000 or len(prefix) >= 14:
            groups[prefix] = values
            return
        children = {}
        for query in values:
            children.setdefault(query[len(prefix):len(prefix) + 1], []).append(query)
        for char, child in children.items():
            partition(prefix + char, child)

    roots = {}
    for query in training:
        roots.setdefault(query[:2], []).append(query)
    for prefix, values in roots.items():
        partition(prefix, values)
    output_path = MODELS / 'glinter-human-extra.bin'
    ranges = {}
    with output_path.open('wb') as output:
        for prefix, values in sorted(groups.items()):
            lines = '\n'.join(f'{query}\t{training[query]}' for query in sorted(values)) + '\n'
            chunk = gzip.compress(lines.encode(), compresslevel=6, mtime=0)
            offset = output.tell()
            output.write(chunk)
            ranges[prefix] = [offset, len(chunk), len(values)]
    index_path = MODELS / 'glinter-human-extra-index.json'
    index_path.write_text(json.dumps({'schemaVersion': 1, 'recordCount': len(training),
        'file': '/models/glinter-human-extra.bin', 'ranges': ranges},
        separators=(',', ':'), ensure_ascii=False) + '\n')
    metadata = {'schemaVersion': 1, 'collectedAt': datetime.now(timezone.utc).date().isoformat(),
        'source': 'https://huggingface.co/datasets/amazon/AmazonQAC',
        'revision': '975cbfac4623ffb054c59631e06e39d0831e47fb',
        'license': 'CDLA-Permissive-2.0', 'trainingShardSha256': sha256(train),
        'officialTestSha256': sha256(test), 'selection': 'second shard; popularity >=5; normalized and PII-pattern filtered; previous corpora, frozen validation and official test terms excluded',
        'selectedQueries': len(selected), 'trainingQueries': len(training),
        'validationQueries': len(validation), 'officialTestTermsExcluded': len(official_test),
        'rejected': dict(rejected), 'prefixGroups': len(groups),
        'binaryBytes': output_path.stat().st_size, 'indexBytes': index_path.stat().st_size}
    (MODELS / 'glinter-human-extra-source.json').write_text(json.dumps(metadata, indent=2) + '\n')
    print(json.dumps(metadata, indent=2), flush=True)


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]))
