# Glinter: local search autocomplete

Glinter combines saved searches and visits, a compact phrase index, word and character statistics, spelling correction, and two trained neural models. Inference runs in a Web Worker. Typed text and local history are not sent to an AI service. Choosing a search suggestion sends that search to the selected search engine.

The **9,600,000-parameter next-word model** learns 96-dimensional context and target embeddings over a 50,000-word vocabulary. It ranks candidate words during ordinary autocomplete and can assemble completions absent from the phrase index. It is a small neural ranker, **not a transformer or general language model**. The older **3,006,631-parameter character model** remains a fallback when the statistical character model cannot help. Phrase records, popularity counts, and indexes are not neural parameters.

## Runtime pipeline

1. Local searches, visits, open tabs, and internal pages can appear immediately. A 161,517-byte core of the most common completed-word prefixes loads first, and the wider 1,385,480-byte table is fetched only for less common contexts. Together they provide corpus-counted next words across 14,939 contexts derived from 8,065,344 existing source phrases; this is statistical retrieval, **not another neural model**.
2. A small phrase set and statistical models start in the worker. The large indexes load progressively; a prefix manifest directs HTTP byte-range requests to only the matching gzip partitions. Each source keeps at most eight partitions or 30,000 rows in its cache.
3. Two disjoint human-query indexes contribute popularity scores and common typed searches. The older synthetic source contributes broader topic coverage. A separate PAQ index adds broad, machine-generated questions only for question-shaped input. Popular one-to-three-character prefixes are in the first human index manifest so one-letter input works before a partition arrives.
4. The quantized neural next-word model scores ordinary candidates. A word continuation graph can form new completions when retrieval is sparse. Character prediction provides another fallback. This can combine words into a new phrase, but cannot reliably answer arbitrary questions or know current events.
5. Typo correction uses a separate vocabulary, phonetic rules, and edit distance. **The neural model does not itself correct spelling.** Existing dropdown rows are reused, and stale worker responses are discarded.
6. When full-prefix retrieval is sparse on a long query, Glinter searches its trailing two or three words, then a single trailing word under stricter context checks. It shows a related tail query with an ellipsis and a bold completion. The full query stays separate for keyboard selection and submission; the ellipsis is never searched. Tail suggestions are retrieval and lexical-context composition, scored partly by the neural word model. They are **not** proof of sentence-level understanding. Chromium's [tail match handling](https://chromium.googlesource.com/chromium/src/+/main/components/omnibox/browser/autocomplete_match.cc) informed the display/full-query separation.

Decoded search-result URLs retain a history source and clock icon. New searches use a magnifying glass. Where available, visited websites retain a cached favicon and title. Shift + Delete removes a selected saved search or history entry.

