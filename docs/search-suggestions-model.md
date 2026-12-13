# Glinter: local search autocomplete

Glinter combines saved searches and visits, a compact phrase index, word and character statistics, spelling correction, and two trained neural models. Inference runs in a Web Worker. Typed text and local history are not sent to an AI service. Choosing a search suggestion sends that search to the selected search engine.

The **7,680,000-parameter next-word model** learns 96-dimensional context and target embeddings over a 40,000-word vocabulary. It ranks candidate words during ordinary autocomplete and can assemble completions absent from the phrase index. It is a small neural ranker, **not a transformer or general language model**. The older **3,006,631-parameter character model** remains a fallback when the statistical character model cannot help. Phrase records, popularity counts, and indexes are not neural parameters.

## Runtime pipeline

1. Local searches, visits, open tabs, and internal pages can appear immediately.
2. A small phrase set and statistical models start in the worker. The large indexes load progressively; a prefix manifest directs HTTP byte-range requests to only the matching gzip partitions. Each source keeps at most eight partitions or 30,000 rows in its cache.
3. The new human-query source contributes popularity scores and common typed searches. The older synthetic source contributes broader topic coverage. Popular one-to-three-character prefixes are in the human index manifest so one-letter input works before a partition arrives.
4. The quantized neural next-word model scores ordinary candidates. A word continuation graph can form new completions when retrieval is sparse. Character prediction provides another fallback. This can combine words into a new phrase, but cannot reliably answer arbitrary questions or know current events.
5. Typo correction uses a separate vocabulary, phonetic rules, and edit distance. **The neural model does not itself correct spelling.** Existing dropdown rows are reused, and stale worker responses are discarded.

The server must avoid adding a second compression layer to `.gz` assets and must pass model byte-range requests through the service worker. Otherwise lazy loading or decompression can fail.

## Training data and licenses

