# Release Report — Ocha v1.10.66 / AC v2.1.2

## Scope

This is a local operator source update based on Ocha v1.10.65. No root Git metadata is present; no commit, push, remote sync, or VPS deployment is claimed.

## Core-first Llama behavior

- `prestart` and `predev` now run only Node dependency and strict environment synchronization checks. They do not invoke `scripts/bootstrap/llama-runtime.js`.
- `src/index.js` no longer imports or calls `checkLlamaInstallation()` during startup. Normal bot initialization does not probe, install, or start Ollama.
- `src/ai/providers.js` retains local Llama after configured remote providers and ChatNivo. `generateWithLlama()` is reached only after that chain fails.
- `src/ai/llama-runtime.js` checks the binary and starts the local server only when the final provider is called. It requires the configured model to be preinstalled and does not pull weights automatically. Missing runtime/model is returned as `LLAMA_RUNTIME_MISSING` / `LLAMA_MODEL_MISSING`.
- Manual operator commands remain `npm run llama:install` and `npm run llama:check`; model preparation is manual via `ollama pull <configured-model>` during a maintenance window.

## Verification

Focused startup and Llama tests: 16/16 passed. Full Node suite: 463 total, 462 passed, 0 failed, 1 skipped (Baileys peer-dependent private integration; Baileys is not installed in this extracted workspace). NADI HTTP API integration: 1/1 passed. Syntax: 338 JavaScript files. Documentation validation: 128 Markdown files. Environment inventory: 359 JavaScript + 3 shell files, 65 unique names, 11 unresolved computed accesses documented in the inventory. Private runtime integrity: 4/4 immutable implementation modules verified. Publication audit: passed. AC v2.1.2 self-test: 8/8; privacy/scope/sidecar: 5/5; extended tests: 10/10. Live remote-provider exhaustion and real local Ollama inference are not verified in this workspace.

## AC component

AC remains independent at v2.1.2. Python source, state algorithms, persistence, heartbeat, and NADI HTTP API v1 are unchanged. Only compatibility metadata is paired to Ocha 1.10.66.
