# Glinter: local search autocomplete

Glinter combines saved searches and visits, a bundled phrase index, character and word statistics, spelling correction, and **two genuinely trained neural models**. Inference runs in a Web Worker. Typed text is not sent to an AI service. Choosing a search suggestion still submits that search to the selected search engine.

The new neural model is a **5,760,000-parameter next-word ranker**. It scores candidate continuations using up to three preceding words. It participates in normal suggestions and can join words into complete phrases absent from the database, such as `best gaming console` and `why is the sky blue`. It is **not** a transformer or a general language model. The older **3,006,631-parameter character model** loads only if the statistical character model fails. Stored phrases, counts, and index entries are not neural parameters.

## Runtime pipeline

1. Saved searches, visits, open tabs, and internal pages appear immediately, ranked by prefix, frequency, and recency.
2. The existing 263,258-phrase corpus and character and word models load in the worker. Basic predictions appear while larger components load.
3. A manifest maps prefixes to byte ranges in `glinter-large.bin`. Only a matching gzip partition is fetched; an LRU cache holds at most eight partitions or 30,000 rows. The full phrase set is never loaded as JavaScript objects.
4. The neural next-word model and a compact observed-word continuation graph load progressively. The neural model ranks corpus-supported words without scanning its entire 30,000-word vocabulary per keystroke. Partial-word completion keeps an existing suggestion stable as the user types more of it.
5. Typo correction is a separate vocabulary, phonetic, and edit-distance algorithm. It is **not** learned by the neural model. The dropdown reuses DOM rows and discards stale worker responses.

The server must serve `.gz` assets without a second HTTP compression layer and pass model byte-range requests through the service worker. Both are required for browser-side decompression and lazy loading.

## Data and licenses

| Data | Runtime use | Source and license |
| --- | --- | --- |
| 1,313,074 new filtered synthetic queries | Partitioned retrieval and model training | [Hotchpotch Wikipedia simulated search queries](https://huggingface.co/datasets/hotchpotch/wikipedia-english-ir-simulated-search-queries), CC BY-SA 4.0 and GFDL where applicable; pinned revision and SHA-256 hashes in [source metadata](../public/models/glinter-large-source.json) |
| 99,572 questions in `queries.json` | Retrieval and training | [Google Natural Questions](https://ai.google.com/research/NaturalQuestions/download), CC BY-SA 3.0, via the [malteos mirror](https://huggingface.co/datasets/malteos/natural-questions) |
| 100,000 queries in `simulated.json` | Training only | Same Hotchpotch source, CC BY-SA 4.0 |
| 10,265 titles and pageview scores | Retrieval and ranking | [Wikimedia Analytics API](https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/documentation/access-policy.html), CC0 1.0 |
| 156,560 concise titles | Retrieval and training | [Simple English Wikipedia dump](https://dumps.wikimedia.org/simplewiki/20261201/), CC BY-SA 4.0 |
| 125,223 questions in `squad-queries.json` | Training only | [Stanford SQuAD 2.0](https://rajpurkar.github.io/SQuAD-explorer/), CC BY-SA 4.0 |

The new data consists of **synthetic Wikipedia-derived queries**, not live search logs. It adds breadth but also many niche or unnatural questions. Cleaning removes malformed records, exact duplicates, existing runtime phrases, and frozen evaluation hashes. The runtime has **1,576,332 unique phrases**: 263,258 previous plus 1,313,074 new. Another 13,365 phrases are held out for validation and 13,184 for independent testing. User searches are not training data. Glinter code is AGPL-3.0; derived data retains the source attribution and applicable licenses above.

See [dataset and training instructions](glinter-datasets.md). MS MARCO was excluded because its terms limit use to non-commercial research. A Wikipedia title-pair experiment increased memory and introduced noisy completions, so it was discarded.

## Models and measurements

| Component | Parameters or records | File size | Validation | Independent test |
| --- | ---: | ---: | --- | --- |
| New neural next-word ranker | 5,760,000 learned int8 weights, 30,000-word vocabulary | 2,802,566 bytes | 34.51% accuracy, 2.485 loss on 32 sampled choices | 35.03% accuracy, 2.475 loss on 32 sampled choices |
| Existing neural character fallback | 3,006,631 learned int8 weights | 4,009,537 bytes | 35.62% accuracy, 2.168 loss | 36.24% accuracy, 2.170 loss |
| Existing statistical character model | 5,129,761 counted sequences, **zero learned weights** | 9,464,268 bytes | 64.88% accuracy, 1.176 loss | 64.54% accuracy, 1.168 loss |
| New word continuation graph | 29,974 contexts, **zero learned weights** | 2,638,501 bytes | Not a standalone predictor | Not a standalone predictor |
| New phrase index | 1,313,074 phrases in 3,202 partitions, **zero learned weights** | 20,434,863 bytes plus 85,967-byte index | See benchmark | See benchmark |

The 32-choice next-word and next-character metrics are **not comparable**. The new model trained for four epochs on 1.5 million sampled word positions in about 447 seconds on a two-vCPU Codespace. The old word statistics file is 4,695,792 bytes.

The independent search test uses 5,000 held-out questions, gives the first 55% of words as input, and checks the next word. Exact whole-question recovery was zero because those often long, specific questions were excluded from the index.

| Held-out test | Previous | Current |
| --- | ---: | ---: |
| At least one suggestion | 62.78% | **76.58%** |
| Correct next word at rank 1 | 0.94% | **7.78%** |
| Correct next word in top 3 | 1.26% | **10.26%** |
| Correct next word in top 5 | 1.30% | **10.82%** |
| Node worker average / p95 warm time | 1.52 / 5.37 ms | 2.00 / 6.75 ms |

These are **next-word recovery proxies**, not human relevance ratings. They do not prove that 76.58% of real searches get useful results. The older 24-prefix topic test remains 21/24 in the top five. On the independent deterministic typo test, 500 single-letter errors recover the intended word at 93.4% top-1, 96.4% top-3, and 97.4% top-5. Of 120 two-error phrases, 88.3% are recovered in the top five; a clean-word control has a 1% false-correction rate. The misspellings were unseen, but their clean words may be in the corpus.

In one local Chromium cold start, basic results arrived in **1.75 s** and enriched results in **1.97 s**. Browser memory after load measured about **179 MB for the page and associated contexts**, not isolated Glinter RAM. A Node VM benchmark reached about **656 MiB process RSS**, which includes Node and test buffers and is not browser memory. Warm worker responses averaged **2.00 ms**, with **6.75 ms p95**, on the 5,000 held-out test inputs. Hardware and cache state affect these numbers.

The >70% next-character accuracy and <1.000 loss targets remain **unmet**: the unchanged best comparable statistical model reaches 64.54% and 1.168 on test. Glinter still trails live engines greatly on freshness, uncommon intents, and complete-query relevance. Its learned score can prefer awkward words, so corpus evidence and conservative ranking limit the candidates. This release improves local coverage without claiming parity with Google, DuckDuckGo, or Bing.
