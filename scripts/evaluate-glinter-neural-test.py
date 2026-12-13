"""Final, independent 32-choice next-word evaluation of deployed neural weights.

Usage: OPENBLAS_NUM_THREADS=2 python3 scripts/evaluate-glinter-neural-test.py AMAZON_TEST.parquet
Do not use these results to choose a checkpoint or tune hyperparameters.
"""
import importlib.util
import json
import sys
from pathlib import Path

import duckdb
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('glinter_finetune', ROOT / 'scripts/finetune-glinter-neural-words.py')
trainer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(trainer)


def main(test_path):
    vocab, input_weights, output_weights = trainer.load_model()
    ids = {word: index for index, word in enumerate(vocab)}
    human_contexts, human_targets, _, _ = trainer.examples(trainer.indexed_queries('human'), ids, 850000, 4)
    wiki_contexts, wiki_targets, _, _ = trainer.examples(trainer.wiki_queries(), ids, 350000, 5)
    frequencies = np.bincount(np.concatenate((human_targets, wiki_targets)), minlength=len(vocab)).astype('float64')
    frequencies[0] = 0
    weights = np.maximum(frequencies, 1) ** .75
    weights[0] = 0
    weights /= weights.sum()
    cdf = np.cumsum(weights)
    connection = duckdb.connect()
    cursor = connection.execute('SELECT final_search_term FROM read_parquet(?)', [str(test_path)])
    human_test = trainer.examples(((row[0] or '') for batch in iter(lambda: cursor.fetchmany(1000), [])
                                   for row in batch), ids, 12000, 1)[:2]
    wiki_rows = json.loads((ROOT / 'tests/fixtures/glinter-large-test.json').read_text())
    wiki_test = trainer.examples((row['query'] for row in wiki_rows), ids, 12000, 1)[:2]
    rng = np.random.default_rng(98701)
    results = {}
    for name, (contexts, targets) in [('humanOfficialTest', human_test), ('wikiIndependentTest', wiki_test)]:
        negatives = np.searchsorted(cdf, rng.random((len(targets), 31))).astype('int32')
        results[name] = trainer.evaluate(input_weights, output_weights, contexts, targets, negatives)
    print(json.dumps({'modelParameters': int(input_weights.size + output_weights.size),
                      'vocabularySize': len(vocab), 'negativeSampling': 'training-target-frequency^0.75, fixed seed 98701',
                      'metrics': results}, indent=2))


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(Path(sys.argv[1]))
