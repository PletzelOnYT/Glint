"""Download pinned AmazonQAC files outside the repository.

Usage: python3 scripts/download-glinter-human.py /tmp/glinter-human
The training shard is about 3 GB. The official test file is never used in training.
"""
import hashlib
import sys
import urllib.request
from pathlib import Path

BASE = 'https://huggingface.co/datasets/amazon/AmazonQAC/resolve/975cbfac4623ffb054c59631e06e39d0831e47fb/'
FILES = {
    'train.parquet': ('train/part-00000-1d4931ef-16a0-4dc1-8034-ddaa3f7ddec6-c000.snappy.parquet',
                      '85ea09504cec52c80bbc84912ae0c1f3c4e274fd55581c2023b573ef6eec780a'),
    'train-2.parquet': ('train/part-00001-1d4931ef-16a0-4dc1-8034-ddaa3f7ddec6-c000.snappy.parquet',
                        'e85da4eef6e7f9dfabc51d47a417e6583d2049715508968c4c33e61488214021'),
    'test.parquet': ('test/part-00000-ba5fc3b2-05ee-452d-bf3d-84a2fd6a463a-c000.snappy.parquet',
                     '0cc23fb9d7d63e2681bddbc47d57b44774f7fc90d5da448e91aea17f0b78b3d4')
}


def hash_file(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def main(directory):
    directory.mkdir(parents=True, exist_ok=True)
    for name, (remote, expected) in FILES.items():
        target = directory / name
        if target.exists() and hash_file(target) == expected:
            print('Reusing', target)
            continue
        temporary = target.with_suffix('.download')
        request = urllib.request.Request(BASE + remote, headers={'User-Agent': 'Glinter reproducible dataset preparation'})
        with urllib.request.urlopen(request, timeout=120) as response, temporary.open('wb') as output:
            while block := response.read(1024 * 1024):
                output.write(block)
        if hash_file(temporary) != expected:
            temporary.unlink(missing_ok=True)
            raise RuntimeError(f'SHA-256 mismatch: {name}')
        temporary.replace(target)
        print('Downloaded', target, target.stat().st_size, 'bytes')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(Path(sys.argv[1]))
