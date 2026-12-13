# Glinter dataset and training pipeline

The shipped large query set comes from the [Hotchpotch Wikipedia simulated search query dataset](https://huggingface.co/datasets/hotchpotch/wikipedia-english-ir-simulated-search-queries). Its published card lists CC BY-SA 4.0 and GFDL where applicable. These are synthetic Wikipedia-derived queries, not private search logs. The pinned revision, input shard hashes, collection date, filtering counts, and partition counts are recorded in [`glinter-large-source.json`](../public/models/glinter-large-source.json). The older source list and license attributions are in the [model documentation](search-suggestions-model.md).

Four published Parquet shards were downloaded. Only clean, direct-query rows were considered. Preparation normalizes Unicode and whitespace, limits length and character set, removes exact duplicates and existing runtime phrases, and excludes hashes in the older frozen evaluation fixture. A stable SHA-256 split keeps 1% of the eligible new phrases for validation and 1% for a separate test set **before training**. The test set must remain untouched while tuning. The new source produced 1,313,074 training phrases, 13,365 validation phrases, and 13,184 test phrases.

## Rebuild from the pinned source

Python 3 and about 2 GB of temporary download space are needed. The Node app does not depend on these Python packages.

```bash
python3 -m pip install -r scripts/requirements-glinter.txt
python3 scripts/download-glinter-large.py /tmp/glinter-source
python3 scripts/prepare-glinter-large.py /tmp/glinter-source/*.parquet
OPENBLAS_NUM_THREADS=2 python3 scripts/train-glinter-neural-words.py
python3 scripts/train-glinter-bridge.py
node scripts/benchmark-glinter-large.mjs
node scripts/benchmark-glinter-large.mjs --test
```

The preparation script checks the frozen evaluation fixtures and refuses to overwrite them with different contents. The download script pins the dataset revision and validates the Parquet magic bytes; the preparation metadata records exact SHA-256 hashes. Rebuilds of the same source use deterministic normalization, splitting, partitioning, and gzip timestamps. The neural trainer records its seed, architecture, sample count, epoch count, duration, validation metrics, and test metrics in [`glinter-neural-words-metadata.json`](../public/models/glinter-neural-words-metadata.json). Train the neural model before the continuation graph: graph entries are limited to its vocabulary. The test metrics are for final reporting, not model selection.

To incorporate a newer source release, review its license and provenance, pin a new revision in the downloader and preparation script, and create **new** evaluation fixtures without replacing the existing test set. Rebuild the artifacts and compare against the unchanged old fixture before publishing. The runtime reader needs no changes when the indexed binary format stays at schema version 1. Do not use personal search histories or data with research-only redistribution terms. MS MARCO was considered but excluded because its public terms limit use to non-commercial research.

## Runtime layout

`glinter-large-index.json` maps an adaptive prefix to `[byte offset, byte length, row count]` inside `glinter-large.bin`. Each byte range is a separate gzip stream of newline-delimited phrases. The browser fetches only the needed range and keeps a small LRU cache. This lets a 1.3-million-phrase source be served from a 20.4 MB binary without parsing it all into memory. The 2.6 MB compressed bridge graph stores observed next-word counts; those counts are statistical evidence, not trained parameters. The 2.8 MB neural word model stores two quantized 30,000-by-96 embedding matrices, totaling 5,760,000 trained parameters.

The corpus remains a weak proxy for real search demand. Synthetic questions can be too niche and do not reflect fresh products, events, or local trends. More phrases alone will not solve those gaps; future datasets should be evaluated for real search relevance and legal reuse before integration.
