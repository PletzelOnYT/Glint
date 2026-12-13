"""Build a compact word continuation and spelling model from attributed queries."""
import hashlib
import gzip
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NAMES = ('queries', 'topics', 'simulated', 'simple-topics', 'squad-queries')
QUESTION_NAMES = ('queries', 'simulated', 'squad-queries')
EXCLUSIONS = set(json.loads((ROOT / 'tests/fixtures/glinter-exclusions.json').read_text())['queryHashes'])
rows = sorted(set().union(*(json.loads((ROOT / f'public/models/{name}.json').read_text())
                            for name in NAMES)))
training = [query for query in rows if hashlib.sha256(query.encode()).hexdigest() not in EXCLUSIONS]
question_rows = sorted(set().union(*(json.loads((ROOT / f'public/models/{name}.json').read_text())
                                    for name in QUESTION_NAMES)))
questions = [query for query in question_rows if hashlib.sha256(query.encode()).hexdigest() not in EXCLUSIONS]
words = Counter()
continuations = defaultdict(Counter)
for query in training:
    tokens = re.findall(r"[a-z0-9]+(?:'[a-z]+)?", query)
    if not 2 <= len(tokens) <= 20:
        continue
    words.update(tokens)
for query in questions:
    tokens = re.findall(r"[a-z0-9]+(?:'[a-z]+)?", query)
    if not 2 <= len(tokens) <= 20:
        continue
    for index, word in enumerate(tokens):
        if index:
            continuations[tokens[index - 1]][word] += 1
        if index >= 2:
            continuations[tokens[index - 2] + ' ' + tokens[index - 1]][word] += 1
        if index >= 3:
            continuations[' '.join(tokens[index - 3:index])][word] += 1

# Keep broad vocabulary for error correction, and frequent contexts for fast generation.
vocabulary = {word: count for word, count in words.items() if count >= 2 and 2 <= len(word) <= 24}
next_words = {}
for context, counts in continuations.items():
    if sum(counts.values()) < (8 if ' ' in context else 2):
        continue
    ranked = sorted(counts.items(), key=lambda item: (-item[1], -words[item[0]], item[0]))[:16]
    next_words[context] = ranked

eligible_suffix_contexts = {context for context, counts in continuations.items()
                            if ' ' in context and sum(counts.values()) >= 20}
suffixes = defaultdict(Counter)
end_words = {'a', 'an', 'the', 'of', 'to', 'in', 'on', 'for', 'with', 'and', 'or', 'by', 'from', 'at'}
for query in questions:
    tokens = re.findall(r"[a-z0-9]+(?:'[a-z]+)?", query)
    for index in range(2, len(tokens)):
        for order in (2, 3):
            if index < order:
                continue
            context = ' '.join(tokens[index - order:index])
            if context not in eligible_suffix_contexts:
                continue
            for size in (2, 3, 4):
                if index + size <= len(tokens) and tokens[index + size - 1] not in end_words:
                    suffixes[context][' '.join(tokens[index:index + size])] += 1
ranked_suffixes = {context: sorted(counts.items(), key=lambda item:
                                  (-item[1], len(item[0]), item[0]))[:24]
                   for context, counts in suffixes.items()}

output = ROOT / 'public/models/glinter-words.json.gz'
data = (json.dumps({'schemaVersion': 1, 'trainingQueries': len(training),
                    'questionQueries': len(questions),
                    'vocabulary': vocabulary, 'next': next_words,
                    'suffixes': ranked_suffixes}, separators=(',', ':')) + '\n').encode()
with output.open('wb') as file:
    with gzip.GzipFile(fileobj=file, mode='wb', compresslevel=6, mtime=0, filename='') as compressed:
        compressed.write(data)
print(json.dumps({'trainingQueries': len(training), 'vocabulary': len(vocabulary),
                  'contexts': len(next_words), 'suffixContexts': len(ranked_suffixes),
                  'bytes': output.stat().st_size}))
