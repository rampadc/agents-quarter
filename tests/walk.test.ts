import assert from "node:assert/strict";
import { test } from "node:test";
import { createWalk } from "../src/game/walk";
import { scoreFeel, scoreWalk } from "./support/walk-score";

test("every chair, board and lift is reached by click, by two keys and by one key", () => {
  const { failures, clickReach, twoKeyReach, oneKeyReach, insideFurniture, companionInside, ...score } = scoreWalk(createWalk);
  assert.deepEqual(failures, []);
  assert.deepEqual([clickReach, twoKeyReach, oneKeyReach, insideFurniture, companionInside], [100, 100, 100, 0, 0]);
  assert.ok(score.detour <= 1.05, `detour ${score.detour}`);
  assert.ok(score.companionLagMax < 3, `lag ${score.companionLagMax}`);
  assert.ok(score.companionOverlap < 1, `overlap ${score.companionOverlap}`);
  assert.ok(score.turnSeconds < 0.1, `turn ${score.turnSeconds}`);
});

test("walking feels steady with one key held, and the companion rests when the visitor does", () => {
  const { deskSlideTiles, ...feel } = scoreFeel(createWalk);
  assert.deepEqual(feel, { zigzagTurnsPerSecond: 0, trappedInSideGap: false, restlessTiles: 0, restlessReversals: 0 });
  assert.ok(deskSlideTiles < 3, `slides ${deskSlideTiles} tiles a second along a desk`);
});
