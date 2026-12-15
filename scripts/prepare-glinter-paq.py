"""Build a disjoint, range-loaded question index from Meta's PAQ-L1 archive.

Usage: python3 scripts/prepare-glinter-paq.py /path/to/PAQ_L1.tar.gz
The source archive is not shipped. PAQ validation and test buckets are never
included in the runtime index or neural training.
"""
import gzip
import hashlib
import json
import re
import sys
import tarfile
import unicodedata
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / 'public/models'
FIXTURES = ROOT / 'tests/fixtures'
SOURCE = 'https://dl.fbaipublicfiles.com/paq/v1/PAQ_L1.tar.gz'
ARCHIVE_SHA256 = '5ff856feb3c1eca84f942b4fe82afc44d80357bdbc541a88de7adac413072ca0'
TRAIN_BUCKET_END = 42
START = re.compile(r'^(?:who|what|when|where|why|how|which|can|could|does|do|did|is|are|was|were|should|would|will)\b')
VALID = re.compile(r"[a-z0-9 ,.'?&()/-]+\Z")


def normalize(raw):
    query = unicodedata.normalize('NFKC', raw or '').lower().strip()
    query = re.sub(r'\s+', ' ', query).rstrip(' ?.!,')
    words = query.split()
    if not 12 <= len(query) <= 110 or not 3 <= len(words) <= 18 or not START.match(query):
        return None
    if not VALID.fullmatch(query) or re.search(r'@|https?://|www\.|\d{5,}|(.)\1{4}', query):
        return None
    if sum(c.isalpha() for c in query) < len(query) * .6:
        return None
    if len(set(words)) < len(words) - 3:
        return None
    return query


def indexed_queries(stem):
    index = json.loads((MODELS / f'glinter-{stem}-index.json').read_text())['ranges']
    with (MODELS / f'glinter-{stem}.bin').open('rb') as source:
        for offset, length, _ in index.values():
            source.seek(offset)
            for line in gzip.decompress(source.read(length)).decode().splitlines():
                yield line.rsplit('\t', 1)[0] if stem.startswith('human') else line


def partition(prefix, values, groups):
    if len(values) <= 5000 or len(prefix) >= 40:
        groups[prefix] = values
        return
    children = {}
    for query in values:
        children.setdefault(query[len(prefix):len(prefix) + 1], []).append(query)
    for char, child in children.items():
        partition(prefix + char, child, groups)


