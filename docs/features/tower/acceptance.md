# Tower acceptance

Use this checklist with the [visual rubric](../../design/visual-review.md). It translates the late-shift brief into reviewable outcomes. The screenshots and recording below are review requirements. Keep a link to the approved art direction in the feature issue.

## Playable slice

Show one furnished Orchid floor at day and night. Start by the lift, walk with the companion past the drinks machine, select A, inspect the question and follow the exchange to B. Return to the room. A reviewer should identify the player, companion and worker on first viewing without narration. Obtain approval before expanding this treatment to the building.

## Reproducible shift

Run offline against an isolated synthetic database. Set the clock to Seoul time, send a separate fresh source heartbeat and replay across midnight. Keep IDs stable when sorting or hiding floors.

| Floor | Work | Companion preset | Workers |
| --- | --- | --- | --- |
| 03 Relay | Incident review | Deep | C, Claude Code |
| 12 Orchid | Engineering | Standard | A, Codex, and B, A's Codex subagent |
| 19 Atlas | Architecture | Deep | D, Codex |
| Ground lobby | Navigation | Quick | None |

| Local time | Event |
| --- | --- |
| 23:48–23:59 | A starts updating a parser, delegates to B (02), and D plans then stops. |
| 00:06 | B hands work back to A (05). Replay 05 once. |
| 02:09–02:12 | C investigates a failed build. B completes “Parser fixture ready”. A begins checking it and asks “Which fixture should be retained?” |
| 02:13 | Inspect A twice. Follow the exchange to B and return. |
| 02:14–02:16 | A starts another turn, completes “Fixture checked”, then receives an explicit native read. Test B's independent dismissal on a separate replay. |

## Required evidence

Attach full screenshots and a continuous walkthrough using the [capture guide](../../design/visual-review.md). Label the revision and link each result to a frame, timestamp or test.

| ID | What the reviewer should see |
| --- | --- |
| T1 · Tower | At 02:13, 03 and 12 show work or pending action. 19 is quiet. The skyline, continuous warm shaft, projecting current floor, lit desk bays and steady question marker read at a glance. Show three floors and the 60-floor stress case. |
| T2 · Room | Compare matched day, dusk and night frames. The lift, two-person aisle, opposing desks, board and break area are recognizable. With HUD and icons hidden, A's light has an identifiable source and is distinguishable from fixed lighting. Check spill across partitions and furniture. |
| T3 · Encounter | Show the approach, worker card, history and return path at desktop and phone widths. Foreground obstructions yield. The companion and controls leave A's portrait, name, question and actions readable. Camera, page and focus recover on return. |
| T4 · Evidence | A's question and B's unread completion stay distinct. Opening history preserves receipts. Both desks show exactly two exchanges, 02 and 05, with direction and time. The new turn clears the question, native read clears A's completion, and dismissing B affects only B. Check pagination and retention with a desk open. |
| T5 · Companion | Travel 12 → 19 → 03 → lobby. Show the same guide and Standard → Deep → Deep → Quick, with reasons and permitted evidence. Travel makes zero inference calls. Ask each built-in question twice. Verify answers, timestamps and evidence links. |
| T6 · Isolation | With a mock model, check actual arguments, missing model, unsupported effort, exhausted budget and timeout. Revoke access during a request and after an answer. Hide Orchid and switch floors. Check for stale replies, previews, notes, workers, counts, lamps and pair evidence. |
| T7 · Motion | Record a verified repeat exchange. The gesture plays once, preserves status and stays suppressed during attention, replay and reduced motion. Show keyboard navigation, immediate inspection, remappable interaction, page changes and interrupted travel. |

## Engineering evidence

- Start empty with outside requests blocked. Verify connection setup, no invented workers, and the original Office after disabling Tower. Check saved settings, hidden identities, history and controls.
- Exercise all 16 chairs, the board and lift by pointer and keyboard. Check the break area, worker 17, a family of five, a moving worker, disconnection, reload and removal of a floor mid-trip.
- Test both providers with representative inputs. Check duplicates, malformed input, unsupported versions, equal IDs across providers, partial reads and rotation where applicable. Exclude a project and check both stored rows and pending queues. Check dummy secrets across storage, logs, transport, UI and model requests.
- With 60 floors and 16 visible workers, report hardware, browser, frame times, memory and retained objects or listeners over 30 trips. Target at least 30 fps. Label synthetic, live and deferred results separately.
