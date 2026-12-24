import type { Reaction } from "./reactions";
import { drawBreakProps } from "./break-props";
import {
  breakPose,
  breakFrame,
  teaFrame,
  sofaFrame,
  enjoyment,
} from "./break-pose";
import { Outings } from "./outings";
import { type ActivityFeed } from "./whiteboard";
import { chairPose, laptopPose, type LaptopPose } from "./laptop";
import { Visitors } from "./visitors";
import { styling, workerLook, type Look } from "./wardrobe";
import type { AudibleWorker } from "../game/office-audio";

import * as T from "three";
import { entrance } from "./activity";
import { approaches, ground } from "./plan";
import { route } from "./navigation";
import {
  Shifts,
  chairFrames,
  resting,
  type Shift,
  type TowerWorker,
} from "./shift";
import { workerNotice } from "../game/simulation";

const V = T.Vector3,
  M = T.Matrix4;
export function aisle(seat: number, desk: T.Matrix4) {
  const bank = seat - (seat % 6);
  const j = seat % 3;
  const rotated = Math.abs(desk.elements[0]) < 0.5;
  const target =
    approaches[bank + (seat % 6 < 3 ? 3 : 0) + (rotated ? 2 - j : j)];
  const points = [entrance, ...route(entrance, target)].map((p) => {
    const [x, z] = ground(p);
    return new V((x * 32) / 1480 - 16, 0.006, (z * 32) / 1480 - 16);
  });
  points.unshift(new V(-14.65, 0.006, -4.5));
  points.push(new V(-0.65, 0, 1.29).applyMatrix4(desk));
  const path = new T.CurvePath<T.Vector3>();
  for (let i = 1; i < points.length; i++)
    if (points[i].distanceTo(points[i - 1]) > 0.001)
      path.add(new T.LineCurve3(points[i - 1], points[i]));
  return path;
}

