import test from "node:test";
import assert from "node:assert/strict";
import { workerLook, choices } from "../src/tower/wardrobe";
import type { OfficeWorker } from "../src/game/client";

test("Live appearances stay stable across tasks and vary clothes independently of skin tone", () => {
  const sets = new Map<number, Set<number>>();
  for (let seed = 0; seed < 500; seed++) {
    const w = {
      id: String(seed),
      appearance: {
        seed,
        skin: seed % 5,
        hair: (seed >>> 4) % 6,
        clothing: (seed >>> 8) % 6,
      },
    } as OfficeWorker;
    const look = workerLook(w);
    assert.deepEqual(look, workerLook({ ...w, status: "planning" }));
    if (!sets.has(look.skin)) sets.set(look.skin, new Set());
    sets.get(look.skin)!.add(look.outfit);
  }
  for (const set of sets.values())
    assert.equal(set.size, choices.outfit.length);
});
