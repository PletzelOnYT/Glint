"""Stream real typed-prefix cases from AmazonQAC as JSONL.

Usage: python3 scripts/stream-glinter-human-evaluation.py test FILE.parquet [LIMIT]
       python3 scripts/stream-glinter-human-evaluation.py train FILE.parquet [LIMIT]
       python3 scripts/stream-glinter-human-evaluation.py train-extra FILE.parquet [LIMIT]
The test file is for final evaluation only; never use its rows for training.
"""
import json
import sys
import gzip
from pathlib import Path

import duckdb


def main(split, path, limit):
    con = duckdb.connect()
    con.execute('SET threads=2')
    eligible = None
    if split == 'test':
        cursor = con.execute('SELECT prefix, final_search_term FROM read_parquet(?)', [path])
    elif split in ('train', 'train-extra'):
        models = Path(__file__).resolve().parents[1] / 'public/models'
        stem = 'glinter-human-extra' if split == 'train-extra' else 'glinter-human'
        index = json.loads((models / f'{stem}-index.json').read_text())['ranges']
        eligible = set()
        with (models / f'{stem}.bin').open('rb') as source:
            for offset, length, _ in index.values():
                source.seek(offset)
                eligible.update(line.rsplit('\t', 1)[0] for line in
                                gzip.decompress(source.read(length)).decode().splitlines())
        cursor = con.execute('SELECT prefixes, final_search_term FROM read_parquet(?)', [path])
    else:
        raise SystemExit(__doc__)
    emitted = 0
    while batch := cursor.fetchmany(10000):
        for raw_prefix, raw_final in batch:
            final = (raw_final or '').lower().strip()
            if eligible is not None and final not in eligible:
                continue
            if split != 'test':
                prefixes = raw_prefix or []
                if not prefixes:
                    continue
                target_length = len(final) * .55
                raw_prefix = min(prefixes, key=lambda item: abs(len(item or '') - target_length))
            prefix = (raw_prefix or '').lower()
            if not 2 <= len(prefix) <= 120 or not 3 <= len(final) <= 120:
                continue
            print(json.dumps({'input': prefix, 'expected': final}, ensure_ascii=False))
            emitted += 1
            if limit and emitted >= limit:
                return


if __name__ == '__main__':
    if len(sys.argv) not in (3, 4):
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) == 4 else 0)
