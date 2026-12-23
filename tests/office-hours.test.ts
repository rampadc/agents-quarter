import assert from "node:assert/strict";
import test from "node:test";
import { chooseGestures, hourAt, isLight, isLive, lampLit, lastSeen, pairKey, phaseAt, type Gesture } from "../src/game/office-hours";
import type { WorkerSignal } from "../src/game/simulation";

const worker = (changes: Partial<WorkerSignal>) => ({ status: "implementing", provider: "codex", attention: null, completion: null, ...changes }) as WorkerSignal;

test("rooms follow the clock, and a preview overrides it", () => {
  assert.deepEqual([0, 5.4, 5.5, 6.9, 7, 16.9, 17, 19.4, 19.5, 23.9].map(phaseAt),
    ["night", "night", "dusk", "dusk", "day", "day", "dusk", "dusk", "night", "night"]);
  const morning = new Date(2026, 11, 2, 9, 30);
  assert.equal(hourAt("clock", morning), 9.5);
  assert.equal(phaseAt(hourAt("night", morning)), "night");
  assert.ok(isLight("dusk") && !isLight("toString") && !isLight(null));
});

test("a lamp needs evidence that somebody is there", () => {
  assert.equal(lampLit(worker({}), true), true);
  assert.equal(lampLit(worker({ status: "planning" }), true), true);
  assert.equal(lampLit(worker({ status: "waiting for human input", attention: "question" as never }), true), true);
  for (const status of ["disconnected", "completed", "idle", "inactive", "interrupted"] as const)
    assert.equal(lampLit(worker({ status }), true), false, status);
  assert.equal(lampLit(worker({}), false), false, "nothing is known once the connection is lost");
});

test("history being loaded is never acted out", () => {
  const now = Date.parse("2026-12-02T02:13:00Z");
  assert.equal(isLive({ occurredAt: "2026-12-02T02:12:30Z" }, now), true);
  assert.equal(isLive({ occurredAt: "2026-12-02T02:17:00Z" }, now), false, "a clock that runs ahead cannot keep it live");
  assert.equal(isLive({ occurredAt: "2026-12-02T02:11:00Z" }, now), false);
  assert.equal(isLive({ occurredAt: "not a date" }, now), false);
});

test("gestures are rare, never doubled up, and never distract somebody who needs you", () => {
  const rested = new Map<string, number>();
  const playing: Gesture[] = [];
  const choose = (pairs: Array<readonly [string, string]>, elapsed: number, busy: string[] = []) =>
    chooseGestures(pairs, { playing, rested, busy: (id) => busy.includes(id), elapsed, now: elapsed, lasts: 2 }).map(({ ids }) => ids.join(""));
  assert.deepEqual(choose([["a", "b"], ["b", "a"], ["b", "c"], ["c", "d"], ["e", "f"]], 0), ["ab", "cd"]);
  assert.deepEqual(choose([["a", "b"]], 0, ["b"]), []);
  rested.set(pairKey(["b", "a"]), 0);
  assert.deepEqual(choose([["a", "b"]], 59), []);
  assert.deepEqual(choose([["a", "b"]], 60), ["ab"]);
  playing.push({ ids: ["a", "x"], until: 100 });
  assert.deepEqual(choose([["a", "b"], ["c", "d"], ["e", "f"]], 99), ["cd"]);
});

test("a desk that went quiet on another day says which day", () => {
  const at = new Date(2026, 11, 2, 2, 13);
  assert.match(lastSeen(at.toISOString(), at), /^last seen \d/);
  assert.match(lastSeen(at.toISOString(), new Date(2026, 11, 5, 9)), /^last seen .*Dec.*, /);
});
