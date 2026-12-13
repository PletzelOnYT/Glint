# Glinter datasets and continuous training

## Sources and permissions

The primary new source is [AmazonQAC](https://huggingface.co/datasets/amazon/AmazonQAC), a published dataset of anonymized, human-typed Amazon search sessions under **CDLA Permissive 2.0**. Its card states that personal information was filtered and that terms occurred in at least four different sessions. It is still **shopping-focused US data**, not a general web-search log. Glinter uses two pinned training shards with **39,554,953 session rows**, never distributes session IDs or timestamps, and applies further format and personal-data-pattern filters. The official 20,000-row test file is separate; its 16,635 distinct final terms are excluded from the new human training indexes, though some terms may independently appear in older public corpora. Source revisions, SHA-256 hashes, and counts are in the [first](../public/models/glinter-human-source.json) and [second](../public/models/glinter-human-extra-source.json) source metadata files.

The shards yielded **4,257,012 distinct training phrases** and **42,988 frozen validation phrases** after popularity, privacy, normalization, cross-source deduplication, and test exclusions. The second shard adds 2,227,535 training phrases from a lower popularity threshold; the first index and its validation set remain frozen. A separate [Hotchpotch Wikipedia-derived synthetic query set](https://huggingface.co/datasets/hotchpotch/wikipedia-english-ir-simulated-search-queries) contributes 1,313,074 runtime phrases under CC BY-SA 4.0/GFDL where applicable. Its source hashes and disjoint validation/test splits are in [synthetic source metadata](../public/models/glinter-large-source.json). Older Natural Questions, SQuAD, and Wikimedia sources remain attributed in the [model documentation](search-suggestions-model.md). No user's local history or typed text is training data.

MS MARCO Web Search and ORCAS were reviewed but not incorporated because the published data terms are limited to non-commercial research. AmazonQAC provides real typing patterns, but it does not make Glinter current on news, medicine, programming, or other non-shopping topics. Wikipedia data supplements topic coverage rather than serving as the new primary source.

## Reproduce the artifacts

Python 3, about 7 GB of temporary download space, and the training-only requirements are needed. The running Node app does not install Python packages. Checkpoints are in `training/checkpoints` and are committed so later runs can resume.

```bash
python3 -m pip install -r scripts/requirements-glinter.txt
python3 scripts/download-glinter-human.py /tmp/glinter-human
python3 scripts/prepare-glinter-human.py /tmp/glinter-human/train.parquet /tmp/glinter-human/test.parquet
python3 scripts/prepare-glinter-human-extra.py /tmp/glinter-human/train-2.parquet /tmp/glinter-human/test.parquet
OPENBLAS_NUM_THREADS=2 python3 scripts/finetune-glinter-neural-words.py 2
python3 scripts/train-glinter-bridge.py
node scripts/benchmark-glinter-large.mjs --human
node scripts/benchmark-glinter-large.mjs --human-extra
node scripts/benchmark-glinter-large.mjs
```

The preparation script pins source revision and checks frozen validation fixtures. It writes a range-addressable, per-prefix gzip index rather than shipping raw session data. The neural script resumes the best float checkpoint, trains with both human and older queries, evaluates the same two frozen validation splits after each epoch, and retains only an improved candidate. Its state file records runs, epochs, trainable parameters, token counts, accepted/rejected epochs, and validation metrics. The deployed weights are quantized int8. Train the continuation graph **after** fine-tuning because graph entries are limited to the current neural vocabulary.

For targeted development failures, use **training-index queries only**:

```bash
python3 scripts/stream-glinter-human-evaluation.py train /tmp/glinter-human/train.parquet 20000 \
  | node scripts/evaluate-glinter-jsonl.mjs --failure-report=/tmp/glinter-dev-failures.jsonl
GLINTER_HARD_EXAMPLES=/tmp/glinter-dev-failures.jsonl \
  OPENBLAS_NUM_THREADS=2 python3 scripts/finetune-glinter-neural-words.py 1
```

For the second shard, use `train-extra` with `train-2.parquet` and a different failure-report path. The script checks membership in the second training index, so its frozen validation phrases and official test terms are not used as targeted examples.

The stream script filters development cases to terms in the training index, which excludes both frozen validation and official test terms. The benchmark categorizes empty results, wrong next characters, wrong next words, and duplicates. Reviewing those categories can guide source selection and training weights. Keep the validation and test fixtures out of targeted training. The official test is for **final reporting after checkpoint selection**:

```bash
python3 scripts/stream-glinter-human-evaluation.py test /tmp/glinter-human/test.parquet \
  | node scripts/evaluate-glinter-jsonl.mjs
```

The streaming evaluator stores aggregate counts and a bounded latency sample, so it can process millions of rows if time and CPU allow. A full 395-million-session AmazonQAC pass would require roughly 59 GB of source downloads and far more CPU time than this two-vCPU Codespace provides. Tests on a small held-out split are not substitutes for broad human relevance judgments.

## Runtime storage

Both query indexes map adaptive prefixes to `[byte offset, byte length, row count]` in concatenated gzip streams. The worker fetches only the needed HTTP byte ranges and retains at most eight partitions or 30,000 rows from each source. Human phrases include a source popularity score; session IDs and timestamps are discarded. Neural scoring runs locally in a Web Worker. Neither inference nor the training pipeline sends user keystrokes or browsing history to an external service.

To refresh public data later, review permissions and privacy again, pin new source revisions, make **new** validation and test fixtures, and compare against the old frozen sets before publishing. Do not overwrite old held-out fixtures or use a test result to choose a checkpoint.
