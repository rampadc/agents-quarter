import test from "node:test";
import assert from "node:assert/strict";
import {
  preset,
  valid,
  applyPlan,
  blockedSeat,
  snap,
  bounds,
} from "../src/tower/design";
import { approaches, ground } from "../src/tower/plan";
test("Editor snaps to the walking lattice and rejects collisions, the lobby and edges", () => {
  const list = preset([0, 1, 2, 3, 4, 5]);
  assert.equal(snap(397), 400);
  assert.ok(list.every((p, i) => valid(p, list, i)));
  for (const [u, v] of [
    [100, 100],
    [950, 140],
    [1460, 900],
  ])
    assert.equal(valid({ ...list[12], u, v }, list, -1), false);
});
test("Turning a bank rotates its seats and all approaches stay reachable", () => {
  const list = preset([0, 1, 2, 3, 4, 5]);
  const p = list[0];
  p.turn = true;
  assert.deepEqual(bounds(p), [90, 120]);
  applyPlan(list);
  const [u, v] = ground(approaches[0]);
  assert.ok(u > p.u && v < p.v);
  assert.equal(blockedSeat(), -1);
});
