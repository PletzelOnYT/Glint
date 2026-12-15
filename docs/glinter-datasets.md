# Glinter datasets and continuous training

## Sources and permissions

The primary new source is [AmazonQAC](https://huggingface.co/datasets/amazon/AmazonQAC), a published dataset of anonymized, human-typed Amazon search sessions under **CDLA Permissive 2.0**. Its card states that personal information was filtered and that terms occurred in at least four different sessions. It is still **shopping-focused US data**, not a general web-search log. Glinter uses two pinned training shards with **39,554,953 session rows**, never distributes session IDs or timestamps, and applies further format and personal-data-pattern filters. The official 20,000-row test file is separate; its 16,635 distinct final terms are excluded from the new human training indexes, though some terms may independently appear in older public corpora. Source revisions, SHA-256 hashes, and counts are in the [first](../public/models/glinter-human-source.json) and [second](../public/models/glinter-human-extra-source.json) source metadata files.

The shards yielded **4,257,012 distinct training phrases** and **42,988 frozen validation phrases** after popularity, privacy, normalization, cross-source deduplication, and test exclusions. The second shard adds 2,227,535 training phrases from a lower popularity threshold; the first index and its validation set remain frozen. A separate [Hotchpotch Wikipedia-derived synthetic query set](https://huggingface.co/datasets/hotchpotch/wikipedia-english-ir-simulated-search-queries) contributes 1,313,074 runtime phrases under CC BY-SA 4.0/GFDL where applicable. Its source hashes and disjoint validation/test splits are in [synthetic source metadata](../public/models/glinter-large-source.json). Older Natural Questions, SQuAD, and Wikimedia sources remain attributed in the [model documentation](search-suggestions-model.md). No user's local history or typed text is training data.

The [PAQ-L1 question-answer corpus](https://github.com/facebookresearch/PAQ#paq-qa-pairs) supplements the shopping searches with broad questions generated from Wikipedia passages and filtered by PAQ's answer-consistency model. Credit goes to [Patrick Lewis and coauthors](https://github.com/facebookresearch/PAQ#citing). Its bundled data license is [**CC BY-SA 3.0 Unported**](https://creativecommons.org/licenses/by-sa/3.0/), which also applies to Glinter's derived PAQ question index; the Glinter preparation script is original project code, not copied PAQ code. From 14,143,704 source rows, Glinter retained **4,993,892 distinct question phrases** after format screening, stable hash sampling, and overlap removal, an increase of 2,498,634 phrases. The derived question index changes the source by retaining only question text, normalizing, sampling, deduplicating, and prefix-partitioning it. Another **19,346 validation** and **19,835 independent test** questions remain frozen in their original hash buckets and excluded from the PAQ runtime index and training. The source SHA-256, selection rules, attribution, and file sizes are in [PAQ metadata](../public/models/glinter-paq-source.json). PAQ questions are **synthetically generated**, not human search logs, and some contain awkward wording or false premises; they supplement rather than replace human searches.

MS MARCO Web Search and ORCAS were reviewed but not incorporated because the published data terms are limited to non-commercial research. AmazonQAC provides real typing patterns, but it does not make Glinter current on news, medicine, programming, or other non-shopping topics. Wikipedia data supplements topic coverage rather than serving as the new primary source.

## Reproduce the artifacts

Python 3, about 7 GB of temporary download space, and the training-only requirements are needed. The running Node app does not install Python packages. Checkpoints are in `training/checkpoints` and are committed so later runs can resume.

```bash
python3 -m pip install -r scripts/requirements-glinter.txt
python3 scripts/download-glinter-human.py /tmp/glinter-human
python3 scripts/prepare-glinter-human.py /tmp/glinter-human/train.parquet /tmp/glinter-human/test.parquet
python3 scripts/prepare-glinter-human-extra.py /tmp/glinter-human/train-2.parquet /tmp/glinter-human/test.parquet
curl -L --fail https://dl.fbaipublicfiles.com/paq/v1/PAQ_L1.tar.gz -o /tmp/PAQ_L1.tar.gz
python3 scripts/prepare-glinter-paq.py /tmp/PAQ_L1.tar.gz
python3 scripts/train-glinter-prefix-heads.py
OPENBLAS_NUM_THREADS=2 python3 scripts/finetune-glinter-neural-words.py 2
python3 scripts/train-glinter-bridge.py
node scripts/benchmark-glinter-large.mjs --human
node scripts/benchmark-glinter-large.mjs --human-extra
node scripts/benchmark-glinter-large.mjs --paq
node scripts/benchmark-glinter-large.mjs
```

The expanded PAQ training selection uses fixed hash buckets 2–41. Buckets 0 and 1 preserve the earlier validation and independent test sets. To run a reproducible large development stress test without using held-out phrases, sample prefixes from the PAQ, human-query, and older synthetic training indexes in a 50:30:20 mix, then stream them through the worker:

```bash
python3 scripts/sample-glinter-index-cases.py 500000 \
  | node scripts/evaluate-glinter-jsonl.mjs --limit=500000
```

The sampler groups nearby phrases so the stress pass reuses worker partition caches instead of repeatedly decompressing unrelated prefixes. Its latency is a grouped-throughput measurement; use the randomized frozen fixtures and an actual browser for user-facing response times.

The preparation scripts pin source hashes and check frozen validation fixtures. They write range-addressable, per-prefix gzip indexes rather than shipping raw sessions or the PAQ archive. The prefix-head training script counts first and second word transitions across the existing human, PAQ, and older synthetic indexes; it retains only contexts and continuations with repeated evidence and adds one sufficiently frequent human-query candidate near the top. The 1,000 most frequent contexts are in a small core file so common prefixes do not wait for the wider table. These files contain no learned neural weights or user data. [Prefix-table attribution and source hashes](../public/models/glinter-prefix-heads-source.json) identify the four inputs and their licenses; the derived table is shared under CC BY-SA 4.0. The neural script resumes the best float checkpoint, trains with human searches, older queries, and PAQ questions, evaluates frozen validation splits after each epoch, and retains only an improved candidate that stays within the old-domain loss guardrails. Its state file records runs, epochs, trainable parameters, token counts, accepted/rejected epochs, and validation metrics. The deployed weights are quantized int8. Train the continuation graph **after** fine-tuning because graph entries are limited to the current neural vocabulary.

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

The large query indexes map adaptive prefixes to `[byte offset, byte length, row count]` in concatenated gzip streams. The worker fetches only the needed HTTP byte ranges and retains at most eight partitions or 30,000 rows from each source. The PAQ index is queried only for question-shaped input. Human phrases include a source popularity score; session IDs and timestamps are discarded. Neural scoring runs locally in a Web Worker. Neither inference nor the training pipeline sends user keystrokes or browsing history to an external service.

To refresh public data later, review permissions and privacy again, pin new source revisions, make **new** validation and test fixtures, and compare against the old frozen sets before publishing. Do not overwrite old held-out fixtures or use a test result to choose a checkpoint.

## Current training pass

The 2.11.0 development pass resumed the 9.6-million-parameter next-word model for two additional epochs on the existing pinned human-query, PAQ, and older synthetic sources. Each epoch read 51,485,355 source word tokens, including repeated material, and sampled 1.85 million word positions for optimization. No new unique query dataset was added in this pass. The frozen, equally weighted 32-choice validation loss improved from 2.00825 to 1.98722. The model remains a three-word-context neural ranker; additional epochs do not give it general sentence understanding or knowledge of current events. The earlier 8,552,963 distinct training phrases and 8,328,602 distinct runtime phrases remain the source counts. The full AmazonQAC download and billion-token teacher training remain beyond this Codespace's available storage and CPU; increasing parameter count without a demonstrated suggestion gain was deferred.

Optional Wikipedia topic retrieval is a **runtime API lookup**, not training data. It is off by default. Only the current query is sent when enabled and local results are sparse; browsing history and saved searches remain local. The worker uses a delay, aborts stale requests, caches results in memory, limits session requests, and respects server backoff. Article titles are labeled Wikipedia in the dropdown. This does not scan arbitrary websites or create a general retrieval-augmented generation model. See [Wikimedia API access and rate-limit guidance](https://www.mediawiki.org/wiki/Wikimedia_APIs/Access_policy) for the service's current requirements.

## 2.14.0 expanded-data pass

The pinned PAQ-L1 archive was reprocessed with training hash buckets 2–41 instead of 2–21. This added **2,498,634 distinct questions** to the runtime and training index while keeping the frozen validation and test buckets unchanged. The PAQ byte-range index grew from **36,663,427 to 70,535,005 bytes**. The counted prefix table was rebuilt from 10,563,978 indexed rows and now holds 15,352 contexts. This adds coverage but also retains the source's synthetic-question bias and noisy wording.

Two separate one-epoch fine-tuning runs sampled 1,850,000 word positions per epoch from the pinned training sources. Both passed the frozen weighted validation-loss and old-domain guardrails, so their best float checkpoint and quantized browser weights were saved. The model remains a 9,600,000-parameter, 50,000-word, three-word-context embedding ranker. The validation score changed from **1.98611 to 1.96513**. Independent PAQ 32-choice next-word accuracy/loss changed from **50.408% / 1.90636 to 50.725% / 1.89018**; on the separate older synthetic test it changed from **40.117% / 2.25608 to 40.125% / 2.23299**. These are modest improvements on sampled next-word choices, not measures of complete-query relevance. The deployed quantized file grew from 4,649,676 to 4,683,876 bytes.

The reproducible 500,000-case development stress sample mixes training-index PAQ questions, human shopping searches, and older synthetic queries. Because it comes from training indexes, its exact-match recovery is **not an independent generalization result**. Frozen validation and test fixtures remain separate. The training hardware was the two-vCPU Codespace with about 8 GiB RAM and no dedicated GPU; a large transformer or full billion-token training run was outside its compute and disk budget. This pass did not add a larger neural architecture or a general web crawler.

The full 500,000-case real-worker pass was attempted with one process and then two concurrent processes. Neither completed within the available CPU and memory budget. A uniformly spaced 20,000-case subset from the same fixed file completed with no worker errors or duplicate suggestion lists; its metrics are in the [model documentation](search-suggestions-model.md). This limit affects evaluation throughput, not the number of queries in the deployed index. Do not present the sampled stress result as a full 500,000-case evaluation or as a held-out test.