| Data | Use | Source and terms |
| --- | --- | --- |
| 2,029,477 filtered, distinct human queries | Retrieval and training | [AmazonQAC](https://huggingface.co/datasets/amazon/AmazonQAC), CDLA Permissive 2.0; one pinned training shard, with source hashes in [metadata](../public/models/glinter-human-source.json) |
| 1,313,074 distinct synthetic queries | Retrieval and training | [Hotchpotch Wikipedia simulated searches](https://huggingface.co/datasets/hotchpotch/wikipedia-english-ir-simulated-search-queries), CC BY-SA 4.0/GFDL where applicable; [metadata](../public/models/glinter-large-source.json) |
| 99,572 questions | Retrieval and training | [Google Natural Questions](https://ai.google.com/research/NaturalQuestions/download), CC BY-SA 3.0, via the [malteos mirror](https://huggingface.co/datasets/malteos/natural-questions) |
| 100,000 synthetic queries | Training only | Hotchpotch source above |
| 10,265 titles and pageview scores | Retrieval and ranking | [Wikimedia Analytics API](https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/documentation/access-policy.html), CC0 1.0 |
| 156,560 concise titles | Retrieval and training | [Simple English Wikipedia](https://dumps.wikimedia.org/simplewiki/20261201/), CC BY-SA 4.0 |
| 125,223 questions | Training only | [Stanford SQuAD 2.0](https://rajpurkar.github.io/SQuAD-explorer/), CC BY-SA 4.0 |

There are **3,605,809 distinct runtime phrases** after cross-source deduplication and **3,830,170 distinct training phrases** including training-only sources. The new human shard has 19,777,475 rows. Filtering selected 2,050,000 eligible queries, of which 20,523 are frozen validation queries. The official AmazonQAC test terms are excluded from the new human training and runtime indexes; some may independently occur in older public sources. Across all sources, the latest fine-tuning pass read **20,072,310 word tokens**. AmazonQAC is primarily US shopping data; it does not make Glinter broadly knowledgeable or current. User searches are never added to the training corpus.

See [dataset preparation and checkpoint instructions](glinter-datasets.md). MS MARCO Web Search and ORCAS were not used because their published terms limit use to noncommercial research. Glinter's code retains the project's license; derived data retains each source's attribution and terms.

## Models and measurements

| Component | Learned parameters or records | Deployed size | Evaluation |
| --- | ---: | ---: | --- |
| Neural next-word ranker | **7,680,000** learned weights; 40,000-word vocabulary | 3,602,831 bytes | 12,000 human validation positions: **38.93%** top-1 and **2.434** loss among 32 sampled choices; separate 12,000 official human test positions: **40.78%**, **2.357** loss |
| Neural character fallback | 3,006,631 learned weights | 4,009,537 bytes | Independent test: 36.24% accuracy, 2.170 loss |
| Statistical character model | 5,129,761 counted sequences; **zero learned neural weights** | 9,464,268 bytes | Independent test: 64.54% next-character accuracy, 1.168 loss |
| Word continuation graph | 39,927 counted contexts; **zero learned neural weights** | 3,643,973 bytes | Not a standalone predictor |
| Human-query index | 2,029,477 phrases; **zero learned neural weights** | 14,776,618-byte binary and 1,831,125-byte manifest | See autocomplete tests below |
| Synthetic-query index | 1,313,074 phrases; **zero learned neural weights** | 20,434,863-byte binary and 85,967-byte manifest | See autocomplete tests below |

The next-word model is int8-quantized for deployment. Its 28,330,755-byte floating-point checkpoint is stored for resumed training; it is not loaded by the browser. Five fine-tuning runs accepted seven epochs on this two-vCPU Codespace, using 1.2 million sampled word positions per run. The original 30,000-word model had 5,760,000 weights. The initial 40,000-word checkpoint before fine-tuning scored 6.09% / 3.505 on the same human validation setup; the final checkpoint scored 38.93% / 2.434. The previous release's 34.51% / 2.485 validation score used a different vocabulary and sample distribution, so it is **not a like-for-like comparison**. The two models together have **10,686,631 learned weights**. The character and word prediction metrics measure different tasks.

### Autocomplete evaluation

The 5,000-case human validation comparison uses frozen, uniformly sampled queries and checks whether a suggestion continues the typed prefix with the intended next word. The previous release was run with its original worker and model assets. These are recovery proxies, **not human relevance ratings**.

| Human validation metric | Glint 2.6.0 | Current |
| --- | ---: | ---: |
| At least one suggestion | 70.16% | **92.64%** |
| Intended next word at rank 1 | 12.42% | **32.30%** |
| Intended next word in top 5 | 18.92% | **49.82%** |
| Intended next character in top 5 | 25.80% | **59.04%** |
| Node worker mean / p95 warm response | 4.41 / 13.48 ms | 6.63 / 17.72 ms |

The separate official AmazonQAC test had **18,521 valid typed-prefix cases**. Nonempty results rose from **77.30% to 91.85%** and intended next character in the top five rose from **37.67% to 56.59%**. However, exact final-query recovery in the top five **fell from 2.96% to 2.41%**. Exact recovery is difficult because final test terms are excluded from the human phrase index; the decline still matters. Neither metric proves that the results are relevant to a person. This release does not meet the 99% useful-coverage goal or major search engines' quality.

On the independent deterministic typo test, 500 single-letter errors recovered the intended word at **93.4% top-1, 96.2% top-3, and 97.2% top-5**. Among 120 two-error phrases, top-five recovery was **88.3%**; the clean-word control had a **1% false correction** rate. This is essentially unchanged from the previous release. Typo p95 rose from **31.78 ms to 62.99 ms**, still under 100 ms in that test.

The 24-prefix topic check stayed at **21/24** top-five hits; mean reciprocal rank changed from **0.8264 to 0.8333**. This small hand-picked set is a regression smoke test, not a broad quality benchmark. The worker streams results locally without network AI requests; selecting a search still contacts the configured search provider.

In three fresh local Chromium contexts, the first nonlocal suggestion for `best gaming` arrived in **2.54–2.75 seconds** after input. Local history can appear immediately. One light-theme browser measurement after model load reported **196.6 MB** via `performance.measureUserAgentSpecificMemory()`, which includes the page and associated contexts, not only Glinter. The Node VM validation benchmark's process RSS reached about **901 MiB** in a concurrent, full-asset run; that includes Node, test buffers, and entire model files and is not browser memory. Warm latency figures above come from the worker benchmark on this Codespace and vary with CPU load.

The >80% next-character accuracy and <1.000 loss goals remain **unmet**. The unchanged statistical character model's independent test result is 64.54% / 1.168. The neural next-word model is improving on its own 32-choice task but is not a general text generator. Shopping bias, uncommon topics, freshness, spelling with multiple mistakes, and complete-query relevance remain major gaps.
