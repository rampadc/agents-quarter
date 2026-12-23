# Verification record

## Windows and Codex Desktop

On 5 December 2026, a clean install and production build passed on Windows with Node.js 22.20.0. The test suite passed 69 tests and skipped one POSIX-only hook spool test. Codex Desktop `0.173.0-alpha.4.1` was detected and read-only import scanned 13 rollouts, accepted 240 events and populated eight Codex workers in a disposable data directory. The current project was present and all eight workers had model metadata.

Edge rendered both development and production builds and imported sessions through the Connections tab. It passed the four-seat browser fixture for physical selection, reconnects, observed messages, planning, dismissal and continued work. The README screenshot and desk close-up were captured from synthetic fixtures. Windows uses read-only session import. The optional hook installer targets macOS and Linux.

All **69 automated tests**, strict TypeScript checking and the production build passed. The Phaser bundle retains a size advisory (about 480 KiB gzip). The tests cover event validation and ordering, snapshots and retention, source identity and delegation, privacy and exclusion, path routing, room navigation and reservations, WebSocket/bootstrap races and reconnection, model metadata, safe hook setup, optional MCP authentication, project-catalogue compatibility and naming.

## Current observer UI

Independent **GPT-6.1 Terra** observer checks passed at desktop widths of 1440 and 1920 pixels and mobile width 390 pixels. Checks covered the collapsible organisation/project tree and checkboxes, the top-right Phaser elevator and its `E` shortcut, project navigation with Page Up/Page Down, Seats worker pagination, read-only provider/model/raw reasoning metadata, removal of creation and demo controls, the caret behavior, and the empty/offline state. No fake offline workers appeared. Observer screenshots use the `screenshots/observer-*` prefix. The nine reproducible observer browser checks passed. Live development and production previews both connected and opened the elevator without uncaught browser errors.

`scripts/verify-observer.ts` exercises the current UI with explicitly disposable fixtures. Do not point it at a working database. The historical `scripts/verify-game.ts` covers an older demo and wardrobe UI and is stale for current verification.

## Local Codex evidence

Read-only local rollout checks observed session IDs, parent links, task/tool lifecycle and available raw model/reasoning settings. `sessionTitle` is distinct from the true task; safe dedicated metadata names are preferred where available, and missing model settings remain unknown. The UI periodically refreshes observed data and supplies a readable fallback for cryptic source IDs. A final local scan contained 42 workers with model and reasoning values, one dedicated chat title and zero cryptic Codex hex display names. These observations are version-specific and do not establish global desktop/cloud telemetry.

The native Codex project tool and read-only desktop catalogue matched project IDs, current names and roots in the historical catalogue integration checks. That evidence concerned project naming and floor mapping, not the current observer-only controls. Likewise, earlier checks of demo playback, wardrobe composition and configurable identity features describe legacy behavior and should not be read as current UI capabilities.

## Independent privacy and performance evidence

A targeted **GPT-6.2 Astra** review reproduced and verified fixes for hidden/ignored shared-root activity being misrouted through a visible parent. Regression tests keep independent sessions, child sessions and pathless follow-ups private. **GPT-6.2 Sol** independently reviewed project-name synchronisation and local backend privacy/authentication paths; concrete findings were fixed and regression-tested. These backend findings remain relevant to the retained service.

Historical rendering measurements used Phaser Canvas 2D on a local Apple M1 Max: about 60 FPS at 2560×1440 with five workers and with 12 visible workers out of 100 tracked across nine room pages. Hardware-enabled Chrome measured about 60 FPS at 3840×2160; software-only 4K was 25–30 FPS. These are past local measurements, not a guarantee for current devices or all workloads.

The historical wardrobe PNG export decoded correctly and a custom uniform rendered its requested colour. Wardrobe and model-classification features are not part of the current observer UI.

## Boundaries

No live Codex hooks were installed, no Codex project names/configuration were changed by this application, no inference was requested for visualisation, and no public hosting or tunnel was created. Optional hooks were tested in isolated temporary locations and a separate local Codex instance. Remote Dots/MCP Events and global desktop/cloud execution visibility remain unverified or unavailable; see the integration guide. Legacy backend demo/custom APIs remain, but are not exposed by the current UI.

## Agent lifecycle and attention update

GPT-6.1 Terra verified synthetic fixtures with intercepted API and WebSocket traffic: actual request details and per-worker history, 35 delayed-response samples with steady checkboxes, unread completion persistence after departure and local read acknowledgement, right-aligned elevator counts, staged room/desk expansion, planning workers, and pack/cleanup departure. The reproducible script is `scripts/verify-agent-lifecycle.ts`; it does not write to the working database. Five focused game tests cover staged-width desk reachability and display/notification semantics.