def main(archive):
    if not archive.is_file():
        raise SystemExit(__doc__)
    existing = set()
    for stem in ('large', 'human', 'human-extra'):
        existing.update(indexed_queries(stem))
    for name in ('queries', 'topics', 'simple-topics', 'simulated', 'squad-queries'):
        existing.update(json.loads((MODELS / f'{name}.json').read_text()))
    frozen = set(json.loads((FIXTURES / 'glinter-exclusions.json').read_text())['queryHashes'])
    for name in ('glinter-large-validation', 'glinter-large-test',
                 'glinter-human-validation', 'glinter-human-extra-validation'):
        frozen.update(hashlib.sha256(row['query'].encode()).hexdigest()
                      for row in json.loads((FIXTURES / f'{name}.json').read_text()))
    selected, validation, test = set(), set(), set()
    rejected = Counter()
    source_hash = hashlib.sha256()
    with archive.open('rb') as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b''):
            source_hash.update(chunk)
    if source_hash.hexdigest() != ARCHIVE_SHA256:
        raise SystemExit('PAQ archive SHA-256 differs from the pinned source')
    with tarfile.open(archive, 'r:gz') as source:
        member = source.extractfile('PAQ_L1/PAQ_L1.filtered.jsonl')
        if member is None:
            raise SystemExit('PAQ question file missing')
        for number, line in enumerate(member, 1):
            try:
                query = normalize(json.loads(line).get('question'))
            except (ValueError, TypeError):
                query = None
            if not query:
                rejected['format'] += 1
                continue
            digest = hashlib.sha256(query.encode()).digest()
            if digest.hex() in frozen:
                rejected['old_frozen'] += 1
                continue
            bucket = int.from_bytes(hashlib.sha256(b'glinter-paq-v1:' + digest).digest()[:4], 'big') % 100
            if bucket == 0:
                if digest[0] < 40:
                    validation.add(query)
                continue
            if bucket == 1:
                if digest[0] < 40:
                    test.add(query)
                continue
            if bucket >= TRAIN_BUCKET_END:
                continue
            if query in existing:
                rejected['existing'] += 1
                continue
            selected.add(query)
            if number % 2000000 == 0:
                print(f'processed {number:,}; selected {len(selected):,}', flush=True)
    if len(selected) < 1_000_000 or len(validation) < 10_000 or len(test) < 10_000:
        raise SystemExit(f'Insufficient PAQ questions: {len(selected)} train, {len(validation)} val, {len(test)} test')
    write_index(selected)
    binary = MODELS / 'glinter-paq.bin'
    index = MODELS / 'glinter-paq-index.json'
    ranges = json.loads(index.read_text())['ranges']
    for split, values in (('validation', validation), ('test', test)):
        path = FIXTURES / f'glinter-paq-{split}.json'
        rows = [{'query': text} for text in sorted(values)]
        if path.exists() and json.loads(path.read_text()) != rows:
            raise SystemExit(f'Frozen {split} differs; refusing to overwrite')
        if not path.exists():
            path.write_text(json.dumps(rows, separators=(',', ':')) + '\n')
    metadata = {'schemaVersion': 1, 'collectedAt': datetime.now(timezone.utc).date().isoformat(),
        'source': SOURCE, 'sourceAuthors': 'Patrick Lewis, Yuxiang Wu, Linqing Liu, Pasquale Minervini, Heinrich Küttler, Aleksandra Piktus, Pontus Stenetorp, and Sebastian Riedel',
        'license': 'CC-BY-SA-3.0', 'licenseUrl': 'https://creativecommons.org/licenses/by-sa/3.0/',
        'changes': 'Only question text retained; normalized, format-screened, hash-sampled, deduplicated, and prefix-partitioned for autocomplete',
        'sourceSha256': source_hash.hexdigest(),
        'sourceRows': number, 'selection': f'filtered English question forms; fixed hash buckets 0/1 reserved for validation/test, buckets 2-{TRAIN_BUCKET_END - 1} for training; old frozen cases and existing phrases excluded',
        'trainingQueries': len(selected), 'validationQueries': len(validation), 'testQueries': len(test),
        'rejected': dict(rejected), 'prefixGroups': len(ranges),
        'binaryBytes': binary.stat().st_size, 'indexBytes': index.stat().st_size}
    (MODELS / 'glinter-paq-source.json').write_text(json.dumps(metadata, indent=2) + '\n')
    print(json.dumps(metadata, indent=2), flush=True)


def write_index(selected):
    groups = {}
    roots = {}
    for query in selected:
        roots.setdefault(query[:2], []).append(query)
    for prefix, values in roots.items():
        partition(prefix, values, groups)
    binary = MODELS / 'glinter-paq.bin'
    ranges = {}
    with binary.open('wb') as output:
        for prefix, values in sorted(groups.items()):
            chunk = gzip.compress(('\n'.join(sorted(values)) + '\n').encode(), compresslevel=6, mtime=0)
            offset = output.tell()
            output.write(chunk)
            ranges[prefix] = [offset, len(chunk), len(values)]
    index = MODELS / 'glinter-paq-index.json'
    index.write_text(json.dumps({'schemaVersion': 1, 'recordCount': len(selected),
        'file': '/models/glinter-paq.bin', 'ranges': ranges}, separators=(',', ':')) + '\n')


def repartition():
    selected = set(indexed_queries('paq'))
    write_index(selected)
    metadata_path = MODELS / 'glinter-paq-source.json'
    metadata = json.loads(metadata_path.read_text())
    metadata['prefixGroups'] = len(json.loads((MODELS / 'glinter-paq-index.json').read_text())['ranges'])
    metadata['binaryBytes'] = (MODELS / 'glinter-paq.bin').stat().st_size
    metadata['indexBytes'] = (MODELS / 'glinter-paq-index.json').stat().st_size
    metadata_path.write_text(json.dumps(metadata, indent=2) + '\n')
    print(json.dumps(metadata, indent=2), flush=True)


if __name__ == '__main__':
    if len(sys.argv) == 2 and sys.argv[1] == '--repartition':
        repartition()
    else:
        main(Path(sys.argv[1]))
