"""Final independent PAQ and Wikipedia next-word test, with fixed negatives.

Usage: python3 scripts/evaluate-glinter-neural-paq.py OLD_MODEL.bin.gz NEW_MODEL.bin.gz
Do not use these independent test scores to choose checkpoints.
"""
import importlib.util
import json
import sys
from itertools import chain
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('glinter_finetune', ROOT / 'scripts/finetune-glinter-neural-words.py')
trainer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(trainer)


def main(paths):
    vocab, _, _ = trainer.load_model(paths[0])
    ids = {word: index for index, word in enumerate(vocab)}
    human = trainer.examples(chain(trainer.indexed_queries('human'), trainer.indexed_queries('human-extra')),
                             ids, 600000, 6)[1]
    wiki = trainer.examples(trainer.wiki_queries(), ids, 200000, 10)[1]
    paq = trainer.examples(trainer.indexed_queries('paq'), ids, 200000, 10)[1]
    counts = np.bincount(np.concatenate((human, wiki, paq)), minlength=len(vocab)).astype('float64')
    counts[0] = 0
    weights = np.maximum(counts, 1) ** .75
    weights[0] = 0
    weights /= weights.sum()
    cdf = np.cumsum(weights)
    cases = {}
    for name in ('glinter-paq-test', 'glinter-large-test'):
        rows = json.loads((ROOT / f'tests/fixtures/{name}.json').read_text())
        cases[name] = trainer.examples((row['query'] for row in rows), ids, 12000, 1)[:2]
    rng = np.random.default_rng(98701)
    negatives = {name: np.searchsorted(cdf, rng.random((len(targets), 31))).astype('int32')
                 for name, (_, targets) in cases.items()}
    results = {}
    for path in paths:
        other_vocab, input_weights, output_weights = trainer.load_model(path)
        if other_vocab != vocab:
            raise SystemExit('Model vocabularies differ; metrics are not comparable')
        results[Path(path).name] = {name: trainer.evaluate(input_weights, output_weights,
            contexts, targets, negatives[name]) for name, (contexts, targets) in cases.items()}
    print(json.dumps({'parameters': 2 * len(vocab) * trainer.DIM,
        'vocabulary': len(vocab), 'negativeSampling': 'fixed training-target-frequency^0.75, seed 98701',
        'metrics': results}, indent=2))


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    main(sys.argv[1:])
