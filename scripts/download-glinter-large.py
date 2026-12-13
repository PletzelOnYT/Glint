"""Download the four pinned, licensed Glinter query shards to a local directory.

Usage: python3 scripts/download-glinter-large.py /tmp/glinter-source
The downloaded Parquet source data is intentionally not committed. Review the
source card and license before changing the pinned dataset revision.
"""
import sys
import urllib.request
from pathlib import Path

REVISION = 'b697bec9cf01849cde3282da3e51f00bcceeab61'
BASE = 'https://huggingface.co/datasets/hotchpotch/wikipedia-english-ir-simulated-search-queries/resolve'


def main(directory):
    directory.mkdir(parents=True, exist_ok=True)
    for index in range(1, 5):
        name = f'train-{index:05d}-of-00045.parquet'
        destination = directory / name
        if destination.is_file() and destination.stat().st_size > 300_000_000:
            print(f'Reusing {destination}')
            continue
        url = f'{BASE}/{REVISION}/data/{name}'
        request = urllib.request.Request(url, headers={'User-Agent': 'Glinter dataset preparation (PletzelGo)'})
        temporary = destination.with_suffix('.download')
        with urllib.request.urlopen(request, timeout=60) as response, temporary.open('wb') as output:
            while chunk := response.read(1024 * 1024):
                output.write(chunk)
        with temporary.open('rb') as check:
            valid = temporary.stat().st_size >= 300_000_000 and check.read(4) == b'PAR1'
        if not valid:
            temporary.unlink(missing_ok=True)
            raise RuntimeError(f'Invalid source shard: {name}')
        temporary.replace(destination)
        print(f'Downloaded {destination} ({destination.stat().st_size} bytes)')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(Path(sys.argv[1]))