export function animateOffice(
  scene: T.Scene,
  desks: T.Matrix4[],
  person: T.Group,
  chair: T.Group,
  pose: (
    frame: number,
    march?: number,
    phase?: number,
    gesture?: number,
  ) => void,
  material: T.Material,
  visitors: Look[] = [],
  pair = new Visitors(),
) {
  const paths = desks.map((desk, i) => aisle(i, desk));
  const outings = new Outings(pair.grid, paths);
  let nextReview = 0;
  let events: ActivityFeed = [];
  const boardLabels = new Map<string, string>();
  const reactions = new Map<string, Reaction>();
  const shifts = new Shifts(
    (i) => Math.ceil(paths[i].getLength() / 0.135),
    desks.length,
  );
  const positions: T.Vector3[] = [];
  const heads = new Map<string, T.Vector3>();
  let roster: TowerWorker[] = [],
    clock = 0;
  const sounds: AudibleWorker[] = [];
  function batch(geometry: T.BufferGeometry, extra = 0) {
    const mesh = new T.InstancedMesh(geometry, material, desks.length + extra);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
    return mesh;
  }
  function parts(root: T.Group) {
    const list: {
      source: T.Mesh;
      mesh: T.InstancedMesh;
      color: T.Color;
      style: ReturnType<typeof styling>;
    }[] = [];
    root.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      const color = (o.material as T.MeshStandardMaterial).color;
      list.push({
        source: o,
        mesh: batch(o.geometry, root === person ? visitors.length : 0),
        color,
        style: styling(o),
      });
    });
    return list;
  }
  const body = parts(person),
    seats = parts(chair);
  for (const part of body) part.mesh.layers.set(1);
  let changed = true;
  const cache = new Map<
    string,
    { bones: T.Matrix4[]; root: T.Matrix4; z: number; device?: LaptopPose }
  >();
  function sample(frame: number, phase?: number) {
    const key = `${frame}/${phase}`;
    const old = cache.get(key);
    if (old) return old;
    if (frame < 0) pose(0, (-frame - 1) / 8, phase);
    else if (frame >= teaFrame) {
      const { sit } = breakPose(frame);
      pose(frame >= sofaFrame ? 48 + sit : 0, undefined, phase, frame - 200);
    } else if (frame >= 200) pose(0, undefined, phase, frame - 200);
    else pose(frame, undefined, phase);
    person.updateWorldMatrix(true, true);
    const inverse = person.matrixWorld.clone().invert();
    const data = {
      bones: body.map((b) => inverse.clone().multiply(b.source.matrixWorld)),
      root: person.matrix.clone(),
      z: chair.position.z,
      device:
        phase === undefined
          ? undefined
          : laptopPose(
              phase,
              frame >= sofaFrame ? 48 + breakPose(frame).sit : frame,
              person.matrix,
            ),
    };
    chair.position.z = 0.673;
    cache.set(key, data);
    return data;
  }
  chair.updateWorldMatrix(true, true);
  const inv = chair.matrixWorld.clone().invert();
  const seatParts = seats.map((b) =>
    inv.clone().multiply(b.source.matrixWorld),
  );
  const cups = batch(new T.CylinderGeometry(0.074, 0.055, 0.135, 12));
  cups.geometry.userData.liveCup = true;
  cups.layers.set(1);
  const props = batch(new T.BoxGeometry(), desks.length * 12);
  props.layers.set(1);
  props.geometry.userData.breakProps = true;
  const porcelain = new T.Color("#fff0ce");
  const laptop = batch(new T.BoxGeometry());
  laptop.geometry.userData.liveLaptop = true;
  // Base parts use the keyboard centre. Lid parts use the hinge.
  const components = [
    ["#30343e", 0, 0, 0, 0.59, 0.036, 0.38],
    ["#292e38", 0, 0.188, 0, 0.59, 0.376, 0.032],
    ["#89b2bd", 0, 0.188, 0.019, 0.55, 0.34, 0.009],
    ["#cea479", 0, 0.188, -0.017, 0.082, 0.026, 0.004],
    ...Array.from({ length: 4 }, (_, i) => [
      "#ead2ad",
      0,
      0.024,
      -0.057 + 0.042 * i,
      0.46,
      0.01,
      0.03,
    ]),
  ] as [string, number, number, number, number, number, number][];
  const kit = components.map(([color, x, y, z, w, h, d], i) => ({
    hinged: i >= 1 && i <= 3,
    mesh: i ? batch(laptop.geometry) : laptop,
    color: new T.Color(color),
    local: new M().makeScale(w, h, d).setPosition(x, y, z),
  }));
  for (const part of kit) part.mesh.layers.set(1);
  const scratch = new M(),
    base = new M();
  const chairZ = desks.map(() => NaN);
  function placeChair(i: number, z: number) {
    if (chairZ[i] === z) return;
    changed = true;
    chairZ[i] = z;
    base.copy(desks[i]).multiply(scratch.makeTranslation(0, 0, z));
    seats.forEach(({ mesh, color }, j) => {
      mesh.setMatrixAt(i, scratch.multiplyMatrices(base, seatParts[j]));
      mesh.setColorAt(i, color);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    });
  }
  function location(a: Shift, step: number) {
    const walk = a.end - chairFrames;
    const desk = desks[a.seat];
    if (step < walk) {
      const p = paths[a.seat],
        u = step / walk;
      const pos = p.getPoint(u),
        dir = p.getPoint(Math.min(1, u + 0.018)).sub(pos);
      // Turn through the last few strides instead of snapping at the desk.
      let yaw = Math.atan2(-dir.x, -dir.z);
      if (walk - step < 8) {
        const target =
          Math.atan2(desk.elements[8], desk.elements[10]) - Math.PI / 2;
        const delta = target - yaw;
        yaw +=
          Math.atan2(Math.sin(delta), Math.cos(delta)) *
          T.MathUtils.smoothstep(step, walk - 8, walk);
      }
      return new M()
        .makeRotationY(yaw + (a.leaving ? Math.PI : 0))
        .setPosition(pos);
    }
    const q = step - walk;
    const f = chairPose(q);
    const root = sample(
      a.leaving || outings.packing(a) ? 180 - f : f,
      q,
    ).root.clone();
    if (q < 22) {
      const f = (1 - q / 22) ** 2;
      root.elements[12] = -0.423 - 0.227 * f;
      root.elements[14] += 0.368 * f;
    }
    return root.premultiply(desk);
  }
  // Keep the lift queue offstage and yield to walkers already in an aisle.
  const here = new V(),
    next = new V(),
    other = new V();
  function canMove(a: Shift, step: number) {
    if (step > a.end - chairFrames) return true;
    here.setFromMatrixPosition(location(a, a.step));
    next.setFromMatrixPosition(location(a, step));
    for (const b of shifts.actors.values()) {
      if (
        a === b ||
        outings.onPath(b) ||
        !b.step ||
        b.step > b.end - chairFrames
      )
        continue;
      other.setFromMatrixPosition(location(b, b.step));
      const d = next.distanceTo(other);
      if (
        d < 0.62 &&
        (a.step === 0 || d < here.distanceTo(other)) &&
        (a.leaving === b.leaving || !a.leaving)
      )
        return false;
    }
    return true;
  }
  function draw() {
    positions.length = 0;
    sounds.length = 0;
    let k = 0;
    cups.count = 0;
    props.count = 0;
    for (const part of body) part.mesh.count = 0;
    function dress(
      frame: number,
      root: T.Matrix4,
      look: Look,
      attention = false,
      phase?: number,
    ) {
      const data = sample(frame, phase);
      const sit =
        frame >= sofaFrame
          ? T.MathUtils.smoothstep(breakPose(frame).sit, 0, 13)
          : T.MathUtils.smoothstep(Math.min(frame, 180 - frame), 48, 61);
      body.forEach(({ mesh, style }, j) => {
        scratch.multiplyMatrices(root, data.bones[j]);
        const c = style(look, sit, scratch, attention);
        if (!c) return;
        mesh.setMatrixAt(mesh.count, scratch);
        mesh.setColorAt(mesh.count++, c);
      });
    }
    heads.clear();
    boardLabels.clear();
    reactions.clear();
    visitors.forEach((look, i) => {
      if (i === 1 && !pair.assistantVisible) return;
      const { moving, pos, angle } = pair.people[i];
      dress(
        moving ? -1 - ((clock + i * 4) % 8) : 0,
        new M().makeRotationY(angle).setPosition(pos),
        look,
      );
      if (moving)
        sounds.push({
          id: "visitor-" + i,
          pose: "walk",
          position: { x: pos.x, y: pos.z },
        });
    });
    const zs = desks.map(() => 0.673);
    for (const a of shifts.actors.values()) {
      if (!a.step) continue;
      const q = a.step - a.end + chairFrames;
      const trip = outings.pose(a, clock);
      const reason = outings.reasons.get(a.worker.id);
      if (trip?.atBoard && reason) boardLabels.set(a.worker.id, reason);
      const departing = a.leaving || outings.packing(a);
      if (
        trip?.rest &&
        !a.leaving &&
        (a.worker.betweenTurns || a.worker.status === "idle") &&
        (trip.rest !== "sofa" || trip.sit === 13)
      ) {
        const progress = enjoyment(trip.rest, clock, a.seat);
        if (progress !== undefined)
          reactions.set(a.worker.id, { kind: trip.rest, progress });
      }
      const seated = q === chairFrames;
      const frame = trip?.rest
        ? breakFrame(trip.rest, clock, a.seat, trip.sit)
        : trip?.atBoard
          ? 200 + trip.gesture
          : trip
            ? -1 - (clock % 8)
            : q < 0
              ? -1 - ((departing ? -a.step : a.step) & 7)
              : seated
                ? resting(a.worker)
                  ? 98
                  : 74 + ((clock + a.seat * 7) % 32)
                : departing
                  ? 180 - chairPose(q)
                  : chairPose(q);
      const phase = Math.max(0, q);
      const data = sample(frame, phase);
      const root = trip?.root ?? location(a, a.step);
      if (trip?.rest === "tea") {
        const { cup, sip } = breakPose(frame);
        scratch
          .makeRotationX(0.44 * sip)
          .setPosition(cup)
          .premultiply(root);
        cups.setMatrixAt(cups.count, scratch);
        cups.setColorAt(cups.count++, porcelain);
      } else if (trip?.rest) drawBreakProps(props, root, frame);
      const index = roster.findIndex((w) => w.id === a.worker.id);
      if (index >= 0)
        heads.set(
          a.worker.id,
          new V(
            0,
            2.06 -
              0.36 *
                T.MathUtils.smoothstep(
                  trip?.sit ? 48 + trip.sit : chairPose(q),
                  48,
                  61,
                ),
            0,
          ).applyMatrix4(root),
        );
      if (index >= 0) positions[index] = new V().setFromMatrixPosition(root);
      if (!trip) zs[a.seat] = data.z;
      dress(
        frame,
        root,
        workerLook(a.worker),
        workerNotice(a.worker) === "attention",
        phase,
      );
      sounds.push({
        id: a.worker.id,
        status: a.worker.status,
        talking: trip?.atBoard,
        writing: trip?.atBoard && trip.gesture >= 12 && trip.gesture <= 30,
        pose: trip?.arrived
          ? "idle"
          : seated && !resting(a.worker)
            ? "type"
            : q < 22
              ? "walk"
              : "idle",
        position: {
          x: root.elements[12],
          y: root.elements[14],
        },
      });
      const device = data.device!;
      if (trip?.rest === "library") {
        // Carry the folded laptop under the left arm so both hands can hold the book.
        base
          .makeRotationY(Math.PI / 2)
          .multiply(device.base)
          .setPosition(-0.185, 1.07, -0.015)
          .premultiply(root);
      } else base.multiplyMatrices(root, device.base);
      const lid = base.clone().multiply(device.lid);
      for (const { mesh, color, local, hinged } of kit) {
        mesh.setMatrixAt(
          k,
          scratch.multiplyMatrices(hinged ? lid : base, local),
        );
        mesh.setColorAt(k, color);
      }
      k++;
    }
    props.instanceMatrix.needsUpdate = true;
    if (props.instanceColor) props.instanceColor.needsUpdate = true;
    cups.instanceMatrix.needsUpdate = true;
    if (cups.instanceColor) cups.instanceColor.needsUpdate = true;
    zs.forEach((z, i) => placeChair(i, z));
    for (const { mesh } of [...body, ...kit]) {
      if (mesh.geometry === laptop.geometry) mesh.count = k;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
  return {
    lounge() {
      return pair.grid.breaks.find((s) => s.kind === "sofa")?.target;
    },
    occupiedDesk() {
      const a = Array.from(shifts.actors.values()).find(
        (a) => !a.leaving && a.step === a.end,
      );
      return a ? new V(0, 0, 0.8).applyMatrix4(desks[a.seat]) : undefined;
    },
    positions,
    heads,
    boardLabels,
    reactions,
    pair,
    screenAt(id: string) {
      const actor = shifts.actors.get(id);
      if (!actor || actor.leaving) return;
      const visit = outings.pose(actor);
      if (visit?.arrived)
        return new V(0, 1.18 - (0.35 * visit.sit) / 13, -0.24).applyMatrix4(
          visit.root,
        );
      if (actor.step !== actor.end) return null;
      return new V(0, 1.098, 0.154).applyMatrix4(desks[actor.seat]);
    },
    approach(index: number) {
      const actor = shifts.actors.get(roster[index]?.id);
      if (!actor || actor.leaving) return false;
      const spot = outings.destination(actor);
      if (spot) {
        pair.go(spot.clone().add(new V(0, 0, 0.77)), spot);
        return true;
      }
      const desk = desks[actor.seat];
      pair.go(
        new V(0, 0, 1.89).applyMatrix4(desk),
        new V(0, 0, 0.8).applyMatrix4(desk),
      );
      return true;
    },
    sounds,
    redraw: draw,
    furnitureChanged() {
      const result = changed;
      changed = false;
      return result;
    },
    sync(workers: TowerWorker[], initial: boolean, feed: ActivityFeed = []) {
      events = feed;
      if (
        !initial &&
        workers.length === roster.length &&
        workers.every((w, i) => {
          const prev = roster[i];
          return (
            w.id === prev.id &&
            w.type === prev.type &&
            JSON.stringify(w.appearance) === JSON.stringify(prev.appearance) &&
            w.status === prev.status &&
            w.since === prev.since &&
            w.parentId === prev.parentId &&
            w.turnId === prev.turnId &&
            w.departed === prev.departed &&
            w.betweenTurns === prev.betweenTurns &&
            workerNotice(w) === workerNotice(prev) &&
            w.completion?.current === prev.completion?.current &&
            !!w.completion === !!prev.completion
          );
        })
      )
        return false;
      roster = workers;
      shifts.sync(workers, initial);
      outings.sync(shifts.actors, initial, Date.now(), events);
      nextReview = Date.now() + 1000;
      draw();
      return true;
    },
    advance(frames: number, direction = new V()) {
      let moved = false;
      for (let i = 0; i < frames; i++) moved = pair.step(direction) || moved;
      if (
        !moved &&
        !outings.pending &&
        !Array.from(shifts.actors.values()).some(
          (a) => a.leaving || a.step < a.end || !resting(a.worker),
        )
      )
        return false;
      const now = Date.now();
      if (now >= nextReview) {
        outings.sync(shifts.actors, false, now, events);
        nextReview = now + 1000;
      }
      for (let i = 0; i < frames; i++)
        shifts.tick(canMove, (a) => outings.advance(a, canMove));
      clock += frames;
      draw();
      return true;
    },
  };
}
