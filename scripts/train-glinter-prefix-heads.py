"""Count common next words from the already licensed Glinter phrase indexes.

This is a compact statistical cold-start table, not a neural model. It stores
only continuations supported by many distinct source phrases.
"""
import gzip
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / 'public/models'
TOKEN = re.compile(r"^[a-z][a-z0-9'-]*$")
SOURCES = ('human', 'human-extra', 'paq', 'large')
LICENSE_URLS = {'CDLA-Permissive-2.0': 'https://cdla.dev/permissive-2-0',
                'CC-BY-SA-3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
                'CC-BY-SA-4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
                'CC BY-SA 4.0; GFDL where applicable; see source card':
                    'https://huggingface.co/datasets/hotchpotch/wikipedia-english-ir-simulated-search-queries'}


def queries():
    for stem in SOURCES:
        index = json.loads((MODELS / f'glinter-{stem}-index.json').read_text())
        with (MODELS / f'glinter-{stem}.bin').open('rb') as binary:
            for offset, length, _ in index['ranges'].values():
                binary.seek(offset)
                for line in gzip.decompress(binary.read(length)).decode().splitlines():
                    yield stem, line.split('\t', 1)[0] if stem.startswith('human') else line


def starts(query):
    words = query.lower().split()[:4]
    if len(words) < 2 or not all(TOKEN.fullmatch(word) for word in words[:3]):
        return ()
    return words


def write_metadata(rows, contexts, output):
    sources = []
    for stem in SOURCES:
        binary = MODELS / f'glinter-{stem}.bin'
        details = json.loads((MODELS / f'glinter-{stem}-source.json').read_text())
        sources.append({'name': stem, 'url': details['source'], 'license': details['license'],
                        'licenseUrl': LICENSE_URLS[details['license']],
                        'revision': details.get('revision') or details.get('sourceSha256'),
                        'authors': details.get('sourceAuthors'),
                        'indexSha256': hashlib.sha256(binary.read_bytes()).hexdigest()})
    metadata = {'schemaVersion': 1, 'generatedAt': datetime.now(timezone.utc).date().isoformat(),
                'license': 'CC-BY-SA-4.0', 'licenseUrl': 'https://creativecommons.org/licenses/by-sa/4.0/',
                'sourceRows': rows, 'storedContexts': contexts, 'bytes': output.stat().st_size,
                'coreContexts': len(json.loads((MODELS / 'glinter-prefix-heads-core.json').read_text())),
                'coreBytes': (MODELS / 'glinter-prefix-heads-core.json').stat().st_size,
                'changes': 'Counted first and second word transitions from filtered, deduplicated source phrases; retained frequent contexts and a strong human-query continuation; no raw sessions retained',
                'sources': sources}
    (MODELS / 'glinter-prefix-heads-source.json').write_text(json.dumps(metadata, indent=2) + '\n')


def main():
    contexts = Counter()
    rows = 0
    for _, query in queries():
        rows += 1
        words = starts(query)
        if not words:
            continue
        contexts[words[0]] += 1
        if len(words) > 2:
            contexts[' '.join(words[:2])] += 1
    eligible = {context for context, count in contexts.items() if count >= 30 and len(context) <= 36}
    transitions = defaultdict(Counter)
    human_transitions = defaultdict(Counter)
    for source, query in queries():
        words = starts(query)
        if not words:
            continue
        for size in (1, 2):
            if len(words) <= size:
                continue
            context = ' '.join(words[:size])
            next_word = words[size]
            if context in eligible and TOKEN.fullmatch(next_word) and len(next_word) <= 24:
                transitions[context][next_word] += 1
                if source.startswith('human'):
                    human_transitions[context][next_word] += 1
    heads = {}
    for context, counts in sorted(transitions.items()):
        candidates = [(word, count) for word, count in counts.items() if count >= 5]
        if len(candidates) >= 2:
            overall = [word for word, _ in sorted(candidates, key=lambda row: (-row[1], row[0]))]
            human = [word for word, count in human_transitions[context].most_common(1) if count >= 100]
            ordered = []
            for word in overall[:1] + human + overall[1:]:
                if word not in ordered:
                    ordered.append(word)
                if len(ordered) >= 10:
                    break
            heads[context + ' '] = [context + ' ' + word for word in ordered[:10]]
    output = MODELS / 'glinter-prefix-heads.json'
    output.write_text(json.dumps(heads, separators=(',', ':'), ensure_ascii=False) + '\n')
    core = {key: heads[key] for key in sorted(heads,
            key=lambda key: (-contexts[key.strip()], key))[:1000]}
    (MODELS / 'glinter-prefix-heads-core.json').write_text(
        json.dumps(core, separators=(',', ':'), ensure_ascii=False) + '\n')
    write_metadata(rows, len(heads), output)
    print(json.dumps({'sourceRows': rows, 'eligibleContexts': len(eligible),
                      'storedContexts': len(heads), 'bytes': output.stat().st_size}))


if __name__ == '__main__':
    if sys.argv[1:] == ['--metadata-only']:
        output = MODELS / 'glinter-prefix-heads.json'
        rows = sum(json.loads((MODELS / f'glinter-{stem}-index.json').read_text())['recordCount']
                   for stem in SOURCES)
        write_metadata(rows, len(json.loads(output.read_text())), output)
    else:
        main()
