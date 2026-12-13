# Glinter: local search autocomplete

Glinter combines saved searches and visits, a compact phrase index, word and character statistics, spelling correction, and two trained neural models. Inference runs in a Web Worker. Typed text and local history are not sent to an AI service. Choosing a search suggestion sends that search to the selected search engine.

The **9,600,000-parameter next-word model** learns 96-dimensional context and target embeddings over a 50,000-word vocabulary. It ranks candidate words during ordinary autocomplete and can assemble completions absent from the phrase index. It is a small neural ranker, **not a transformer or general language model**. The older **3,006,631-parameter character model** remains a fallback when the statistical character model cannot help. Phrase records, popularity counts, and indexes are not neural parameters.

## Runtime pipeline

1. Local searches, visits, open tabs, and internal pages can appear immediately.
2. A small phrase set and statistical models start in the worker. The large indexes load progressively; a prefix manifest directs HTTP byte-range requests to only the matching gzip partitions. Each source keeps at most eight partitions or 30,000 rows in its cache.
3. Two disjoint human-query indexes contribute popularity scores and common typed searches. The older synthetic source contributes broader topic coverage. Popular one-to-three-character prefixes are in the first human index manifest so one-letter input works before a partition arrives.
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
| 1,313,074 distinct synthetic queries | Retrieval and training | [Hotchpotch Wikipedia simulated searches](https://huggingface.co/datasets/hotchpotch/wikipedia-english-ir-simulated-search-queries), CC BY-SA 4.0/GFDL where applicable; [metadata](../public/models/glinter-large-source.json) |
| 99,572 questions | Retrieval and training | [Google Natural Questions](https://ai.google.com/research/NaturalQuestions/download), CC BY-SA 3.0, via the [malteos mirror](https://huggingface.co/datasets/malteos/natural-questions) |
| 100,000 synthetic queries | Training only | Hotchpotch source above |
| 10,265 titles and pageview scores | Retrieval and ranking | [Wikimedia Analytics API](https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/documentation/access-policy.html), CC0 1.0 |
| 156,560 concise titles | Retrieval and training | [Simple English Wikipedia](https://dumps.wikimedia.org/simplewiki/20261201/), CC BY-SA 4.0 |
| 125,223 questions | Training only | [Stanford SQuAD 2.0](https://rajpurkar.github.io/SQuAD-explorer/), CC BY-SA 4.0 |

There are **5,833,344 distinct runtime phrases** after cross-source deduplication and **6,057,705 distinct training phrases** including training-only sources. The two human shards contain 39,554,953 rows; 4,257,012 phrases enter training and 42,988 are frozen validation phrases. The official AmazonQAC test terms are excluded from the new human training and runtime indexes; some may independently occur in older public sources. Across all sources, the latest fine-tuning pass read **28,504,244 word tokens**. AmazonQAC is primarily US shopping data; it does not make Glinter broadly knowledgeable or current. User searches are never added to the training corpus.

See [dataset preparation and checkpoint instructions](glinter-datasets.md). MS MARCO Web Search and ORCAS were not used because their published terms limit use to noncommercial research. Glinter's code retains the project's license; derived data retains each source's attribution and terms.

## Models and measurements

| Component | Learned parameters or records | Deployed size | Evaluation |
| --- | ---: | ---: | --- |
| Neural next-word ranker | **9,600,000** learned weights; 50,000-word vocabulary | 4,381,447 bytes | 12,000 first human validation positions: **44.41%** top-1 and **2.170** loss among 32 sampled choices; 12,000 second human validation positions: **40.33%**, **2.313**; separate 12,000 official human test positions: **47.95%**, **2.055** |
| Neural character fallback | 3,006,631 learned weights | 4,009,537 bytes | Independent test: 36.24% accuracy, 2.170 loss |
| Statistical character model | 5,129,761 counted sequences; **zero learned neural weights** | 9,464,268 bytes | Independent test: 64.54% next-character accuracy, 1.168 loss |
| Word continuation graph | 49,664 counted contexts; **zero learned neural weights** | 4,466,949 bytes | Not a standalone predictor |
| Human-query index | 2,029,477 phrases; **zero learned neural weights** | 14,776,618-byte binary and 1,831,125-byte manifest | See autocomplete tests below |
| Second human-query index | 2,227,535 phrases; **zero learned neural weights** | 17,453,200-byte binary and 162,598-byte manifest | See autocomplete tests below |
| Synthetic-query index | 1,313,074 phrases; **zero learned neural weights** | 20,434,863-byte binary and 85,967-byte manifest | See autocomplete tests below |

The next-word model is int8-quantized for deployment. Its 35,920,784-byte floating-point checkpoint is stored for resumed training; it is not loaded by the browser. Nine fine-tuning runs accepted eleven epochs in total on this two-vCPU Codespace. The latest four runs used 1.55 million sampled word positions per run, including one run with 1,661 extra development-failure examples replayed twelve times. At the start of the 50,000-word phase, the same frozen 32-choice validation setup scored 31.93% / 2.564 on the first human split and 28.22% / 2.677 on the new split; the accepted checkpoint reached 44.41% / 2.170 and 40.33% / 2.313. The previous release's 40,000-word validation score used a different vocabulary and sample distribution, so it is **not a like-for-like comparison**. The two neural models together have **12,606,631 learned weights**. Character and word prediction metrics measure different tasks.

### Autocomplete evaluation

Each 5,000-case human validation comparison uses frozen, uniformly sampled queries and checks whether a suggestion continues the typed prefix with the intended next word. The previous release was run with its original worker and model assets. These are recovery proxies, **not human relevance ratings**.

| First human validation metric | Glint 2.7.0 | Current |
| --- | ---: | ---: |
| At least one suggestion | 92.64% | **94.70%** |
| Intended next word at rank 1 | 32.30% | **34.22%** |
| Intended next word in top 5 | 49.82% | **53.42%** |
| Intended next character in top 5 | 59.04% | **62.06%** |
| Node worker mean / p95 warm response | 6.63 / 17.72 ms | 10.97 / 28.39 ms |

On the **new second human validation set**, nonempty suggestions rose from **87.22% to 90.20%**, top-five next-word recovery from **41.74% to 45.32%**, and top-five next-character recovery from **50.54% to 53.92%**. Mean / p95 worker time rose from **7.18 / 20.17 ms** to **10.28 / 26.41 ms**. Exact full-query recovery remained **0.02%** in the top five because the validation phrases are excluded from retrieval.

The separate official AmazonQAC test had **18,521 valid typed-prefix cases**. Nonempty results rose from **91.85% to 92.82%** and intended next character in the top five rose from **56.59% to 57.34%**. However, exact final-query recovery in the top five **fell from 2.41% to 2.33%**. Mean / p95 worker time rose from **6.88 / 17.68 ms** to **13.01 / 37.63 ms**. Exact recovery is difficult because final test terms are excluded from the human phrase indexes; the decline still matters. Neither metric proves that results are relevant to a person. This release does not meet the 99% useful-coverage goal or major search engines' quality.

On the independent deterministic typo test, 500 single-letter errors recovered the intended word at **92.6% top-1, 95.4% top-3, and 96.4% top-5**, down 0.8 percentage points at each rank from 2.7.0. Among 120 two-error phrases, top-five recovery stayed **88.3%**; the clean-word control had a **1% false correction** rate. Typo p95 rose from **62.99 ms to 70.31 ms**, still under 100 ms in that test. The larger retrieval corpus can crowd out some corrected words.

The 24-prefix topic check improved from **21/24 to 22/24** top-five hits; mean reciprocal rank changed from **0.8333 to 0.8681**. This small hand-picked set is a regression smoke test, not a broad quality benchmark. The worker streams results locally without network AI requests; selecting a search still contacts the configured search provider.

Local history can appear immediately; larger model components load progressively. One light-theme browser measurement after model load reported **209.9 MB** via `performance.measureUserAgentSpecificMemory()`, which includes the page and associated contexts, not only Glinter. The Node VM validation benchmark's process RSS reached about **1,005 MiB** with full model files in its test process; this is not browser memory. Warm latency figures above come from the worker benchmark on this Codespace and vary with CPU load. In visual Chromium checks, address-bar and New Tab tail rows rendered in both themes, keyboard selection used the full query, Shift + Delete removed decoded search history, and a stable suggestion row remained mounted while typing.

The unchanged statistical character model's independent test result is 64.54% next-character accuracy / 1.168 loss. The next-word model's independent human test improved from **40.78% / 2.357 to 47.95% / 2.055** on a separate 12,000-position, 32-choice task. Its independent Wikipedia test moved from **41.95% / 2.236 to 40.86% / 2.240**, a slight regression. These are **not** comparable with next-character metrics. The >80% next-character accuracy and <1.000 loss goals remain **unmet**. The neural model is not a general text generator. Shopping bias, uncommon topics, freshness, spelling with multiple mistakes, and complete-query relevance remain major gaps.