Native Codex receipts supply unread state where available. Historical completions without receipts remain in History; new observed completions can create local unread notifications. Opening Codex history in the game does not acknowledge a Codex chat. Codex read receipts determine when its worker may leave. Questions and completion excerpts are bounded and concealed by privacy mode; missing provider details are stated explicitly.

## Native-read departure correction

All 54 tests and the production build passed. Independent GPT-6.1 Terra browser fixtures verified hidden-project Show & enter, excluded/ignored protection, completed unread presence beyond 11 seconds and across reload/floor changes, no Codex read request from game History, departure and desk cleanup after a simulated native read update, and project/stopped-reason details for interrupted workers, without page errors. `scripts/verify-unread-presence.ts` intercepts every API and WebSocket request; it does not test the real desktop interaction. Backend tests separately verify native receipt authority, ancestor completion reads, malformed receipts, and stale stopped-worker expiry.

The rendered lifecycle regression also exercised an actual mouse click on the blue bubble, no History acknowledgement requests for Codex, and packed-pose persistence through reconnects and desk-page changes. Both live preview URLs entered the requested agents-quarter project without browser errors.

## Explicit Plan mode, furniture and subagent dismissal

All 55 tests and the production build passed. Planning now follows explicit Plan mode, including active tool work in that mode; ordinary analysis stays Working at its desk. Seven layout/world tests cover board correspondence, staged reachability and worker presence. Independent GPT-6.1 Terra fixtures verified normal analysis at the desk, explicit planning at visible boards, matching subagent dismissal and parent links, and root chats remaining unread until native read. The final chair/typing pose and boards were visually reviewed, and the small room hides the lounge table until it fits. Fixtures in `scripts/verify-plan-and-dismiss.ts` intercept all API and WebSocket traffic; they do not dismiss actual chats.

## Shared teams, communication and continued conversations

The 63-test suite and production build passed. Four paired workbenches with navy partitions hold up to eight agents per page; rendered fixture review led to reducing the initial twelve-agent density. Grouped seat tests retain parent relationships and verify shared-desk route reachability, overflow, and stable surviving seats. The lifecycle verifier passed native-read gating, packed-state retention, actual door departure and no historical respawn.

The Reveal endpoint returned valid JSON directly and through Vite during read-only investigation. The reported intermittent parse failure was not reproduced. Client tests cover empty, malformed/non-JSON and no-content replies, with clear retry errors. Manage hidden agents now explains restoration and preserves project visibility. Backend route tests cover visible-project-only hidden management and exact-current-child dismissal.

A newer task in the same conversation retains worker identity and sets the older result to `completion.current:false`. Both live preview URLs rendered a resumed real conversation without packing or showing the old completion caption. Old results remain in History. Observed Codex SubAgentActivity interactions supply only a counterpart identity for brief paired bubbles; bodies are not collected, and existing snapshots do not replay chats.

The final isolated `scripts/verify-team-room.ts` passed paired desk selection, two-page team layout, observed-only speech bubbles, hidden management retry and visibility preservation. A separate focused `scripts/verify-team-dismiss.ts` passed actual UI dismissal for completed, idle and interrupted children, each walking out while its parent remained, plus reload persistence. This separates the dismissal checks from the combined fixture’s inspector sequencing issue.

## Opposing hotdesk islands

All 64 tests passed. The new geometry reserves four complete 2×2 table footprints with opposing seats and equipment anchors; all seats can reach their planning board and entrance at each room width. Dedicated front/back seated animation sources and monitor/chair variants make workers face across a single surface. The shared surface remains after one member leaves. Independent GPT-6.1 Terra fixture checks passed physical selection on both sides, paired messages, planning/return, native-read departure and retained table behavior. `scripts/verify-desk-islands.ts` intercepts all API and socket traffic. Final fixture room and closeup screenshots are under `screenshots/fixture-desk-island*`.

## Four agents per island

All 69 automated tests and the production build passed. Geometry tests cover all sixteen seats, opposed anchors, staged routes to and from the entrance, interleaved family discovery, late lead arrival, release/consolidation and pagination. Independent GPT-6.1 Terra review of `scripts/verify-four-seat-islands.ts` passed a 16-agent mocked fixture: four visible workers and monitors per continuous island, four physical selections, family grouping through reorder/reconnect, observed messaging, planning, a dismissed member leaving three seats and table intact, new-task resumption, and adjacent overflow for seven-person families. Lounge furniture was removed to keep foreground chairs visible. Fixtures intercept all API and WebSocket traffic. Screenshots: `screenshots/fixture-four-seat-islands.png` and `screenshots/fixture-four-seat-island-closeup.png`.

