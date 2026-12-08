# Provider Registry Audit — Ocha v1.10.69

## Existing Nexora inference chain

This release changes only the physical AC source boundary and does not add or remove an inference provider and does not change provider IDs, default models, API-key storage, retry classification, quota policy, circuit-breaker semantics, or fallback order. The source declares four primary providers in `src/ai/providers.js`: `groq`, `gemini`, `deepseek`, and `openai`. The default configured order is retained in `config/runtime.json` / application AI configuration.

After the complete configured primary chain, the existing optional ChatNivo adapter may run as the final remote fallback; `llama-local` remains the final local fallback after remote providers are exhausted. ChatNivo remains outside primary API-key rotation, and Llama remains lazy/on-demand.

## ACIE provider registry

`src/acie/registry/provider-registry.js` persists contribution providers with quarantined/not-tested defaults, execution disabled, adapter/protocol/output validation gates, health fields, and a circuit breaker. This maintenance does not register or activate any ACIE provider. Provider activation still requires governance and protocol gates.

## Health boundary

This is a static source/configuration audit only. No API key was tested, no external endpoint was called for provider health, and no persisted VPS ACIE provider registry was available. Health status remains **NOT_VERIFIED** until an operator runs `npm run ops:audit-runtime` and approved provider checks on the actual VPS.

**Status:** provider IDs and fallback source unchanged; no new provider registration; live provider health **NOT_VERIFIED**.


## v1.10.69 delta

No inference provider ID, priority, model, fallback edge, retry policy, or activation gate changed. New fetch/task observation wraps selected existing worker jobs only; it does not create an inference provider or alter provider traffic routing. No external key or endpoint health was checked. Live provider health remains NOT_VERIFIED.
