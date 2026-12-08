# Startup Diagnostics and Recovery — Ocha v1.10.66

## Purpose

This maintenance release makes optional host integrations fail independently. A missing local Llama binary, a rejected GitHub token, or an absent nested AC Git checkout must not prevent the core WhatsApp process from starting.

## 1. Local Llama / Ollama bootstrap

`npm start` and `npm run dev` do not invoke the Llama bootstrap or probe the Ollama binary. The core WhatsApp runtime starts independently. Llama is only touched if the provider orchestrator reaches `llama-local` after the configured remote providers and ChatNivo are exhausted. The explicit `npm run llama:check` command is manual only.

Commands:

```bash
npm run llama:check
npm run llama:install
```

`llama:install` installs the official binary into Ocha's local private runtime directory. It does not create a systemd service or start the model server. The inference server starts lazily only when the final local fallback is actually selected. Model pulls are not automatic: the configured model must already be installed before the fallback request. On a VPS without sufficient disk, bandwidth, RAM, or CPU, do not install the local fallback; the remote provider chain remains independent.

## 2. Ocha Auto Git Sync

The Ocha lane validates all of the following before constructing a filesystem watcher or staging/committing any file:

- the current directory is the Ocha Git root;
- the active branch is `main`;
- `origin` matches the allow-listed Ocha HTTPS remote;
- `GITHUB_PAT` is present and `git ls-remote` can read the allow-listed branch. This validates token acceptance/read access; branch protection or missing Contents write permission can still reject a later push.

If the remote returns `Invalid username or token`, `Authentication failed`, or an authorization `401/403`, the lane returns `github_pat_rejected`, logs one safe warning and remains disabled. It does not repeatedly invoke Git on every file event, and it does not stage/commit changes before authentication succeeds. If a valid credential is edited into `.env` while a healthy process is running, the watcher revalidates it without logging the token. Otherwise restart Ocha after correcting `.env`.

A fine-grained GitHub token should be restricted to `razzaqinspires/ocha-lidya-whatsapp-bot` and granted repository Contents read/write plus the metadata read access required by GitHub. Never put the token in a remote URL, shell history, source file, issue, or chat. If the token was exposed, revoke it and create a replacement.

## 3. Independent AC Git Sync

The AC/NADI runtime and the AC source repository watcher are separate systems. Ocha loads NADI through its HTTP API/sidecar integration; Auto Git Sync of AC source requires an independent nested checkout at `.private/artificial-consciousness-component/.git`.

An operator ZIP intentionally does not contain nested `.git` metadata. Therefore, `nested_git_repository_not_ready` is an expected optional-sync state and should be informational, not an application failure. To enable source synchronization only, place a valid shared `GITHUB_PAT` in `.env`, run `npm run ac:git:setup` once, and restart Ocha. This does not change the NADI HTTP API, kernel state, or Python source. NADI health must be checked separately with `.nadi status` or `npm run test:nadi-integration`.

## 4. WhatsApp 403 / Connection Failure

Baileys `403` maps to a forbidden/user-action-required disconnect in the pinned transport. Ocha now obtains the current WhatsApp Web revision through Baileys' `fetchLatestWaWebVersion()` helper once per process (8-second timeout). If the metadata request is unavailable or invalid, Baileys uses its pinned package default. The version lookup may reduce protocol-revision mismatch; it cannot override account-side restrictions or prove the session is valid.

For a 403, Ocha records a sanitized diagnostic snapshot and stops reconnect attempts. It does not delete, rewrite, or quarantine session credentials. Check that the WhatsApp account still lists this linked device, no other process uses the same session directory, and outbound HTTPS/WebSocket traffic is not blocked by a proxy/firewall. If re-pairing is necessary, stop Ocha and back up `sessions/ocha-lidya/` before deliberately starting a new pairing flow. Do not repeatedly restart a rejected session.

## Startup path

```mermaid
flowchart TD
  A[npm start] --> B[Node dependency and env preflight]
  B --> C[Initialize core and remote providers]
  C --> D[Initialize Ocha services]
  D --> E[Probe Ocha Git root and PAT]
  E -->|valid| F[Start Ocha Git watcher]
  E -->|missing or rejected| G[Disable Ocha Git lane; continue]
  D --> H[Probe AC nested Git root and PAT]
  H -->|valid| I[Start independent AC watcher]
  H -->|missing or rejected| J[Disable AC Git lane; keep NADI independent]
  D --> K[Negotiate current WA Web revision]
  K --> L[Create one WhatsApp socket]
  L --> M{Connection accepted?}
  M -->|open| N[Normal Ocha operation]
  M -->|403| O[Sanitized diagnostic; stop reconnect; preserve auth]
```

## Verification boundary

Unit tests validate the installer gate, Git failure classification/backoff, and disconnect diagnostics. Syntax checks and source-level tests do not establish that GitHub currently accepts an operator token, that WhatsApp accepts the account/session, that the remote network is unrestricted, or that Ollama can run on a particular VPS. Those are live host checks and must be reported separately.


## Superseded by v1.10.67

For current WhatsApp startup ordering, use [`WHATSAPP_STARTUP_RECOVERY_1.10.67.md`](WHATSAPP_STARTUP_RECOVERY_1.10.67.md). The first socket no longer waits for the 8-second remote WhatsApp Web revision lookup; the pinned Baileys revision is used first and a successful metadata result applies on a later connection. Nexora host preflight, NADI, and Code Lab are background optional tasks after the first socket attempt.
