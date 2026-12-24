import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 as V } from "three";
import { FloorGrid, Visitors } from "../src/tower/visitors";
import { signal } from "../src/tower/signals";
import type { OfficeWorker } from "../src/game/client";

test("Click routes and the following assistant go around furniture and stop", () => {
  const grid = new FloorGrid();
  grid.block(-9, -3, 3, 5);
  grid.block(-2, -3, 4, 2, Math.PI / 2);
  const pair = new Visitors(grid);
  const [me, assistant] = pair.people;
  const end = new V(1, 0.012, -3);
  pair.go(end);
  for (let i = 0; i < 180; i++) {
    pair.step(new V());
    for (const person of pair.people) assert.ok(grid.free(person.pos));
  }
  assert.ok(me.pos.distanceTo(end) < 0.15);
  assert.ok(me.pos.distanceTo(assistant.pos) < 1.1);
  assert.ok(me.pos.distanceTo(assistant.pos) > 0.55);
  assert.ok(!me.moving && !assistant.moving);
});
test("Manual movement cancels a click route and stops short of a wall", () => {
  const pair = new Visitors();
  pair.grid.block(-10, -3, 1, 6);
  pair.go(new V(10, 0, 10));
  for (let i = 0; i < 60; i++) pair.step(new V(1, 0, 0));
  const pos = pair.people[0].pos.clone();
  assert.ok(pos.x < -10.75 && pos.x > -11.1);
  pair.step(new V());
  assert.deepEqual(pair.people[0].pos, pos);
  assert.equal(pair.path.length, 0);
});
test("Completed turns leave the overhead marker clear whether read or unread", () => {
  const worker = { status: "completed" } as OfficeWorker;
  for (const unread of [true, false]) {
    const completed = {
      ...worker,
      completion: { id: "result", message: null, unread },
    };
    assert.equal(signal(completed, false), "");
    assert.equal(signal(completed, true), "…");
  }
});
test("Communication and action markers can appear together", () => {
  const w = { status: "waiting for human input" } as OfficeWorker;
  assert.equal(signal(w, false), "?");
  assert.equal(signal(w, true), "? …");
  const approval = {
    ...w,
    attention: { kind: "approval" as const, message: null, tool: null },
  };
  assert.equal(signal(approval, false), "!");
  assert.equal(signal({ ...w, status: "failed" }, false), "!");
  assert.equal(signal({ ...w, status: "blocked" }, true), "! …");
  assert.equal(signal({ ...w, status: "collaborating" }, false), "…");
  assert.equal(signal({ ...w, status: "implementing" }, false), "");
});
