# Menu Workload Tracker and Recommendation Worker — v1.10.63

## Responsibilities

- `src/core/plugin-execution.js` records a command only after the registered plugin's `execute()` completes successfully and only when global menu analytics is enabled.
- `src/core/menu-workload-tracker.js` handles explicit per-user opt-in, HMAC pseudonymization, bounded local persistence, retention, opt-out and reset.
- `src/core/menu-recommendation-worker.js` runs deterministic scoring inside a Node worker thread. It receives candidate descriptors plus a bounded sample of pseudonymous command/category/time events. It receives no raw sender JID, incoming message body, command arguments, or private conversation context.
- `src/plugins/general/menu.js` obtains current registry candidates and asks the tracker for the top three recommendation records before rendering the main or category card.

## Data and privacy contract

The tracker is enabled globally by the owner setting `config.menu.analytics.enabled`, but each user remains individually opted out until using `.menu privacy on`. `.menu privacy off` deletes that user's retained events and removes the opt-in. `.menu privacy reset` deletes history while retaining opt-in state. The owner can stop collection for everyone with `.setmenu analytics off`. Users can inspect their state using `.menu privacy status`.

A random 32-byte local key is created at `data/private/menu-analytics.key` with mode `0600`; records are written atomically to `data/private/menu-analytics.json` with directory mode `0700` and file mode `0600`. User identity is converted to HMAC-SHA-256 before storage. Only `userKey`, command identifier, category, event kind and Unix-millisecond timestamp are retained. Data is pruned after 30 days and bounded to 5,000 events, 2,000 pseudonymous users and 50 events per user. The tracker does not persist message content, arguments, display names, unmasked JIDs or model prompts. Public text fallback also suppresses `cta_copy.copy_code`; only the button label is shown, so copy payloads are not echoed into chat text.

## Recommendation score

The worker computes a deterministic local score from: the user's own command frequency, category affinity, exponentially decayed global command recency, a small unseen-command exploration boost, and a penalty for commands used within the last six hours. The output is a ranked list of command descriptors with a numerical score. No remote LLM or external analytics endpoint is called. This component is an explainable recommendation worker, not an autonomous agent that reads private messages.

## Flow

```mermaid
flowchart TD
  MSG[Incoming command] --> GATE[Plugin execution policy]
  GATE --> EXEC[Plugin execute succeeds]
  EXEC --> OPT{Global analytics on?}
  OPT -- no --> END[No tracking]
  OPT -- yes --> CONSENT{User opted in?}
  CONSENT -- no --> END
  CONSENT -- yes --> HMAC[HMAC identity locally]
  HMAC --> STORE[Atomic bounded local event store]
  MENU[Menu request] --> REG[Active plugin registry]
  REG --> CAND[Visible command candidates]
  STORE --> SNAP[Recent pseudonymous events]
  CAND --> WORKER[Worker thread scorer]
  SNAP --> WORKER
  WORKER --> RANK[Top recommendations]
  RANK --> CARD[Native Flow menu card]
  CARD --> FALLBACK[Text fallback if private Native Flow unavailable]
```

## Source and tests

| Component                    | Source                                                                     | Tests                                                                   |
| ---------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Successful command hook      | `src/core/plugin-execution.js` / `executeRegisteredPlugin()`               | `test/plugin-execution-workload.test.js` and menu tracker tests         |
| Persistence, opt-in and HMAC | `src/core/menu-workload-tracker.js`                                        | `test/menu-workload-tracker.test.js`                                    |
| Ranking worker               | `src/core/menu-recommendation-worker.js` / `rankMenuRecommendations()`     | `test/menu-workload-tracker.test.js`                                    |
| Main and category menu       | `src/plugins/general/menu.js` / `buildMenuButtonModel()`, `sendMenuPage()` | `test/menu-buttons.test.js`, `test/menu-serializer-builder.test.js`     |
| Button adapter               | `src/core/native-flow-ui.js` / `sendNativeFlowCard()`                      | `test/native-flow-ui.test.js`, `test/public-serializer-buttons.test.js` |
| Text fallback                | `src/private-runtime/public-serializer.js` / `TextButtonBuilder`           | `test/public-serializer-buttons.test.js`                                |
| Owner analytics switch       | `src/plugins/owner/setmenu.js` / `execute()`                               | `test/menu-settings.test.js`, `test/menu-design-settings.test.js`       |

## Operational status

`TESTED` locally with Node tests and a mocked ButtonBuilder contract. Actual Native Flow delivery must be tested using the integrity-verified private runtime and an authenticated WhatsApp session. User-level recommendations start only after opt-in; no claim is made that this worker understands unstructured natural-language content.
