## Current runtime reliability release — Ocha v1.10.77 / AC v2.1.2

Ocha adds Baileys WebSocket liveness monitoring, atomic runtime heartbeat and verified live-status projection, stale model-catalog worker state handling, and a Linux parent-death guard for the locally spawned NADI process. PM2 is configured for one forked Ocha process; host startup-hook setup remains provider-specific on environments without systemd. AC Python source and NADI HTTP API v1 remain unchanged; only compatibility metadata advances to Ocha v1.10.77. See [`WHATSAPP_RUNTIME_RELIABILITY_1.10.77.md`](WHATSAPP_RUNTIME_RELIABILITY_1.10.77.md), [`PROCESS_SUPERVISION_PM2.md`](PROCESS_SUPERVISION_PM2.md), and [`RELEASE_REPORT_1.10.77.md`](RELEASE_REPORT_1.10.77.md).

## Current paired release — Ocha v1.10.75 / AC v2.1.2

Ocha v1.10.75 hardens atomic persistence for Traffic Guard pause/resume transitions using immutable per-transition snapshots, a recoverable in-process write queue, unique exclusive temporary files, file fsync, atomic rename and private permissions. Existing `.guard` command surface and outbound policy are unchanged. AC v2.1.2 Python source, models, memory ledger, heartbeat and NADI HTTP API v1 remain unchanged; only `compatibleOchaVersion` advances to 1.10.75. The release builder creates independent Ocha and AC ZIPs; the Ocha operator ZIP is confidential and must not be uploaded to the public Git repository.

# Two-Base Ocha Release Model

Every project release produces exactly two independent base source packages:

1. `ocha-lidya-bot` — Node.js/WhatsApp/Nexora/ACIE integration and the local private-core package under `.private/ocha-private-runtime/`. The complete operator ZIP is **not for public upload**.
2. `artificial-consciousness-component` — Python AC-Kernel NADI source, models, tests and API sidecar. It remains a separate project and repository.

The two source bases are physically separate as well as logically independent. Ocha contains only the NADI loader, configuration, loopback HTTP client, health polling and lifecycle integration. The AC Python source is delivered only in the independent `artificial-consciousness-component-v2.1.2.zip` archive and is installed as a sibling directory named `artificial-consciousness-component` beside the Ocha application directory. The Ocha operator ZIP must not contain AC Python source. The source archive supplied for this maintenance has no `.git` metadata, so no upstream commit SHA is claimed until `npm run ac:git:setup` validates and initializes its own Git root. AC remains v2.1.2 with NADI HTTP API v1; only `compatibleOchaVersion` is paired to Ocha v1.10.77 in the current release. Historical release notes below retain their original paired versions.

The Ocha `config/runtime.json` uses this explicit sibling path:

```json
{
  "nadi": {
    "sourceDir": "../artificial-consciousness-component"
  }
}
```

Keep the deployment layout as two sibling directories:

```text
/opt/
├── ocha-lidya-bot/                 # Ocha Node.js application
└── artificial-consciousness-component/  # independent AC Python source
```

The NADI loader validates `ac/__main__.py`, `ac/server.py`, `ac/kernel.py`, and `pyproject.toml` before starting the sidecar. If `sourceDir` is empty, it falls back to the immutable GitHub ref and stores the downloaded component under `~/.ocha/components/nadi/`; no Python source is copied into the Ocha tree.

## One-command verification and two-base release

From the Ocha root, with the independent AC source available at `../artificial-consciousness-component`, run the unified maintenance entrypoint:

```bash
npm run maintain:two-bases -- --ac-root ../artificial-consciousness-component --out ../two-base-release
```

This one script runs JavaScript syntax, Markdown link validation, private source SHA-256 verification, the publication firewall, a read-only ACIE dynamic registry/provider audit, the Ocha-to-NADI HTTP API v1 integration test, the full Ocha regression suite, AC Python compilation, AC core and extended tests, and a non-mutating Prettier check. It then builds both source packages and writes `ACIE_RUNTIME_AUDIT.json`, `TWO_BASE_QA_REPORT.json`, and `TWO_BASE_RELEASE_MANIFEST.json`. A missing Prettier binary is recorded as a warning; actual test, integrity, documentation or security failures stop the release. A `NO_RUNTIME_DATA` ACIE audit is also recorded as a limitation because a source ZIP does not contain live VPS state.

For packaging only, use `npm run release:two-bases -- --ac-root ../artificial-consciousness-component --out ../two-base-release`. The packaging script validates both package identities and the local private-runtime manifest, excludes `.env`, credentials, operator-owned `config/runtime.json`, sessions, live databases, runtime state, `node_modules`, logs, ACIE dynamic registries, and all AC Python source from the Ocha ZIP. It creates two separate ZIPs and `TWO_BASE_RELEASE_MANIFEST.json` with SHA-256 checksums. The Ocha operator ZIP remains confidential because it contains private Ocha runtime modules; the AC archive is a separate source base.

