import test from "node:test";
import assert from "node:assert/strict";
import {
  allocate,
  defaults,
  FloorSeats,
  type Request,
} from "../src/tower/seating";
const solo: Request = { id: 3, team: "Engineering" };
const design: Request[] = [4, 5].map((id) => ({
  id,
  team: "Design",
  group: "review",
}));
test("A hot-desker moves once and the coordinator and subagent take adjacent seats", () => {
  const first = allocate([solo], defaults, new Map());
  assert.equal(first.get(3), 0);
  const group = allocate([solo, ...design], defaults, first);
  assert.equal(group.get(3), 6);
  assert.deepEqual([group.get(4), group.get(5)], [0, 1]);
  assert.deepEqual(allocate([solo, ...design], defaults, group), group);
});
test("A full floor keeps incumbents and queues arrivals", () => {
  const incumbents: Request[] = Array.from({ length: 72 }, (_, n) => ({
    id: 20 + n,
    team: "Engineering",
  }));
  const existing = allocate(incumbents, defaults, new Map());
  const full = allocate([...design, ...incumbents], defaults, existing);
  assert.deepEqual(full, existing);
  assert.equal(new Set(full.values()).size, 72);
});
test("Reservations constrain assignments, releasing a reservation admits waiting workers", () => {
  const f = new FloorSeats(defaults.map(() => "Engineering"));
  for (let i = 0; i < 300; i++) f.update(i / 12);
  assert.equal(f.plan.size, 1);
  assert.equal(f.update(25)[1].status, "Waiting for desk");
  f.policy[0] = "Design";
  for (let i = 301; i < 465; i++) f.update(i / 12);
  assert.equal(f.occupied.size, 3);
  assert.deepEqual(new Set(f.occupied.values()), new Set([0, 1, 6]));
  assert.equal(f.update(42)[0].pose, "laptopWalk");
  assert.equal(f.occupied.size, 0);
});
test("A coordinator and three subagents share a single six-seat bench when a solo user can move", () => {
  const plan = allocate(
    [solo, ...design, ...design.map((r) => ({ ...r, id: r.id + 2 }))],
    defaults.map(() => "Hot desk"),
    new Map([[3, 0]]),
  );
  assert.deepEqual(
    new Set([4, 5, 6, 7].map((id) => plan.get(id))),
    new Set([0, 1, 2, 3]),
  );
  assert.ok(plan.get(3)! >= 4);
});
test("A worker releases the old place before arriving at the new one", () => {
  const floor = new FloorSeats([...defaults]);
  for (let frame = 0; frame < 192; frame++) floor.update(frame / 12);
  assert.equal(floor.occupied.get(3), 0);
  floor.update(16);
  assert.equal(floor.occupied.has(3), false);
  for (let frame = 193; frame < 336; frame++) floor.update(frame / 12);
  assert.equal(floor.occupied.get(3), 6);
  assert.equal(floor.occupied.get(4), 0);
  assert.equal(floor.occupied.get(5), 1);
});
