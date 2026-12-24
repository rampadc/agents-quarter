import test from "node:test";
import assert from "node:assert/strict";
import { deskCycle, entrance, type Point } from "../src/tower/activity";
import { project, approaches, distance, walkable } from "../src/tower/plan";
import { Walker, route, spacing } from "../src/tower/navigation";
import { FloorSeats, defaults } from "../src/tower/seating";

test("Every shared desk has a furniture-clear path from the elevator", () => {
  assert.equal(approaches.length, 72);
  for (const goal of approaches) {
    const path = route(entrance, goal);
    assert.deepEqual(path.at(-1), goal);
    let last = entrance;
    for (const node of path) {
      assert.ok(distance(last, node) < 24);
      assert.ok(walkable(node));
      assert.ok(walkable([(node[0] + last[0]) / 2, (node[1] + last[1]) / 2]));
      for (const chair of approaches)
        if (chair !== goal) assert.ok(distance(node, chair) >= spacing);
      last = node;
    }
  }
});
test("Repeated desk handoffs stay clear of other workers, furniture and the returning chair", () => {
  const floor = new FloorSeats(defaults, true);
  const trace: Point[][] = [];
  for (let tick = 0; tick < 112 * 12; tick++) {
    const t = tick / 12;
    const { worker, chair } = deskCycle(t);
    const w: Point = [worker.x, worker.y];
    assert.ok(walkable(w), "Desk worker at " + t);
    const others: Point[] = [
      entrance,
      [239, 535],
      [914, 832],
      [1068, 598],
      w,
      chair,
    ];
    const people = floor.update(t, others);
    const frame: Point[] = [];
    for (const { x, y } of people) {
      const point: Point = [x, y];
      assert.ok(walkable(point), "Blocked at " + point);
      for (const q of others)
        assert.ok(distance(q, point) >= spacing, "Overlap at " + t);
      others.push(point);
      frame.push(point);
    }
    if (tick % 672 === 360) assert.equal(floor.occupied.size, 15);
    if (tick % 672 === 650) assert.equal(people[2].status, "Design review");
    trace.push(frame);
  }
  const again = new FloorSeats(defaults, true);
  for (let tick = 0; tick < trace.length; tick++) {
    const t = tick / 12,
      { worker, chair } = deskCycle(t);
    const a = again.update(t, [
      entrance,
      [239, 535],
      [914, 832],
      [1068, 598],
      [worker.x, worker.y],
      chair,
    ]);
    assert.deepEqual(
      a.map(({ x, y }) => [x, y]),
      trace[tick],
    );
  }
});

test("Head-on walkers yield, detour and both finish in the same aisle", () => {
  const start = project(400, 1010),
    end = project(400, 1200);
  const a = new Walker(start),
    b = new Walker(end);
  for (let tick = 0; tick < 90; tick++) {
    a.advance(end, 17, [b.position]);
    assert.ok(distance(a.position, b.position) >= spacing);
    b.advance(start, 17, [a.position]);
    assert.ok(distance(a.position, b.position) >= spacing);
  }
  assert.deepEqual(a.position, end);
  assert.deepEqual(b.position, start);
});
