# WhatsApp watchdog policy fix — v1.10.78 candidate

Status: `TESTED` locally; `NOT_RELEASED`; `NOT_DEPLOYED`.

## Finding

The v1.10.77 health classifier checked `wsState.isConnecting` / `connectionState === 'connecting'` before checking explicit `wsState.isClosing` / `wsState.isClosed`. A Baileys socket could therefore remain classified as CONNECTING even when its native transport had already begun closing, and could wait for the 75-second connecting threshold instead of the five-second closed-transport grace.

## Change

`src/core/whatsapp-runtime-policy.js` now checks explicit native transport closure immediately after the healthy OPEN case and before CONNECTING. The rest of the watchdog lifecycle remains unchanged: it still waits for the real `connection.update: close` event before allowing replacement of a socket, and fails closed when closure cannot be confirmed.

The runtime status record also retains the sanitized allow-listed disconnect details returned by `getDisconnectDiagnostics()`. It does not retain credentials, message text, JIDs, or auth file contents. Missing status codes remain `null`, not `0`.

## Validation

- Focused Node tests: 34 passed, 0 failed.
- JavaScript syntax: 372 files passed.
- Markdown documentation: 201 files; all local links resolved.
- Publication audit: 676 files inventoried, 613 public candidates, 63 private paths excluded; no private-source fingerprint or credential-pattern hits.
- `node scripts/sync-env-example.js --check --strict`: blocked because `acorn` is not installed in the source-only workspace. No package installation was performed.
- Full test suite, full dependency bootstrap, live Baileys socket, WhatsApp account/session, PM2 startup hook, and VPS rollout: `NOT_VERIFIED`.

## Repository boundary

This candidate is based on the supplied Ocha v1.10.77 operator snapshot, which has no `.git` metadata. The accessible GitHub `main` is v1.10.61. Do not fast-forward the v1.10.77 VPS to that older main. The earlier GitHub draft PR #1 is a separate backport from v1.10.61 and is not a deployment package for this operator snapshot.

## Artificial Consciousness maintenance

NADI/AC was reviewed as a separate lifecycle subsystem. Its local Linux parent-death wrapper and heartbeat are not a proof of WhatsApp socket health. No AC Python source, state equations, neuromodulation, affect model, memory ledger, or NADI HTTP API was changed because none is causal to this transport-policy defect.
