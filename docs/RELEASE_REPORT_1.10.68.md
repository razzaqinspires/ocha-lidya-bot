# Release Report — Ocha v1.10.68 / AC v2.1.2

## Scope

Correct the mismatch between the declared two-base architecture and the v1.10.67 operator archive. Ocha and AC are now separate sibling source bases. The Ocha operator ZIP must not contain AC Python source.

## Implementation

- `config/runtime.json#/nadi/sourceDir` points to `../artificial-consciousness-component`.
- `src/core/ac-git-policy.js`, AC Auto Git Sync, setup and maintenance defaults resolve the sibling AC repository.
- `scripts/release-policy.js` rejects all `.private/artificial-consciousness-component/**` paths from the Ocha archive.
- `scripts/release-two-bases.js` produces two independent ZIP files and marks the Ocha operator bundle as excluding AC source.
- Ocha package/private runtime metadata is v1.10.68. AC remains v2.1.2 / NADI HTTP API v1; only the paired compatibility marker is updated.
- WhatsApp core-first startup and reconnect work from v1.10.67 is retained.

## Validation

- Syntax: 346 JavaScript files passed.
- Documentation links: 141 Markdown files passed.
- Focused source-boundary, NADI path, AC Git policy and private-runtime tests: 24 passed, 1 skipped (Baileys peer not installed).
- NADI HTTP API v1 integration: 1/1 passed using the sibling AC source.
- Full Node regression: 482 total, 481 passed, 0 failed, 1 skipped (Baileys peer dependency absent).
- AC self-test: 8/8; privacy/scope/sidecar tests: 5/5; extended lifecycle/stability suite: 10/10.
- Private Ocha runtime integrity: 4 immutable modules verified. Publication audit: passed.
- Live WhatsApp authentication, VPS deployment, GitHub push, provider health and live NADI heartbeat: NOT_VERIFIED.

## Security

The original uploaded Ocha ZIP contained a `.env` with non-placeholder credential values. No `.env` is included in either release archive. Rotate/revoke the exposed credentials before production use.


Final archive sizes and SHA-256 checksums are recorded in the adjacent release directory files `TWO_BASE_RELEASE_MANIFEST.json` and `SHA256SUMS.txt`.
