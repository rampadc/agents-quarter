# 1. How visitors walk

Date: 2026-12-23. Status: accepted.

## Decision

Held keys move the visitor smoothly and slide along furniture. A click follows the tile route. The companion follows the visitor's trail by distance. The code is `src/game/walk.ts`.

## Why

We built three walkers to one contract and ran each through the same scorer, `tests/support/walk-score.ts`. All three reached every chair, board and lift, so the choice came from what a player would notice.

| | Whole tiles | Free movement | Smooth keys, tile clicks | Built |
|---|---|---|---|---|
| Turns per second with one key held | 4 | 0 | 0 | 0 |
| Trapped in a side gap | no | yes | yes | no |
| Companion reversals while you stand still | 0 | 0 | 350 | 0 |
| Furthest the companion fell behind, in tiles | 2.4 | 3.8 | 2.3 | 2.3 |
| Microseconds per step | 7 | 46 | 2 | 2 |
| Lines of code | 175 | 301 | 137 | about 200 |

We started from the third and took two rules from the others. The companion never closes in when it is already near. A key held for a while walks past a dead end, and a fresh press turns into it.

The room is drawn at an angle, so one letter key points diagonally across the floor. The movement workers already used reached 7% of places with one key at a time.

## Consequences

- Holding a key against a desk slides you along it at about 2.8 tiles a second. Stopping at one exact desk is easier with a click or **Walk here**.
- Clicks turn square corners. Free movement was 6% shorter and took 20 times the work per step.
- `tests/walk.test.ts` fails if any of these qualities is lost.
