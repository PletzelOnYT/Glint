# Glint Server AI for MiniSearch

MiniSearch can generate answers in the browser, through an existing remote provider, or on the machine hosting Glint. **Glint Server** is opt-in in MiniSearch's AI settings. It sends the AI prompt and search-result context to the Glint host. It does not send Glint browsing history. MiniSearch remains the search interface; Glinter remains the address-bar autocomplete engine.

## Deployment

`docker compose up -d --build` starts Glint on public port **8081** and MiniSearch's search backend on the private container network. Glint Server inference runs inside Glint's app process, so it opens no other public port. The `glint_ai_data` volume stores private credentials and downloaded model files across restarts. A direct `pnpm start` deployment stores them under `~/.local/share/glint-ai` unless `GLINT_AI_DATA_DIR` is set. Back up that directory privately; losing it invalidates keys and resets counters. Never serve or commit it.

At startup Glint initializes [Qwen2.5-0.5B-Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) (about 491 MB) in the background from the pinned revision `9217f5db79a29953eb74d5343926648285ec7e67`. The model is [Apache 2.0 licensed](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) and runs through `node-llama-cpp`/llama.cpp. It is cached and loaded once per Glint process. Before reporting **ready**, the server performs a short real inference health check. The web server remains available while the model loads. The runtime tries a compatible GPU binding and falls back to CPU; some Linux machines compile a CPU binding on first use. Model loading and compilation can take minutes on small hosts. At least 2 GiB of available memory is recommended. Set `GLINT_AI_MODEL_PATH` to an existing compatible GGUF to provide a different local model. Set `GLINT_AI_AUTO_INIT=false` to defer loading until the first authenticated inference on resource-constrained hosts. Browser mode stays available if the host cannot run the model. The server reports real load errors instead of reporting a simulated connection.

## Keys and connection

Run these commands **inside the app container** for Compose deployments (`docker compose exec app` before each command), or on the host for direct Node deployments:

```sh
npm run ai:generate-key
npm run ai:list-keys
npm run ai:revoke-key -- key_your_id
npm run ai:status
```

`ai:generate-key` prints a random `glint_ai_...` key **once**. Save it in a password manager and give it privately to the intended user. The server stores an HMAC verifier, never the plaintext key. `ai:list-keys` lists IDs, status, and today's usage; it cannot recover key values. Generate a new key and revoke the old ID to rotate access. Revocation invalidates active sessions immediately. `npm run ai:generate-key -- 250` creates a key with a 250-request daily limit. `GLINT_AI_DAILY_LIMIT` changes the default for newly generated keys; the default is **100**.

MiniSearch upstream releases are tracked separately and prepared through a
[draft PR update workflow](minisearch-updates.md). Updating the vendored client
does not replace this backend, its private credentials, or its model cache.

In MiniSearch, enable **AI Response**, choose **Glint Server** under **AI Processing Location**, enter the key, and press **Connect**. The backend must confirm before the UI shows “Connected to Glint Server.” The key is exchanged for an HttpOnly, SameSite session cookie. The original key is cleared from the input and is not put in localStorage. Hosted instances should use HTTPS. Secure cookies are set for HTTPS origins. The server checks the request origin on state-changing requests; production connections through plain HTTP are rejected except on localhost.

## Quotas and privacy

Each key has an independent daily counter in SQLite. A successful admission reserves one request before generation starts. The default allowance is **100 requests per key per UTC day**. Reconnecting or restarting does not reset it; it resets at midnight UTC. Ordinary page loads, search retrieval, connection checks, and health checks do not count. A stream is one request, regardless of its token count. The 101st request returns HTTP 429. Inference requests are capped in size and duration, with a limit of 20 admitted requests per minute per key and a small queue for simultaneous model work. If model loading fails before admission, no quota is used. An admitted request that fails before generation starts is refunded. Once generation starts, an interrupted or failed request counts as one request.

Prompts are processed in memory and are not saved by Glint Server. MiniSearch's own local history and conversations remain under its existing browser-storage controls. The server does not receive those records unless MiniSearch includes relevant text in the AI prompt. Do not put keys in URLs or public logs. Place Glint behind HTTPS when sharing it beyond localhost.

## Troubleshooting

- **Incorrect API key:** Reenter the original key or generate a new one. The server cannot reveal a lost key.
- **Session expired:** Reconnect with the key. Sessions last seven days.
- **Daily AI limit reached:** Wait until midnight UTC or ask the owner for a different allowance.
- **Model unavailable:** Check `npm run ai:status`, available disk space and memory, outbound access to Hugging Face during the first download, and `GLINT_AI_MODEL_PATH` if set. Browser mode still works.
- **Busy:** At most five requests can wait for the one loaded model, with at most two pending per key. Retry shortly.
