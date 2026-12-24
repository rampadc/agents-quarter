import { Vector3 as V, Matrix4, MathUtils, type CurvePath } from "three";
import { boardRequests, boardSpots, type ActivityFeed } from "./whiteboard";
import { chairFrames, type Shift } from "./shift";
import type { FloorGrid, BreakSpot } from "./visitors";

const waiting = new Set([
  "idle",
  "waiting for human input",
  "waiting for another agent",
  "blocked",
]);
function takingBreak(a: Shift) {
  return a.worker.betweenTurns || waiting.has(a.worker.status);
}
const activities = ["tea", "sofa", "library", "garden"] as const;
const sitFrames = 13;

// Walking positions use the floor grid. Raise feet over the tea platform step.
function elevation(p: V) {
  const edge = Math.min(p.x + 15.41, -7.71 - p.x, p.z + 15.07, -8.77 - p.z);
  return 0.012 + 0.253 * MathUtils.smoothstep(edge, -0.17, 0.16);
}

type Trip = {
  slot: number;
  spot?: BreakSpot;
  sit: number;
  delay: number;
  stalled: number;
  junction: number;
  path: V[];
  cursor: number;
  returning: boolean;
  angle: number;
};
function occupied(t: Trip) {
  const foot = t.path[t.cursor];
  if (t.returning && t.sit < sitFrames) return foot;
  return t.spot?.seat && t.sit
    ? foot.clone().lerp(t.spot.seat, MathUtils.smoothstep(t.sit, 0, sitFrames))
    : foot;
}
export class Outings {
  private trips = new Map<Shift, Trip>();
  reasons: ReturnType<typeof boardRequests> = new Map();
  get pending() {
    return this.trips.size > 0;
  }
  constructor(
    private grid: FloorGrid,
    private aisles: CurvePath<V>[],
  ) {}
  private route(a: Shift, slot: number, spot?: BreakSpot) {
    const walk = a.end - chairFrames;
    const target = spot?.target ?? boardSpots[slot];
    // Branch at a navigable aisle cell, outside the chair's swept footprint.
    for (let junction = walk - 1; junction > 0; junction--) {
      const start = this.aisles[a.seat].getPoint(junction / walk);
      if (!this.grid.free(start)) continue;
      const path = this.grid.route(start, target);
      const end = path.at(-1);
      if (!end || Math.hypot(end.x - target.x, end.z - target.z) > 0.16)
        continue;
      path.unshift(start);
      return {
        slot,
        spot,
        sit: 0,
        delay: 0,
        stalled: 0,
        junction,
        path,
        cursor: 0,
        returning: false,
        angle: 0,
      };
    }
  }
  sync(
    actors: Map<string, Shift>,
    initial: boolean,
    now: number,
    events: ActivityFeed = [],
  ) {
    if (initial) this.trips.clear();
    const wanted = boardRequests(
      Array.from(actors.values())
        .filter((a) => !a.leaving)
        .map((a) => a.worker),
      events,
      now,
    );
    this.reasons = wanted;
    let leaving = 0,
      departures = 0;
    for (const [a, t] of this.trips) {
      if (!actors.has(a.worker.id)) {
        this.trips.delete(a);
        continue;
      }
      const wasReturning = t.returning;
      t.returning ||=
        a.leaving || (t.spot ? !takingBreak(a) : !wanted.has(a.worker.id));
      if (
        t.spot &&
        !wasReturning &&
        t.returning &&
        t.cursor === t.path.length - 1
      )
        t.delay = leaving++ * 10;
      if (t.returning && !t.cursor) this.trips.delete(a);
    }
    const used = new Set([...this.trips.values()].map((t) => t.slot));

    const reserve = (a: Shift, trip: Trip) => {
      this.trips.set(a, trip);
      if (!initial && trip.spot) trip.delay = departures++ * 11;
      used.add(trip.slot);
      if (initial) {
        a.step = trip.junction;
        trip.cursor = trip.path.length - 1;
        if (trip.spot?.seat) trip.sit = sitFrames;
      }
    };
    for (const a of actors.values()) {
      if (a.leaving || this.trips.has(a)) continue;
      if (wanted.has(a.worker.id)) {
        const slot = boardSpots.findIndex((_, i) => !used.has(i));
        if (slot < 0) continue;
        const trip = this.route(a, slot);
        if (trip) {
          reserve(a, trip);
        }
      } else if (takingBreak(a)) {
        // A new turn can lead to a different activity without changing a
        // reserved destination on every snapshot.
        const turn = a.worker.turnId ?? "";
        const offset = turn.split("").reduce((n, c) => n + c.charCodeAt(0), 0);
        const preferred = activities[(a.seat + offset) % activities.length];
        const available = this.grid.breaks
          .map((spot, i) => ({ spot, slot: boardSpots.length + i }))
          .filter(
            ({ slot, spot }) => !used.has(slot) && this.grid.free(spot.target),
          )
          .sort(
            (a, b) =>
              Number(b.spot.kind === preferred) -
              Number(a.spot.kind === preferred),
          );
        for (const { slot, spot } of available) {
          const trip = this.route(a, slot, spot);
          if (!trip) continue;
          reserve(a, trip);

          break;
        }
      }
    }
  }
  packing(a: Shift) {
    const t = this.trips.get(a);
    return !!t && !t.returning && a.step > t.junction;
  }
  destination(a: Shift) {
    const t = this.trips.get(a);
    return t && !t.returning
      ? (t.spot?.target ?? boardSpots[t.slot])
      : undefined;
  }
  onPath(a: Shift) {
    return !!this.trips.get(a)?.cursor;
  }
  pose(a: Shift, clock = 0) {
    const t = this.trips.get(a);
    if (!t?.cursor) return;
    const arrived = t.cursor === t.path.length - 1;
    const pos = t.path[t.cursor].clone();
    pos.y = elevation(pos);
    const atBoard = arrived && !t.spot;
    let angle = t.angle,
      gesture = 0;
    if (atBoard) {
      const group = [...this.trips.values()].filter(
        (o) => !o.spot && o.cursor === o.path.length - 1,
      );
      const lead = group[Math.floor(clock / 48) % group.length];
      gesture = lead === t ? clock % 48 : 48 + ((clock + a.seat * 9) % 24);
      angle = Math.sign(t.slot - lead.slot) * 0.48;
    } else if (arrived && t.spot) {
      angle = t.spot.angle;
      if (t.spot.seat)
        pos.lerp(t.spot.seat, MathUtils.smoothstep(t.sit, 0, sitFrames));
    }
    return {
      atBoard,
      arrived,
      gesture,
      rest: arrived ? t.spot?.kind : undefined,
      sit: t.sit,
      root: new Matrix4().makeRotationY(angle).setPosition(pos),
    };
  }
  advance(a: Shift, canMove: (actor: Shift, next: number) => boolean) {
    const t = this.trips.get(a);
    if (!t) return false;
    if (a.leaving) t.returning = true;
    if (t.returning && !t.cursor) {
      this.trips.delete(a);
      return false;
    }
    if (t.delay > 0) {
      t.delay--;
      return true;
    }
    if (a.step < t.junction) return false;
    if (a.step > t.junction) {
      if (canMove(a, a.step - 1)) a.step--;
      return true;
    }
    if (t.spot?.seat && t.cursor === t.path.length - 1) {
      if (t.returning && t.sit > 0) {
        // Do not stand up into someone walking past the cushion.
        if (
          t.sit === sitFrames &&
          [...this.trips.values()].some(
            (o) =>
              o !== t &&
              o.cursor &&
              occupied(o).distanceTo(t.path[t.cursor]) < 0.7,
          )
        )
          return true;
        t.sit--;
        return true;
      }
      if (!t.returning && t.sit < sitFrames) {
        t.sit++;
        return true;
      }
    }
    const next = t.cursor + (t.returning ? -1 : 1);
    if (next >= t.path.length) return true;
    const from = t.path[t.cursor],
      to = t.path[next];
    t.stalled++;
    for (const other of this.trips.values()) {
      if (other === t || !other.cursor) continue;
      const p = occupied(other);
      if (
        t.stalled < 10 &&
        other.returning === t.returning &&
        other.cursor < other.path.length - 1
      ) {
        const nextOther = other.path[other.cursor + (other.returning ? -1 : 1)];
        if (
          p.distanceTo(to) < 0.91 &&
          p.distanceTo(to) < p.distanceTo(from) &&
          (from.distanceTo(nextOther) >= from.distanceTo(p) ||
            other.slot < t.slot)
        )
          return true;
        if (p.distanceTo(to) >= 0.47) continue;
      }
      if (p.distanceTo(to) < 0.59 && p.distanceTo(to) < p.distanceTo(from)) {
        if (t.stalled < 8 || (t.stalled - 8) % 10 !== 0) return true;
        // Walk round a colleague instead of crossing their standing space.
        const goal = t.returning ? t.path[0] : t.path.at(-1)!;
        const detour = this.grid.route(
          from,
          goal,
          Array.from(this.trips.values())
            .filter((o) => o !== t && o.cursor)
            .map(occupied),
        );
        if (detour.length && detour.at(-1)!.distanceTo(goal) < 0.16) {
          if (t.returning) {
            t.path = [...detour.reverse(), from];
            t.cursor = t.path.length - 1;
          } else t.path.splice(t.cursor + 1, Infinity, ...detour);
        }
        return true;
      }
    }
    t.stalled = 0;
    t.angle = Math.atan2(from.x - to.x, from.z - to.z);
    t.cursor = next;
    if (!next) this.trips.delete(a);
    return true;
  }
}