Typing keeps the address bar and New Tab search text exactly as entered. Suggestions appear only in the dropdown until a row is selected with an arrow key or clicked. First-click focus on a URL selects the entire address bar; a subsequent click or drag uses native text selection. Cmd + L and Ctrl + L select the address bar. The [Chromium omnibox view](https://chromium.googlesource.com/chromium/src/+/HEAD/chrome/browser/ui/views/omnibox/omnibox_view_views.cc) applies first-click selection on mouse release and avoids clobbering drag or double-click selections; Glint follows that interaction with a native HTML input.

Trailing spaces distinguish a finished word from an unfinished one: `how` can match longer words, while `how ` asks for a following word. Glinter no longer suppresses ordinary question stems. Pressing Right Arrow after selecting a suggestion accepts its temporary text for editing without navigating; Escape then keeps the accepted text. Continuing to type extends it. This follows Chromium's separate [temporary and user text states](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/browser/ui/omnibox/omnibox_edit_model.cc).

The server must avoid adding a second compression layer to `.gz` assets and must pass model byte-range requests through the service worker. Otherwise lazy loading or decompression can fail.

## Larger-model assessment

An [Apache-2.0 licensed 135-million-parameter SmolLM2 model](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) is a possible offline teacher for future experiments. Its model card describes English-focused general text generation, rather than search-query autocomplete, and reports training with 64 H100 GPUs. Glint's current development Codespace has two CPU cores and 15 GB of free disk space. Deploying that model, or claiming its general-language benchmark results as autocomplete quality, would be unjustified without a query-specific evaluation and a browser latency measurement. The full [395-million-sample AmazonQAC dataset](https://huggingface.co/datasets/amazon/AmazonQAC) would require about 59 GB of downloads according to the repository's earlier source audit, beyond this workspace's free disk space. This release keeps the smaller local neural ranker and uses the available public data more effectively. It does not meet the requested hundreds-of-millions-of-parameters, hundreds-of-millions-of-queries, billion-token, or broad multilingual goals.

## Training data and licenses

| Data | Use | Source and terms |
| --- | --- | --- |
| 4,257,012 filtered, distinct human queries | Retrieval and training | [AmazonQAC](https://huggingface.co/datasets/amazon/AmazonQAC), CDLA Permissive 2.0; two pinned training shards, with source hashes in [first](../public/models/glinter-human-source.json) and [second](../public/models/glinter-human-extra-source.json) metadata |
| 2,495,258 generated questions | Retrieval and training | [PAQ-L1](https://github.com/facebookresearch/PAQ#paq-qa-pairs), CC BY-SA 3.0 Unported; [source hash, counts, and filters](../public/models/glinter-paq-source.json). These are synthetic questions, not observed searches. |
| 1,313,074 distinct synthetic queries | Retrieval and training | [Hotchpotch Wikipedia simulated searches](https://huggingface.co/datasets/hotchpotch/wikipedia-english-ir-simulated-search-queries), CC BY-SA 4.0/GFDL where applicable; [metadata](../public/models/glinter-large-source.json) |
| 99,572 questions | Retrieval and training | [Google Natural Questions](https://ai.google.com/research/NaturalQuestions/download), CC BY-SA 3.0, via the [malteos mirror](https://huggingface.co/datasets/malteos/natural-questions) |
| 100,000 synthetic queries | Training only | Hotchpotch source above |
| 10,265 titles and pageview scores | Retrieval and ranking | [Wikimedia Analytics API](https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/documentation/access-policy.html), CC0 1.0 |
| 156,560 concise titles | Retrieval and training | [Simple English Wikipedia](https://dumps.wikimedia.org/simplewiki/20261201/), CC BY-SA 4.0 |
| 125,223 questions | Training only | [Stanford SQuAD 2.0](https://rajpurkar.github.io/SQuAD-explorer/), CC BY-SA 4.0 |

There are **8,328,602 distinct runtime phrases** after cross-source deduplication and **8,552,963 distinct training phrases** including training-only sources. The two human shards contain 39,554,953 rows; 4,257,012 phrases enter training and 42,988 are frozen validation phrases. The official AmazonQAC test terms are excluded from the new human training and runtime indexes; some may independently occur in older public sources. The PAQ source has 19,346 frozen validation and 19,835 independent test questions, excluded from PAQ training and retrieval. AmazonQAC is primarily US shopping data, while PAQ questions come from Wikipedia-based generation. Neither makes Glinter current on news or as knowledgeable as a major search engine. User searches are never added to the training corpus.

See [dataset preparation and checkpoint instructions](glinter-datasets.md). MS MARCO Web Search and ORCAS were not used because their published terms limit use to noncommercial research. Glinter's code retains the project's license; derived data retains each source's attribution and terms.

## Models and measurements

| Component | Learned parameters or records | Deployed size | Evaluation |
| --- | ---: | ---: | --- |
| Neural next-word ranker | **9,600,000** learned weights; 50,000-word vocabulary | 4,631,560 bytes | On 12,000 frozen positions per source, first human **50.59% / 1.932**, second human **46.55% / 2.081**, PAQ **52.44% / 1.812**, and older Wikipedia **41.43% / 2.208**, each on the same 32-choice next-word task within this training phase. Independent test results follow below. |
| Neural character fallback | 3,006,631 learned weights | 4,009,537 bytes | Independent test: 36.24% accuracy, 2.170 loss |
| Statistical character model | 5,129,761 counted sequences; **zero learned neural weights** | 9,464,268 bytes | Independent test: 64.54% next-character accuracy, 1.168 loss |
| Word continuation graph | 49,698 counted contexts; **zero learned neural weights** | 4,922,772 bytes | Not a standalone predictor; now includes observed PAQ transitions |
| Cold-start prefix table | 14,939 counted first/second-word contexts; **zero learned neural weights** | 161,517-byte core; 1,385,480-byte wider table | Delivers common next-word completions before the larger models initialize |
| Human-query index | 2,029,477 phrases; **zero learned neural weights** | 14,776,618-byte binary and 1,831,125-byte manifest | See autocomplete tests below |
| Second human-query index | 2,227,535 phrases; **zero learned neural weights** | 17,453,200-byte binary and 162,598-byte manifest | See autocomplete tests below |
| PAQ question index | 2,495,258 phrases; **zero learned neural weights** | 36,663,427-byte binary and 257,951-byte manifest | See autocomplete tests below |
| Synthetic-query index | 1,313,074 phrases; **zero learned neural weights** | 20,434,863-byte binary and 85,967-byte manifest | See autocomplete tests below |

The next-word model is int8-quantized for deployment. Its floating-point checkpoint is stored for resumed training; it is not loaded by the browser. Fourteen fine-tuning runs have tested sixteen epochs in total on this two-vCPU Codespace. Two PAQ-enhanced epochs in this update passed the frozen older-domain guardrails. Each run sampled 1.85 million word positions from human searches, earlier corpora, and PAQ questions, and read **51,485,355 word tokens** across those sources; the two new passes therefore processed roughly 103 million tokens, including repeated source material. On the identical frozen 32-choice setup, the weighted validation loss improved from **2.046 to 2.008**. The two neural models together have **12,606,631 learned weights**. Character and word prediction metrics measure different tasks.

### Autocomplete evaluation

Each 5,000-case human validation comparison uses frozen, uniformly sampled queries and checks whether a suggestion continues the typed prefix with the intended next word. The previous release was run with its original worker and model assets. These are recovery proxies, **not human relevance ratings**.

| First human validation metric | Glint 2.8.1 | Glint 2.9.0 |
| --- | ---: | ---: |
| At least one suggestion | 94.70% | **96.86%** |
| Intended next word at rank 1 | **34.22%** | 34.04% |
| Intended next word in top 5 | 53.42% | **54.56%** |
| Intended next character in top 5 | 62.06% | **63.42%** |
| Node worker mean / p95 warm response | 10.97 / 28.39 ms | **10.31 / 26.92 ms** |

On the new PAQ question validation set, 2.8.1 versus 2.9.0 nonempty coverage rose **68.62% → 81.36%**, top-five next-word recovery **28.18% → 38.52%**, and top-five next-character recovery **34.00% → 45.58%**. Warm mean / p95 response changed **10.78 / 28.84 ms → 11.61 / 30.49 ms**. The separate, untouched PAQ test set measured **81.18%** nonempty, **38.36%** top-five next-word, and **45.24%** top-five next-character recovery, with **11.42 / 30.80 ms** mean / p95 warm response. These tests sample 5,000 deterministic cases per split. The new source is synthetic and the recovery metric checks overlap with a held-out query; neither establishes human-rated relevance.

The 2.8.1 second-human validation results were **90.20%** nonempty, **45.32%** top-five next-word, and **53.92%** top-five next-character recovery. That set was not rerun for this release. Exact full-query recovery on the PAQ validation and test sets was **0.04%** and **0.08%** in the top five respectively: held-out queries are excluded from the phrase index, and Glinter remains weak at reconstructing an entire unseen question.

The separate official AmazonQAC test had **18,521 valid typed-prefix cases**. Nonempty results rose from **91.85% to 92.82%** and intended next character in the top five rose from **56.59% to 57.34%**. However, exact final-query recovery in the top five **fell from 2.41% to 2.33%**. Mean / p95 worker time rose from **6.88 / 17.68 ms** to **13.01 / 37.63 ms**. Exact recovery is difficult because final test terms are excluded from the human phrase indexes; the decline still matters. Neither metric proves that results are relevant to a person. This release does not meet the 99% useful-coverage goal or major search engines' quality.

On a larger deterministic typo validation set, 2,000 single-word errors recovered the intended word at **92.05% top-1, 96.05% top-3, and 96.90% top-5**. Among 480 two-error phrases, top-five recovery was **89.17%**; the 400 clean-word controls had a **2% false correction** rate. The committed 2.8.1 model scored identically on these accuracy measures with this harness; spelling itself has not improved in this update. Mean / p95 response changed **12.27 / 20.63 ms → 11.58 / 19.06 ms**. These rates describe that specific corpus and do not establish general spelling correction accuracy.

On the separate deterministic typo test, 500 single-word errors scored **92.6% top-1, 95.4% top-3, and 96.4% top-5**; 120 two-error phrases scored **88.3% top-5**. The clean-word control had a **1% false correction** rate. Its mean / p95 response was **21.38 / 69.77 ms**. Spelling recovery remains below the 95% top-one development goal.

The 24-prefix topic check remained **22/24** top-five hits and **0.8681** mean reciprocal rank. It found no improvement for “2026 world c” and “what is the int”. This small hand-picked set is a regression smoke test, not a broad quality benchmark. The worker streams results locally without network AI requests; selecting a search still contacts the configured search provider.

Local history can appear immediately; larger model components load progressively. The worker smoke test's cold load was **2.193 seconds** in this two-vCPU Codespace. A headless Chromium browser measurement after typing several queries reported **204.2 MiB** via `performance.measureUserAgentSpecificMemory()`, which includes the page and associated contexts, not only Glinter; the 2.8.1 browser measurement was **209.9 MB** in a different run. The new Node VM human, PAQ validation, and PAQ test benchmarks reached **1,048**, **1,008**, and **961 MiB** of process RSS respectively; they load all model files into the test process and are not browser memory. Warm latency figures above come from the worker benchmark on this Codespace and vary with CPU load. The new PAQ index is fetched only for question-shaped input and capped at eight cached partitions or 30,000 rows. In headless Chromium, the warmed worker showed PAQ questions for “why is the sky” in dark mode and suggestions in light mode; Escape and outside click closed the popup, typed text stayed unchanged, and no page errors occurred. The first cold query was still incomplete at 1.1 seconds, so a slow first suggestion remains a visible limitation.

The unchanged statistical character model's independent test result is 64.54% next-character accuracy / 1.168 loss. In the previous release, on a separate 12,000-position, 32-choice **PAQ next-word** test, the 2.8.1 neural model scored **46.558% / 2.08655** and the 2.9.0 model scored **49.775% / 1.94117**. On the older Wikipedia next-word test it moved **39.35% / 2.31986 → 39.308% / 2.28305**: lower loss but a negligible accuracy decline. These are **not** comparable with next-character metrics. The >80% next-character accuracy and <1.000 loss goals remain **unmet**. The neural model is not a general text generator. Shopping bias, uncommon topics, freshness, spelling with multiple mistakes, and complete-query relevance remain major gaps.

### 2.10.0 prefix and neural evaluation

The 2.9.0 worker rejected common question stems, including `how `, before retrieval or neural inference. The address bar also trimmed the trailing space before requesting predictions, erasing the completed-word boundary. The current worker removes that gate, keeps the boundary in its normalized lookup key, and sends corpus-counted prefix results before larger models load. This is a broad prefix rule, not a hardcoded list for `how`.

On **5,000 frozen PAQ validation questions**, taking either the first one or first two words plus a trailing space, the prior committed worker and the new worker scored:

| Short-prefix measure | 2.9.0 | 2.10.0 |
| --- | ---: | ---: |
| At least one suggestion | 38.52% | **99.88%** |
| Intended next word at rank 1 | 18.14% | **46.06%** |
| Intended next word in top 5 | 20.54% | **67.00%** |
| Intended next character in top 5 | 23.80% | **78.88%** |
| Node worker mean / p95 warm response | 2.21 / 12.28 ms | 2.52 / 14.08 ms |

The separate 5,000-question PAQ test measured **99.92%** nonempty, **46.42%** rank-one next-word, **68.56%** top-five next-word, and **79.80%** top-five next-character recovery, with **2.47 / 13.06 ms** mean / p95 warm response. These are next-word recovery and nonempty rates, **not human ratings of usefulness**. Some counted completions are only short fragments; the goal of 99% *useful* coverage has not been established.

Two more accepted PAQ-phase neural epochs reduced the frozen 32-choice weighted validation loss from **2.046 to 2.008**. On the same independent 12,000-position tests, the 2.9.0 and new next-word models scored **49.775% / 1.941 → 50.017% / 1.914** on PAQ and **39.308% / 2.283 → 39.850% / 2.262** on older Wikipedia. The parameter count and 50,000-word vocabulary did not change. This is a modest neural gain; the new prefix table accounts for the large short-input improvement.

On the older 5,000-case human-query validation set, full typed-prefix nonempty coverage changed **96.86% → 96.88%**, rank-one next-word recovery **34.04% → 33.86%**, top-five next-word **54.56% → 54.74%**, and top-five next-character **63.42% → 64.30%**. Mean / p95 warm response changed **10.31 / 26.92 ms → 9.69 / 25.18 ms**. The rank-one decline is small but real. No claim of Google-level quality follows from these tests.

On the separate 5,000-case PAQ full-prefix validation set, nonempty coverage changed **81.36% → 82.60%**, rank-one next-word recovery **27.42% → 28.76%**, and top-five next-word recovery **38.52% → 38.46%**. Mean / p95 warm response was **11.17 / 30.25 ms**. The top-five difference is a slight regression; the short-prefix gain does not solve complete-query prediction.

On a separate **5,000-case held-out older synthetic-query test**, full typed-prefix nonempty coverage changed **80.54% → 86.32%**, rank-one next-word recovery **8.30% → 8.74%**, top-five next-word **11.76% → 12.32%**, and top-five next-character **65.00% → 70.76%**. Mean / p95 warm worker response changed **9.83 / 32.48 ms → 11.90 / 41.13 ms**. This set was not used for the new prefix table, neural training, or candidate ranking decisions. Recovery is low because these complete held-out synthetic phrases do not occur in the runtime index.

The independent 500-single-error and 120-two-error spelling test did **not** improve: single-error recovery remains **92.6% top-1, 95.4% top-3, 96.4% top-5**, two-error top-five recovery **88.3%**, and clean-word false correction **1%**. Mean / p95 worker response was **20.90 / 68.65 ms**. The current neural model does not perform spelling correction; the separate fuzzy and phonetic system still does that work.

In headless Chromium, the first seven results for `how ` appeared after **323–830 ms** across measured runs on this two-core Codespace; a concurrent browser workload took **1,561 ms**. Preloading the small prefix core and sending the completed-word request without a debounce improves the path, but cold startup still misses the preferred 50 ms target. Warm worker short-prefix p95 was **13.06–14.08 ms** in the 5,000-case PAQ tests. Browser memory after typing several queries was **210,878,843 bytes** in one isolated run and **211,024,522 bytes** with concurrent browser tests, measured with `performance.measureUserAgentSpecificMemory()`; these totals include the page and associated contexts. A MutationObserver recorded **zero popup visibility changes while typing** in both runs. These measurements do not establish zero flicker on every device.
