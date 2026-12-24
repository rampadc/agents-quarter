import test from "node:test";
import assert from "node:assert/strict";
import type { OfficeWorker, OfficeClient } from "../src/game/client";
import { Shifts, resting, chairFrames } from "../src/tower/shift";
import { pendingUpdates, dismissUpdates } from "../src/game/dismiss";

function agent(id: string, status = "implementing") {
  return { id, status, provider: "codex", type: "subagent" } as OfficeWorker;
}
function done(id: string) {
  return {
    ...agent(id, "completed"),
    completion: {
      id: "update-" + id,
      message: null,
      unread: true,
      current: true,
    },
  };
}
test("Existing work starts seated, new arrivals walk once and keep their chair through reordering", () => {
  const floor = new Shifts(() => 20, 2);
  const a = agent("a"),
    b = agent("b");
  floor.sync([a, done("old")], true);
  assert.equal(floor.actors.size, 1);
  assert.equal(floor.actors.get("a")!.step, 20 + chairFrames);
  floor.sync([b, a]);
  for (let i = 0; i < 25; i++) floor.tick();
  floor.sync([a, b]);
  assert.equal(floor.actors.get("b")!.step, 25);
  assert.equal(floor.actors.get("b")!.seat, 1);
  for (let i = 0; i < 200; i++) floor.tick();
  assert.equal(floor.actors.get("b")!.step, 20 + chairFrames);
  floor.sync([b, done("a"), agent("c")]);
  floor.tick();
  assert.equal(floor.actors.get("a")!.step, 19 + chairFrames);
  assert.ok(!floor.actors.has("c"));
  for (let i = 0; i < 19 + chairFrames; i++) floor.tick();
  assert.ok(!floor.actors.has("a"));
  assert.equal(floor.actors.get("c")!.seat, 0);
  assert.equal(floor.actors.get("c")!.step, 0);
  assert.ok(resting(agent("b", "waiting for human input")));
  floor.sync([b, agent("c")], true);
  assert.equal(floor.actors.get("c")!.step, 20 + chairFrames);
});
test("A short job turns around partway down the aisle", () => {
  const floor = new Shifts(() => 50, 1);
  floor.sync([agent("a")]);
  for (let i = 0; i < 6; i++) floor.tick();
  floor.sync([]);
  for (let i = 0; i < 6; i++) floor.tick();
  assert.equal(floor.actors.size, 0);
});
test("Bulk dismissal targets current subagent completions and reports stale IDs", async () => {
  const stale = done("old");
  stale.completion.current = false;
  const items = pendingUpdates([
    done("a"),
    done("b"),
    stale,
    agent("busy"),
    { ...done("hidden"), hidden: true },
    { ...done("main"), type: "employee" },
  ] as OfficeWorker[]);
  const sent: string[] = [];
  const client = {
    request: async (path: string, data: { id: string }) => {
      sent.push(path + " " + data.id);
      return { read: data.id === "update-b" };
    },
    refresh: async () => {},
    loadConfig: async () => {},
  } as unknown as OfficeClient;
  await assert.rejects(dismissUpdates(client, items), /1 update changed/);
  assert.deepEqual(sent, [
    "workers/a/read?mode=real update-a",
    "workers/b/read?mode=real update-b",
  ]);
});

import * as T from "three";
import { animateOffice } from "../src/tower/live-motion";
import { applyPlan, preset } from "../src/tower/design";

test("Rendered instances walk from the lift, pull the chair, type and exit while the update remains", () => {
  const layout = preset([2, 1, 5, 0, 4, 3]);
  applyPlan(layout);
  const seat = new T.Matrix4()
    .makeRotationY(Math.PI)
    .setPosition(
      (layout[0].u * 32) / 1480 - 16 - 1.66,
      0.006,
      (layout[0].v * 32) / 1480 - 16 - 0.285,
    );
  const scene = new T.Scene(),
    person = new T.Group(),
    chair = new T.Group();
  const material = new T.MeshStandardMaterial();
  for (const group of [person, chair])
    group.add(new T.Mesh(new T.BoxGeometry(), material));
  const frames: number[] = [];
  const motion = animateOffice(
    scene,
    [seat],
    person,
    chair,
    (f) => {
      frames.push(f);
      person.position.set(0, 0, 0.785);
      chair.position.z = f === 36 ? 1.21 : 0.83;
    },
    material,
  );
  const devices = scene.children.filter(
    (child) =>
      child instanceof T.InstancedMesh && child.geometry.userData.liveLaptop,
  ) as T.InstancedMesh[];
  const [base, lid] = devices;
  function transform(mesh: T.InstancedMesh) {
    const matrix = new T.Matrix4();
    assert.equal(mesh.count, 1);
    mesh.getMatrixAt(0, matrix);
    return seat.clone().invert().multiply(matrix);
  }
  const active = agent("a");
  motion.sync([], true);
  motion.sync([active], false);
  motion.advance(1);
  assert.ok(
    motion.positions[0].distanceTo(new T.Vector3(-14.65, 0.006, -4.5)) < 0.16,
  );
  assert.ok(
    Math.abs(transform(base).elements[5]) < 0.001 &&
      transform(base).elements[13] > 1.1,
  ); // upright carry
  for (let i = 0; i < 600; i++) motion.advance(1);
  assert.ok(frames.includes(36) && frames.includes(60) && frames.includes(85));
  assert.ok(motion.positions[0].distanceTo(motion.occupiedDesk()!) < 0.02);
  assert.ok(transform(lid).elements[5] > 0.37);
  motion.sync([done("a")], false);
  motion.advance(chairFrames - 96);
  assert.ok(
    transform(lid).elements[5] > 0.05 && transform(lid).elements[6] > 0.05,
  );
  motion.advance(96 - 88);
  assert.ok(transform(lid).elements[6] > 0.37); // folded flat before rising
  assert.ok(Math.abs(transform(base).elements[13] - 0.887) < 0.001);
  for (let q = 88; q > 55; q--) motion.advance(1);
  assert.ok(transform(base).elements[13] > 1); // clear of the desktop
  for (let q = 55; q >= 0; q--) motion.advance(1);
  assert.ok(
    Math.abs(transform(base).elements[5]) < 0.001 &&
      transform(base).elements[13] > 1.1,
  );
  for (let i = 0; i < 600; i++) motion.advance(1);
  assert.ok(devices.every((mesh) => mesh.count === 0));
  assert.ok(frames.includes(120) && frames.includes(144));
  assert.equal(motion.positions.length, 0);
  assert.equal((scene.children[0] as T.InstancedMesh).count, 0);
  assert.equal(motion.advance(1), false);
});
