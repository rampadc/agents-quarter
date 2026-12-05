import test from "node:test";
import assert from "node:assert/strict";
import {
  createWorkers,
  stepWorkers,
  obstacles,
  roomWidth,
  roomHeight,
} from "../src/game/simulation";
import { key } from "../src/navigation";
test("the room preview has exactly two workers and safe deterministic movement", () => {
  const first = createWorkers(),
    second = createWorkers();
  let walking = false,
    atBoard = false,
    atCoffee = false;
  for (let i = 0; i < 7200; i++) {
    stepWorkers(first, 1 / 60);
    stepWorkers(second, 1 / 60);
    assert.equal(first.length, 2);
    for (const w of first) {
      assert.ok(
        w.position.x >= 0 &&
          w.position.x < roomWidth &&
          w.position.y >= 0 &&
          w.position.y < roomHeight,
      );
      if (Number.isInteger(w.position.x) && Number.isInteger(w.position.y))
        assert.ok(!obstacles.has(key(w.position)));
      walking ||= w.pose === "walk";
      if (w.id === "mara" && w.position.x === 4 && w.position.y === 1)
        atBoard = true;
      if (w.id === "pip" && w.position.x === 0 && w.position.y === 5)
        atCoffee = true;
    }
    assert.notEqual(key(first[0].position), key(first[1].position));
  }
  assert.deepEqual(first, second);
  assert.ok(walking);
  assert.ok(atBoard);
  assert.ok(atCoffee);
});
