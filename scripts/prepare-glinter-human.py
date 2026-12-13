"""Build a compact, licensed real-query index from one pinned AmazonQAC shard.

Usage: python3 scripts/prepare-glinter-human.py TRAIN.parquet TEST.parquet
The official test terms are excluded from all training and runtime artifacts.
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
MODELS = ROOT / 'public/models'
FIXTURES = ROOT / 'tests/fixtures'
REVISION = '975cbfac4623ffb054c59631e06e39d0831e47fb'
SOURCE = 'https://huggingface.co/datasets/amazon/AmazonQAC'
TARGET = 2_050_000


def normalized(raw):
    query = unicodedata.normalize('NFKC', raw or '').lower().strip()
    query = re.sub(r'\s+', ' ', query).rstrip(' ?')
    if not 4 <= len(query) <= 90 or not 1 <= len(query.split()) <= 16:
        return None
    if (sum(char.isalpha() for char in query) < len(query) * .45 or
            re.search(r'@|https?://|www\.|\d{5,}|(.)\1{4}', query)):
        return None
    if any(not (char.isalnum() or char in " &'+.,?/()-") for char in query):
        return None
    return query


def sha256(path):
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def main(train, test):
    if not train.is_file() or not test.is_file():
        raise SystemExit(__doc__)
    con = duckdb.connect()
    con.execute("SET memory_limit='4GB'")
    con.execute('SET threads=2')
    con.execute("SET temp_directory='/tmp/duckdb-glinter-human'")
    official_test = {normalized(row[0]) for row in con.execute(
        'SELECT final_search_term FROM read_parquet(?)', [str(test)]).fetchall()}
    official_test.discard(None)
    existing = set().union(*(json.loads((MODELS / f'{name}.json').read_text()) for name in
                             ('queries', 'topics', 'simple-topics', 'simulated', 'squad-queries')))
    existing.update(row['query'] for row in json.loads((FIXTURES / 'glinter-large-validation.json').read_text()))
    existing.update(row['query'] for row in json.loads((FIXTURES / 'glinter-large-test.json').read_text()))
    selected = {}
    rejected = Counter()
    cursor = con.execute('''SELECT lower(trim(regexp_replace(final_search_term, '\\s+', ' ', 'g'))) AS query,
                           max(popularity) AS popularity FROM read_parquet(?)
                           WHERE length(final_search_term) BETWEEN 4 AND 100
                           GROUP BY 1 HAVING max(popularity) >= 10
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
        raise SystemExit('Insufficient eligible real queries')
    validation, training = {}, {}
    for query, popularity in selected.items():
        bucket = int(hashlib.sha256(('glinter-human-v1:' + query).encode()).hexdigest()[:8], 16) % 100
        (validation if bucket == 0 else training)[query] = popularity
    validation_path = FIXTURES / 'glinter-human-validation.json'
    validation_rows = [{'query': query, 'popularity': popularity} for query, popularity in sorted(validation.items())]
    if validation_path.exists() and json.loads(validation_path.read_text()) != validation_rows:
        raise SystemExit('Frozen human-query validation set differs; refusing to overwrite')
    if not validation_path.exists():
        validation_path.write_text(json.dumps(validation_rows, separators=(',', ':'), ensure_ascii=False) + '\n')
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
    binary_path = MODELS / 'glinter-human.bin'
    index = {}
    with binary_path.open('wb') as output:
        for prefix, values in sorted(groups.items()):
            lines = '\n'.join(f'{query}\t{training[query]}' for query in sorted(values)) + '\n'
            chunk = gzip.compress(lines.encode(), compresslevel=6, mtime=0)
            offset = output.tell()
            output.write(chunk)
            index[prefix] = [offset, len(chunk), len(values)]
    heads = {}
    for query, popularity in training.items():
        for length in (1, 2, 3):
            if len(query) < length:
                continue
            head = heads.setdefault(query[:length], [])
            if len(head) < 8:
                head.append([query, popularity])
    index_path = MODELS / 'glinter-human-index.json'
    index_path.write_text(json.dumps({'schemaVersion': 1, 'recordCount': len(training),
        'file': '/models/glinter-human.bin', 'ranges': index, 'heads': heads},
        separators=(',', ':'), ensure_ascii=False) + '\n')
    metadata = {'schemaVersion': 1, 'collectedAt': datetime.now(timezone.utc).date().isoformat(),
        'source': SOURCE, 'revision': REVISION, 'license': 'CDLA-Permissive-2.0',
        'trainingShardSha256': sha256(train), 'officialTestSha256': sha256(test),
        'selection': 'one training shard; popularity >=10; normalized and PII-pattern filtered; official test terms excluded',
        'selectedQueries': len(selected), 'trainingQueries': len(training), 'validationQueries': len(validation),
        'officialTestTermsExcluded': len(official_test), 'rejected': dict(rejected),
        'prefixGroups': len(groups), 'headPrefixes': len(heads),
        'binaryBytes': binary_path.stat().st_size, 'indexBytes': index_path.stat().st_size}
    (MODELS / 'glinter-human-source.json').write_text(json.dumps(metadata, indent=2) + '\n')
    print(json.dumps(metadata, indent=2))


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]))
