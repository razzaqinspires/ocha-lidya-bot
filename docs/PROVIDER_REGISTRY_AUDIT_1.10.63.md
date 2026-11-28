# Provider Registry Audit — Ocha v1.10.63

No AI inference provider, provider ID, model, credential, retry contract, fallback order or health status is changed by this menu release. The existing provider registry and local Llama/ChatNivo fallback implementation remain as documented in `docs/PROVIDER_REGISTRY_AUDIT_1.10.62.md`.

This release adds a separate menu recommendation worker. It is not an LLM provider: it has no provider ID, API key, external endpoint, model health, or provider fallback behavior. It runs a deterministic command-ranking function in a Node worker thread and processes only opt-in pseudonymous menu-usage metadata and active plugin descriptors.

No live provider health claim is made. The 1.10.62 provider audit is the source for the unchanged static configuration; persisted provider status and external health still require an operator-host `npm run ops:audit-runtime` and approved provider test.
