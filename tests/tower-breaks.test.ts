import assert from "node:assert/strict";
import test from "node:test";
import {
  CurvePath,
  LineCurve3,
  BoxGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { breakFrame, breakPose, enjoyment } from "../src/tower/break-pose";
import { drawBreakProps } from "../src/tower/break-props";
import { FloorGrid } from "../src/tower/visitors";
import { Shifts } from "../src/tower/shift";
import { Outings } from "../src/tower/outings";
import type { OfficeWorker } from "../src/game/client";

test("Props follow the reader, gardener and seated phone user over the full motion loop", () => {
  const props = new InstancedMesh(
    new BoxGeometry(),
    new MeshStandardMaterial(),
    13,
  );
  const root = new Matrix4().makeRotationY(Math.PI / 2).setPosition(3, 0, -1);
  const matrix = new Matrix4();
  for (const kind of ["library", "sofa", "garden", "tea"] as const) {
    const frames = kind === "tea" ? 48 : 72;
    const positions: Vector3[] = [];
    const counts = [];
    for (let i = 0; i < frames; i++) {
      const frame = breakFrame(kind, i, 0, 13);
      props.count = 0;
      drawBreakProps(props, root, frame);
      assert.ok(props.count <= props.instanceMatrix.count);
      for (let j = 0; j < props.count; j++) {
        props.getMatrixAt(j, matrix);
        assert.ok(matrix.elements.every(Number.isFinite));
        assert.ok(
          new Vector3()
            .setFromMatrixPosition(matrix)
            .distanceTo(new Vector3(3, 0, -1)) < 2,
        );
      }
      counts.push(props.count);
      positions.push(breakPose(frame).right);
    }
    assert.ok(positions.some((p) => p.distanceTo(positions[0]) > 0.15));
    assert.equal(breakFrame(kind, frames, 0, 13), breakFrame(kind, 0, 0, 13));
    if (kind === "garden" || kind === "sofa")
      assert.ok(Math.max(...counts) > Math.min(...counts));
  }
});

test("Agents take different breaks, keep their reserved spots and return on new work", () => {
  const grid = new FloorGrid();
  const kinds = ["tea", "sofa", "library", "garden"] as const;
  const paths = kinds.map((kind, i) => {
    const x = -6 + 4 * i;
    const target = new Vector3(x, 0.012, -3);
    grid.breaks.push({
      kind,
      target,
      angle: 0,
      seat: kind === "sofa" ? new Vector3(x, 0.148, -3.7) : undefined,
    });
    const path = new CurvePath<Vector3>();
    path.add(new LineCurve3(new Vector3(x, 0, 5), new Vector3(x, 0, 0)));
    return path;
  });
  const actors = new Shifts(() => 30, 4);
  const outings = new Outings(grid, paths);
  const workers = kinds.map(
    (_, i) => ({ id: String(i), status: "implementing" }) as OfficeWorker,
  );
  actors.sync(workers, true);
  const members = Array.from(actors.actors.values());
  function sync(s: OfficeWorker[]) {
    actors.sync(s);
    outings.sync(actors.actors, false, Date.now());
    for (let i = 0; i < 400; i++)
      actors.tick(undefined, (a) => outings.advance(a, () => true));
  }
  const idle = workers.map((w) => ({ ...w, status: "idle" as const }));
  sync(idle);
  assert.deepEqual(
    members.map((m) => outings.pose(m)?.rest),
    kinds,
  );
  sync([...idle].reverse());
  assert.deepEqual(
    members.map((m) => outings.pose(m)?.rest),
    kinds,
  );
  sync(workers);
  assert.ok(
    members.every(
      (a, i) => !outings.pose(a) && a.seat === i && a.step === a.end,
    ),
  );
});

test("Enjoyment follows a break gesture briefly and is staggered across seats", () => {
  for (const kind of ["tea", "library", "garden", "sofa"] as const) {
    const cycle = kind === "tea" ? 192 : 216;
    const active = Array.from({ length: cycle }, (_, t) => enjoyment(kind, t, 0))
      .filter((v) => v !== undefined);
    assert.equal(active.length, 24);
    assert.equal(active[0], 0);
    assert.equal(enjoyment(kind, 0, 0), undefined);
  }
  assert.equal(enjoyment("library", 46, 0), 0);
  assert.equal(enjoyment("library", 29, 1), 0);
  assert.equal(enjoyment("library", 70, 0), undefined);
});
