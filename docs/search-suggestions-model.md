# Glinter: local search completion

Glinter is a hybrid autocomplete engine. Its 3,006,631-parameter int8 neural network was genuinely trained to predict the next character from eight characters of context. The normal predictor is an eight-character statistical model with 5,129,761 counted sequences; the neural model loads only if that model fails. A separate word model stores 58,465 vocabulary terms, 85,460 word contexts, and 13,194 observed phrase-continuation contexts. The worker uses these models to rank local phrase matches, complete words, correct spelling, and join observed query fragments. The normal suggestion list is still largely retrieval from bundled phrases. Fragment joining can form a full suggestion absent from those lists, but it is statistical recombination, not free-form neural text generation.

Saved searches, visited sites, and internal pages appear immediately while Glinter loads. All inference runs in a Web Worker, and the interface updates stable rows in place. No keystrokes or browsing history are sent to an external AI service. Search-result URLs from recognized engines display the decoded query while keeping the original URL as their destination.

## Data and licenses

| File | Contents | Source and license | Runtime |
| --- | ---: | --- | --- |
| `queries.json` | 99,572 questions | [Google Natural Questions](https://ai.google.com/research/NaturalQuestions/download), CC BY-SA 3.0; downloaded via the [malteos mirror](https://huggingface.co/datasets/malteos/natural-questions) | Yes |
| `simulated.json` | 100,000 query examples | [hotchpotch Wikipedia simulated search queries](https://huggingface.co/datasets/hotchpotch/wikipedia-english-ir-simulated-search-queries), CC BY-SA 4.0 | Training only |
| `topics.json`, `topic-popularity.json` | 10,265 Wikipedia titles and pageview scores | [Wikimedia Analytics API](https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/documentation/access-policy.html), CC0 1.0 | Yes |
| `simple-topics.json` | 156,560 concise titles | [Simple English Wikipedia title dump](https://dumps.wikimedia.org/simplewiki/20261201/), CC BY-SA 4.0 | Yes |
| `squad-queries.json` | 125,223 questions | [Stanford SQuAD 2.0 training set](https://rajpurkar.github.io/SQuAD-explorer/), CC BY-SA 4.0 | Training only |

The simulated set is a deterministic sample of one published shard. Simple Wikipedia titles are limited to concise single and two-word titles. SQuAD questions are case-normalized and filtered for length and characters. The derived corpora and counted models retain source attribution and applicable source licenses; Glinter code follows Glint's AGPL-3.0 license. No user searches were included in training.

The word model trains on **477,986 unique eligible phrases** across these sources, excluding the hashes of frozen character-validation and test queries. Rebuild its additional data with `python3 scripts/prepare-glinter-squad.py PATH_TO_TRAIN_V2_JSON`, then run `python3 scripts/train-glinter-words.py`. The character predictor remains on its previous four-source training corpus because including the SQuAD questions worsened its validation score. The original corpus preparation scripts and `scripts/train-glinter-ngrams.py` reproduce the other files. `scripts/train-suggestions.py` reproduces the neural fallback with NumPy.

## Evaluation

The frozen character fixture has 10,491 validation contexts and 10,489 independent test contexts from disjoint queries. Character prediction was unchanged in this release:

| Predictor | Stored values | File size | Validation accuracy / loss | Test accuracy / loss |
| --- | ---: | ---: | ---: | ---: |
| Neural fallback | 3,006,631 int8 trainable parameters | 4,009,537 bytes | 35.62% / 2.168 | 36.24% / 2.170 |
| Statistical character model | 5,129,761 counted sequences | 9,464,268 bytes | 64.88% / 1.176 | 64.54% / 1.168 |

Training the character model with SQuAD increased its stored sequence count to 6,733,991 and file size to 12,554,967 bytes, but validation accuracy fell to 64.34% and loss rose to 1.188. That experiment was discarded. The requested validation loss below 1.000 remains **unmet**. A much larger teacher model was not deployed in this CPU-only workspace; adding parameters without measured suggestion gains would increase resource use.

On 24 selected completion prefixes, the expected topic appeared in the top five for **23/24** on validation with both versions. On a separate 24-prefix test, coverage improved from **19/24** to **21/24**, and mean reciprocal rank improved from **0.792** to **0.847**. These small probes measure known expected topics, not every plausible search intent. Glinter still lacks the live search signals and corpus breadth of major search engines.

The deterministic typo benchmark in `scripts/benchmark-glinter-typos.mjs` creates unseen deletion, insertion, substitution, transposition, and repeated-letter errors from held-out queries. It also creates two-error phrases and a clean-word false-correction control. Results for the selected model:

| Split | Single-error cases | Intended word at rank 1 / top 3 / top 5 | Two-error phrases in top 5 | False correction rate |
| --- | ---: | ---: | ---: | ---: |
| Validation | 2,000 | 92.3% / 96.8% / 97.7% | 89.2% of 480 | 2.0% |
| Test | 500 | 93.4% / 96.4% / 97.4% | 88.3% of 120 | 1.0% |

The clean intended phrases in this typo benchmark may already exist in the runtime corpus; the *misspellings* were unseen. The results do not prove recovery of entirely unseen clean queries. Spelling correction uses a vocabulary-derived trigram and phonetic index, Damerau-style edit distance, word frequency, and observed word context. It is a separate statistical algorithm, not a capability learned by the neural fallback. Legitimate names and uncommon terms can still be miscorrected.

The compressed word model is **4,695,792 bytes**. A normal run downloads the 9,464,268-byte character model and this word model; the 4,009,537-byte neural file is fetched only on fallback. In a Node VM running the actual worker, 36 distinct warm prefixes averaged **1.42 ms** with a **4.86 ms** 95th percentile. The first request, including model and corpus loading, took about **1.43 seconds**. The independent typo test averaged **9.46 ms** with a **20.51 ms** 95th percentile. Peak Node process RSS was about **462 MiB**, including Node and corpus indexing; this is not isolated browser-worker memory. Browser performance varies by device.

Chromium checks covered the address bar and New Tab input in both themes, slow and rapid typing, inline suffix selection, arrow selection and restoration, Escape, and history URL selection. The popup stayed open and an unchanged suggestion row retained its DOM identity while the user completed its text.
