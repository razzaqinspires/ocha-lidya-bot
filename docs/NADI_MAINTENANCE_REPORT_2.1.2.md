# NADI / Artificial Consciousness maintenance report — v2.1.2 paired with Ocha v1.10.62

## Scope

This is a pairing and regression report. AC/NADI v2.1.2 Python source and HTTP API v1 are unchanged for Ocha v1.10.62. The maintenance task changes Ocha-side configuration event serialization, storage path resolution, group mute observability, and private Native Flow capability gating. It does not change RASA appraisal equations, NEURO modulation, KEHENDAK deliberation, MIMPI consolidation, INTEROCEPTION integration, NADI heartbeat, memory ledger, privacy boundaries, or HTTP route contracts.

## Interface boundaries

- Group mute preferences are Ocha configuration state (`features.groupsMuted` and `features.groupMuteOverrides`), not NADI state.
- `.setmenu` preferences are Ocha configuration state (`config.menu`) and do not belong to the AC subsystem.
- NADI remains a separate component and is not used to persist WhatsApp group metadata or bot menu preferences.
- `data/group-metadata.jsonl` is a metadata cache only; it is not the source of mute overrides.

## Validation

- `python -m py_compile ac/*.py`: PASS.
- `python selftest.py`: 8/8 PASS.
- `python test_prime.py`: 10/10 PASS.
- AC server isolation/bridge checks: 5/5 PASS.
- Ocha loopback NADI HTTP API v1 integration: 1/1 PASS in the Ocha test group.

## Limitations

No AC source algorithm or schema change is claimed. Tests are local and do not establish live VPS behavior, external access, or WhatsApp connectivity. Mood/affect variables remain synthetic computational proxies; they do not establish subjective experience.
