import assert from "node:assert/strict";
import test from "node:test";
import { spatialMix } from "../src/tower/spatial";
import type { AudibleWorker } from "../src/game/office-audio";

const typist: AudibleWorker = {
  id: "one",
  position: { x: 5, y: -10 },
  pose: "type",
};
test("Tea room excludes distant desks, while approaching a desk increases its gain", () => {
  assert.deepEqual(spatialMix([typist], -11, -11, 3.85, 6), []);
  const level = (x: number, extent: number) =>
    spatialMix([typist], x, -10, extent, 8)[0].level!;
  assert.ok(level(5, 2) > level(5, 6));
  assert.ok(level(5, 6) > level(1, 6));
  assert.ok(level(1, 6) > level(-2, 6));
  assert.ok(level(-2, 6) > 0);
});
test("Both movement and typing pan with the isometric screen axes", () => {
  const walker: AudibleWorker = {
    id: "two",
    position: { x: 3, y: -8 },
    pose: "walk",
  };
  const [right, left] = spatialMix([typist, walker], 4, -9, 4, 6);
  assert.ok(right.pan! > 0);
  assert.equal(right.pan, -left.pan!);
  assert.equal(right.level, left.level);
  assert.deepEqual(spatialMix([{ ...walker, pose: "idle" }], 3, -8, 4, 6), []);
});

test("Stationary whiteboard and bubble cues follow their agent and leave quiet rooms silent", () => {
  const nearby = { ...typist, pose: "idle" as const, writing: true };
  const speakers = new Set([nearby.id]);
  const [worker] = spatialMix([nearby], 5, -10, 3, 6, speakers);
  assert.ok(worker.talking && worker.writing && worker.level! > 0);
  assert.equal(worker.pose, "idle");
  assert.deepEqual(spatialMix([nearby], -11, -11, 3, 6, speakers), []);
  assert.equal(
    spatialMix([{ ...nearby, writing: false }], 5, -10, 3, 6, speakers)[0]
      .talking,
    true,
  );
});

test("Whiteboard conversations cannot be heard from the tea room", () => {
  const presenter = {
    ...typist,
    position: { x: -5.44, y: -13.28 },
    pose: "idle" as const,
    talking: true,
    writing: true,
  };
  assert.deepEqual(spatialMix([presenter], -11, -11, 3.85, 6), []);
  assert.equal(spatialMix([presenter], -4, -12.7, 3.1, 5).length, 1);
});