For Ocha v1.10.61, the local Llama final fallback uses Ollama. Startup preflight checks/installs the runtime without starting the model server or pulling weights; model server startup and model pull occur only after ChatNivo and all primary providers fail. The local inference API must remain loopback-only. AC v2.1.2 exposes the derived mood profile through the existing NADI API v1. The Ocha engine sends each actual AI stimulus through `/v1/perceive` with sender-scoped isolation and raw-text persistence disabled.

The AC component archive remains independent. No private Ocha serializer/helper source is copied into the AC component base.


## Current Traffic Guard diagnostics release — Ocha v1.10.74 / AC v2.1.2

Ocha v1.10.74 adds Owner-private traffic diagnostics and history, structured pause provenance, backward-compatible state reading, and explicit audit events for rate-limit cooldown expiry. The existing `.guard` command descriptor and aliases are unchanged. AC v2.1.2 Python source and NADI HTTP API v1 remain unchanged; only `compatibleOchaVersion` advances to 1.10.74.

## Current WhatsApp 405 recovery release — Ocha v1.10.73 / AC v2.1.2

Ocha v1.10.73 adds forced live WhatsApp Web revision refresh after Baileys 405, strict `isLatest`/version-shape validation, socket revision/source diagnostics, and a bounded retry policy that stops when the same revision is rejected. The first socket remains non-blocking and all auth/session files are preserved for 405. AC v2.1.2 Python source and NADI HTTP API v1 are unchanged; only the paired compatibility marker advances to Ocha 1.10.73. See [`WHATSAPP_405_RECOVERY_1.10.73.md`](WHATSAPP_405_RECOVERY_1.10.73.md), [`SOURCE_COMPONENT_INDEX_1.10.73.md`](SOURCE_COMPONENT_INDEX_1.10.73.md), and [`RELEASE_REPORT_1.10.73.md`](RELEASE_REPORT_1.10.73.md).

## Previous AI reply policy release — Ocha v1.10.72 / AC v2.1.2

Ocha v1.10.72 adds acknowledgement-only reply suppression, a bounded duplicate model-turn guard, expanded generic-output validation with one bounded repair attempt, and an explicit `persist_stimulus: false` NADI perception request. AC v2.1.2 Python source and NADI HTTP API v1 remain unchanged; only the paired compatibility marker advances to Ocha 1.10.72. See [`AI_ENGINE.md`](AI_ENGINE.md), [`AI_RESPONSE_QUALITY.md`](AI_RESPONSE_QUALITY.md), [`SOURCE_COMPONENT_INDEX_1.10.72.md`](SOURCE_COMPONENT_INDEX_1.10.72.md), and [`RELEASE_REPORT_1.10.72.md`](RELEASE_REPORT_1.10.72.md).

## Current pairing and recovery release — Ocha v1.10.71 / AC v2.1.2

Ocha v1.10.71 adds stable WebSocket pairing readiness, bounded 428 retry, 401-only full auth-directory quarantine with cooldown, and bulk source-handoff protection. AC v2.1.2 remains byte-for-byte unchanged in Python source; only its compatibility marker is paired to Ocha 1.10.71. See [`WHATSAPP_PAIRING_RECOVERY_1.10.71.md`](WHATSAPP_PAIRING_RECOVERY_1.10.71.md), [`RELEASE_REPORT_1.10.71.md`](RELEASE_REPORT_1.10.71.md), and [`ARTIFICIAL_CONSCIOUSNESS_MAINTENANCE_1.10.71.md`](ARTIFICIAL_CONSCIOUSNESS_MAINTENANCE_1.10.71.md).

## Git publication boundary

`.gitignore` ignores `.private/`, credentials and runtime state for future Git staging. Auto Git Sync and `security:publication` provide additional checks. `.gitignore` does not untrack already indexed files or erase old commits. The owner must inspect `git status`, `git ls-files`, and staged paths before publishing. Never rewrite public history without explicit approval.

## Dual Git publication

Ocha startup can monitor and publish both roots using the same `GITHUB_PAT`: Ocha itself to `razzaqinspires/ocha-lidya-whatsapp-bot` and the sibling AC source to `razzaqinspires/artificial-consciousness-component`. Each repository has its own `.git` root and independent index. Run `npm run ac:git:setup` from Ocha once the sibling AC directory exists; it validates the remote and preserves a backup before initializing the independent checkout, then restart Ocha. The owner-private `.autopush` control is hidden from menus. See [`AUTO_PUSH_TWO_REPOSITORIES.md`](AUTO_PUSH_TWO_REPOSITORIES.md).


## Current menu/runtime pairing — Ocha v1.10.63 / AC v2.1.2

The latest Ocha source adds a shared Native Flow ButtonBuilder adapter, registry-driven multi-level menus, `.order_lumora`, Website Builder `EXCLUSIVE` and Games `TRENDING` labels, and an opt-in local WorkloadTracker with a worker-thread recommendation scorer. No AC/NADI Python source or protocol was changed; only `OCHA_COMPONENT_RELEASE.json#/compatibleOchaVersion` advances to `1.10.63`. The Ocha operator bundle contains `.private/` and remains local-operator-only. Detailed evidence: `docs/RELEASE_REPORT_1.10.63.md` and `docs/ARTIFICIAL_CONSCIOUSNESS_MAINTENANCE_1.10.63.md`.