## Tower view

`npm run build && npx tsx scripts/verify-tower.ts` starts the built app on a temporary database with polling off, a clock fixed at 02:13 and outside requests blocked. It covers the late-shift story in `tests/fixtures/late-shift.ts`, keyboard and pointer travel, search, focus, sixty floors and turning Tower off. `scripts/verify-visitors.ts` does the same for walking, the companion and the lobby, in a full room of sixteen. `scripts/verify-desk.ts` covers the desk inspector, paged history, the last-visit marker and privacy. `scripts/verify-guide.ts` covers the companion's answers and a stand-in model. `scripts/verify-night.ts` covers light, lamps and gestures. `scripts/verify-resilience.ts` covers paging, interrupted walks, reconnection, hiding a floor and planted secrets. All data is synthetic. Captures go to `screenshots/`, which Git ignores.

### Results on 23 December 2026

Run on an Apple M4 Pro with Node.js 22.24.0 and headless Chrome 159. All data was made up. Nothing here was checked against live Codex or Claude Code sessions, or a real model.

| Area | Result | Evidence |
|---|---|---|
| Cold start | Pass | `verify-tower.ts`: an empty building invents nobody and sends nothing outside |
| Midnight | Pass | `verify-tower.ts`, `verify-desk.ts`, `tests/shared-history.test.ts`: a question, a separate completion, and a repeated event counted once |
| Movement | Pass | `verify-visitors.ts`: 16 chairs, the boards and the lift by pointer, and a sample by keyboard. `verify-resilience.ts`: 17 workers with a family of five, over several pages |
| Inspection | Pass | `verify-desk.ts` |
| Companion and cost | Pass with a stand-in model | `tests/guide.test.ts`, `verify-guide.ts` |
| Isolation | Pass | `verify-resilience.ts`, `tests/guide.test.ts`, `tests/privacy-routing.test.ts` |
| Reader | Pass | `integrations/codex/codex.test.mjs`, `integrations/claude-code/claude-code.test.mjs`: split, repeated, replaced, damaged and unknown-version records |
| Redaction | Pass | `verify-resilience.ts` looks for planted secrets in the database files, the socket, the page and the model request |
| Resilience | Pass | `verify-resilience.ts` |
| Visual | Not accepted | The maintainer's review of `dc4ea10` asked for changes to the tower, the lighting and the desk scene. They wait for an agreed art direction |
| Scale | Pass | See below |
| Rollback | Pass | Turning Tower off restores the room. Seven older browser scripts behave the same as on `main` |

### Behaviour changed after the first review

Each check below fails on `dc4ea10` and passes now.

| Behaviour | Coverage |
|---|---|
| Taking a model's access away clears the answer, records and draft, and stops a waiting question | `verify-guide.ts`, with a stand-in model |
| Asking the same built-in question twice keeps an answer on screen | `verify-guide.ts`, for "What changed?" and "Who worked together?" |
| Expired events leave an open desk that was read to its oldest page | `verify-desk.ts` with three pages, `tests/backend.test.ts` for the page boundaries |
| The companion's label, the worker's card and the worker stay clear of each other | `verify-visitors.ts` at 1440×900, 1280×720, 768×1024 and 390×844. On the phone the card still covers the menu buttons until it is closed |
| One press turns Tower on, opens it and is remembered | `verify-tower.ts` |
| Clicks alone lead to workers on other floors, with changes of mind mid-walk | `verify-visitors.ts`: Tower, C on Relay, A on Orchid, then B from the row of portraits and A on the floor |

`scripts/measure-tower.ts` opens 60 floors with 16 workers in the room. It drew 62 frames a second on the full floor and with the tower open, and 48 while changing floor four times a second. The slowest frame was 163 ms, when 16 avatars are drawn on arrival. The page held 9.2 MB after a warm-up, 9.9 MB after 30 trips and 10.6 MB after 60. Scene objects, textures, page nodes and listeners did not grow.

Not verified: live sessions, Ollama, LM Studio or llama.cpp, a visible browser window, slower computers, Windows, and sessions left open for hours. `scripts/verify-agent-lifecycle.ts` fails in the same place on `main`. `scripts/verify-observer.ts` and `scripts/verify-game.ts` were not run.

## Checks before every commit

`npm run check` runs lint, types, module boundaries, unit tests, the dependency audit, the five Tower browser checks and Semgrep at the same time. Nothing runs it for you, so run it before you push.

- `eslint-suppressions.json` counts lint faults that predate the config. New faults fail. After fixing an old one, run `npx eslint . --prune-suppressions`.
- Files stay under 400 lines, apart from the older ones listed in the suppressions.
