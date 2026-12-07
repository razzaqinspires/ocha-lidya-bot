# Release QA — Ocha v1.10.70 / AC v2.1.2

## Basis and scope

- Ocha source is based on the supplied v1.10.69 complete operator source archive.
- The paired AC v2.1.2 archive is independently extracted and version-paired. Its Python source, formulas, tests, and NADI HTTP API v1 implementation are unchanged; only `OCHA_COMPONENT_RELEASE.json` compatibility metadata is updated.
- No `.git`, lockfile, live VPS checkout, WhatsApp session, or `.env` values were available in the supplied source package. No remote commit, push, deployment, live account state, or live heartbeat is claimed.

## Incident correction

- Fixed the observed undefined `QUIET_WINDOW_MS` reference in `src/core/ac-auto-git-sync.js` by defining `AC_WATCH_QUIET_WINDOW_MS = 2200` and using it in debounce scheduling.
- Wrapped asynchronous Chokidar event work in an explicit rejection handler and added guarded `ready` callback handling. Optional AC source sync failures remain isolated from the WhatsApp transport process.
- Updated pairing readiness policy to allow the Baileys-documented `connecting` or QR signal for an unregistered auth state.
- Bounded pairing-code attempts per socket; pairing-code rejection no longer intentionally ends the socket. An available QR payload is printed as a fallback.
- Kept existing 401 one-time invalid-session recovery and 403 preserve/stop policy. No account-identity rotation, protocol spoofing, validation manipulation, or restart-based enforcement evasion is implemented.

## Node validation

| Check                                                     |                                                                                                                      Result |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------: |
| Full Node test suite (`node --test`)                      |                                                                                  488 total; 487 passed; 0 failed; 1 skipped |
| Skip reason                                               | Private runtime integration test requires the Baileys peer dependency, which is not installed in this source-only workspace |
| Focused connection policy + AC watcher + NADI integration |                                                                                                                13/13 passed |
| JavaScript syntax                                         |                                                                                                            348 files passed |
| Markdown documentation / local links                      |                                                                                                            154 files passed |
| Strict environment inventory                              |                                                          Passed; 11 unresolved computed environment reads remain documented |
| Private runtime integrity                                 |                                                                                       4/4 immutable source modules verified |
| Publication audit                                         |                                  Passed; 553 filesystem entries inspected, 527 public candidates, 26 private paths excluded |

The `acorn` package was temporarily resolved from the existing toolchain only to run the environment inventory/full tests; the temporary symlink and `node_modules` directory were removed before packaging. The bundle does not contain `node_modules`.

## Artificial Consciousness Component validation

| Check                                  |                                Result |
| -------------------------------------- | ------------------------------------: |
| AC self-test                           |                            8/8 passed |
| Privacy/scope/sidecar checks           |                            5/5 passed |
| Extended stability/process/auth tests  |                          10/10 passed |
| NADI HTTP API v1 integration from Ocha | Passed in the focused Node regression |
| AC Python source modified              |                                    No |
| Live NADI heartbeat on owner's VPS     |                          NOT_VERIFIED |

## Release packaging

- Ocha operator package and AC component are separate ZIP archives.
- Ocha package excludes `.env`, sessions, runtime data, `node_modules`, and AC Python source.
- Ocha includes the required private runtime package; its four immutable source modules passed byte-integrity verification.
- Patch metadata is located in `docs/releases/patches/1.10.70/`; no patch metadata is placed in root.
- The paired component is `artificial-consciousness-component` v2.1.2 / NADI HTTP API v1.

## Not verified

- Successful login/pairing with the actual WhatsApp account.
- Account standing or whether WhatsApp will accept a fresh linked-device session.
- Deployment to the owner's VPS.
- Live NADI heartbeat and provider health on the VPS.

The release fixes the crash proven by the supplied log and changes code pairing readiness; it is not a guarantee of WhatsApp account acceptance or freedom from restrictions.
