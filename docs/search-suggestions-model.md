# Glinter: local search autocomplete

Glinter combines saved searches and visits, a compact phrase index, word and character statistics, spelling correction, and two trained neural models. Inference runs in a Web Worker. Typed text and local history are not sent to an AI service. Choosing a search suggestion sends that search to the selected search engine.

The **9,600,000-parameter next-word model** learns 96-dimensional context and target embeddings over a 50,000-word vocabulary. It ranks candidate words during ordinary autocomplete and can assemble completions absent from the phrase index. It is a small neural ranker, **not a transformer or general language model**. The older **3,006,631-parameter character model** remains a fallback when the statistical character model cannot help. Phrase records, popularity counts, and indexes are not neural parameters.

## Runtime pipeline

1. Local searches, visits, open tabs, and internal pages can appear immediately.
2. A small phrase set and statistical models start in the worker. The large indexes load progressively; a prefix manifest directs HTTP byte-range requests to only the matching gzip partitions. Each source keeps at most eight partitions or 30,000 rows in its cache.
3. Two disjoint human-query indexes contribute popularity scores and common typed searches. The older synthetic source contributes broader topic coverage. A separate PAQ index adds broad, machine-generated questions only for question-shaped input. Popular one-to-three-character prefixes are in the first human index manifest so one-letter input works before a partition arrives.
4. The quantized neural next-word model scores ordinary candidates. A word continuation graph can form new completions when retrieval is sparse. Character prediction provides another fallback. This can combine words into a new phrase, but cannot reliably answer arbitrary questions or know current events.
5. Typo correction uses a separate vocabulary, phonetic rules, and edit distance. **The neural model does not itself correct spelling.** Existing dropdown rows are reused, and stale worker responses are discarded.
6. When full-prefix retrieval is sparse on a long query, Glinter searches its trailing two or three words, then a single trailing word under stricter context checks. It shows a related tail query with an ellipsis and a bold completion. The full query stays separate for keyboard selection and submission; the ellipsis is never searched. Tail suggestions are retrieval and lexical-context composition, scored partly by the neural word model. They are **not** proof of sentence-level understanding. Chromium's [tail match handling](https://chromium.googlesource.com/chromium/src/+/main/components/omnibox/browser/autocomplete_match.cc) informed the display/full-query separation.

Decoded search-result URLs retain a history source and clock icon. New searches use a magnifying glass. Where available, visited websites retain a cached favicon and title. Shift + Delete removes a selected saved search or history entry.

Typing keeps the address bar and New Tab search text exactly as entered. Suggestions appear only in the dropdown until a row is selected with an arrow key or clicked. First-click focus on a URL selects the entire address bar; a subsequent click or drag uses native text selection. Cmd + L and Ctrl + L select the address bar. The [Chromium omnibox view](https://chromium.googlesource.com/chromium/src/+/HEAD/chrome/browser/ui/views/omnibox/omnibox_view_views.cc) applies first-click selection on mouse release and avoids clobbering drag or double-click selections; Glint follows that interaction with a native HTML input.

The server must avoid adding a second compression layer to `.gz` assets and must pass model byte-range requests through the service worker. Otherwise lazy loading or decompression can fail.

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
| Neural next-word ranker | **9,600,000** learned weights; 50,000-word vocabulary | 4,594,504 bytes | On 12,000 frozen positions per source, first human **49.43% / 1.989**, second human **45.30% / 2.132**, PAQ **51.94% / 1.837**, and older Wikipedia **40.89% / 2.224**, each on the same 32-choice next-word task within this training phase. Independent test results follow below. |
| Neural character fallback | 3,006,631 learned weights | 4,009,537 bytes | Independent test: 36.24% accuracy, 2.170 loss |
| Statistical character model | 5,129,761 counted sequences; **zero learned neural weights** | 9,464,268 bytes | Independent test: 64.54% next-character accuracy, 1.168 loss |
| Word continuation graph | 49,698 counted contexts; **zero learned neural weights** | 4,922,772 bytes | Not a standalone predictor; now includes observed PAQ transitions |
| Human-query index | 2,029,477 phrases; **zero learned neural weights** | 14,776,618-byte binary and 1,831,125-byte manifest | See autocomplete tests below |
| Second human-query index | 2,227,535 phrases; **zero learned neural weights** | 17,453,200-byte binary and 162,598-byte manifest | See autocomplete tests below |
| PAQ question index | 2,495,258 phrases; **zero learned neural weights** | 36,663,427-byte binary and 257,951-byte manifest | See autocomplete tests below |
| Synthetic-query index | 1,313,074 phrases; **zero learned neural weights** | 20,434,863-byte binary and 85,967-byte manifest | See autocomplete tests below |

The next-word model is int8-quantized for deployment. Its floating-point checkpoint is stored for resumed training; it is not loaded by the browser. Twelve fine-tuning runs have tested fourteen epochs in total on this two-vCPU Codespace. Three runs in this update accepted one additional human-query epoch and two PAQ-enhanced epochs. Each PAQ run sampled 1.85 million word positions from human searches, earlier corpora, and PAQ questions; the latest pass read **51,485,355 word tokens** across those sources. On the identical frozen 32-choice PAQ-phase setup, the weighted validation loss improved from **2.139** before PAQ training to **2.046** after two accepted epochs. The previous release's validation scores used different negative samples, so comparing their raw percentages directly would be misleading. The two neural models together have **12,606,631 learned weights**. Character and word prediction metrics measure different tasks.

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

The unchanged statistical character model's independent test result is 64.54% next-character accuracy / 1.168 loss. On a separate 12,000-position, 32-choice **PAQ next-word** test, the committed 2.8.1 neural model scored **46.558% / 2.08655** and this model scored **49.775% / 1.94117**. On the older Wikipedia next-word test it moved **39.35% / 2.31986 → 39.308% / 2.28305**: lower loss but a negligible accuracy decline. These are **not** comparable with next-character metrics. The >80% next-character accuracy and <1.000 loss goals remain **unmet**. The neural model is not a general text generator. Shopping bias, uncommon topics, freshness, spelling with multiple mistakes, and complete-query relevance remain major gaps.
