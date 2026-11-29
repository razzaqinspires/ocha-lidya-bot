# Core-first startup and lazy Llama fallback — Ocha v1.10.66

## Startup contract

`npm start` and `npm run dev` must not invoke `ollama`, probe its binary, start its server, download its runtime, or pull a model. The lifecycle preflight is limited to Node dependency and environment checks. `src/index.js` initializes the normal Ocha runtime and remote AI provider inventory without calling the local Llama runtime.

## Provider order

For each AI request, Ocha tries the configured remote provider order, then ChatNivo when enabled and configured, and only then `llama-local`. The Llama module is imported as a library but does not spawn a process or perform inference on import. `generateWithLlama()` is the only path that can check Ollama and start its loopback server, and the provider orchestrator calls it only after remote provider exhaustion.

## Local model requirement

The fallback requires an operator-installed Ollama binary and the configured model to already exist. Ocha does not download the runtime or model during startup or during a user request. If the binary is missing, the chain records `LLAMA_RUNTIME_MISSING`; if the model is missing, it records `LLAMA_MODEL_MISSING`. Both cases fail gracefully to the existing final provider-chain error and do not block normal bot startup.

To prepare the fallback intentionally, run `npm run llama:install` during a maintenance window, then run `ollama pull llama3.2:3b` (or the model configured in `config/runtime.json`). These are operator actions, not startup actions. `npm run llama:check` is also manual and may invoke `ollama --version`.

## Verification boundary

Unit tests verify startup scripts contain no Llama invocation, the main entrypoint does not probe the binary, and the provider order places Llama after ChatNivo. Live remote-provider exhaustion and actual local inference must still be verified on the target VPS with a prepared local model.
