import { Vector3 as V } from "three";

// 16 cm navigation cells on the actual 32 m floor, including shared spaces.
const size = 201,
  unit = 0.16,
  center = 100;
const cell = (v: number) => Math.round(v / unit) + center;
const key = (p: V) => cell(p.z) * size + cell(p.x);
const point = (i: number) =>
  new V(
    ((i % size) - center) * unit,
    0.012,
    (Math.floor(i / size) - center) * unit,
  );
export type BreakSpot = {
  kind: "tea" | "sofa" | "library" | "garden";
  target: V;
  angle: number;
  seat?: V;
};
export class FloorGrid {
  readonly breaks: BreakSpot[] = [];
  private blocked = new Uint8Array(size * size);
  block(x: number, z: number, w: number, d: number, angle = 0) {
    const c = Math.abs(Math.cos(angle)),
      s = Math.abs(Math.sin(angle));
    const dx = (w * c + d * s) / 2 + 0.29,
      dz = (d * c + w * s) / 2 + 0.29;
    for (
      let v = Math.max(0, cell(z - dz));
      v <= Math.min(size - 1, cell(z + dz));
      v++
    ) {
      this.blocked.fill(
        1,
        v * size + Math.max(0, cell(x - dx)),
        v * size + Math.min(size, cell(x + dx) + 1),
      );
    }
  }
  free(p: V) {
    return (
      Math.max(Math.abs(p.x), Math.abs(p.z)) < 15.55 && !this.blocked[key(p)]
    );
  }
  route(from: V, to: V, avoid: V[] = []) {
    const blocked = avoid.length ? this.blocked.slice() : this.blocked;
    for (const other of avoid) {
      for (let dx = -4; dx <= 4; dx++)
        for (let dz = -4; dz <= 4; dz++)
          if (Math.hypot(dx, dz) * unit < 0.61)
            blocked[key(other) + dx + dz * size] = 1;
    }
    const start = key(from),
      prev = new Int32Array(this.blocked.length).fill(-1);
    const queue = new Int32Array(prev.length);
    let best = start,
      dist = Infinity,
      tail = 1;
    prev[start] = start;
    queue[0] = start;
    for (let head = 0; head < tail; head++) {
      const i = queue[head],
        x = i % size,
        z = Math.floor(i / size);
      const score =
        ((x - center) * unit - to.x) ** 2 + ((z - center) * unit - to.z) ** 2;
      if (score < dist) {
        best = i;
        dist = score;
      }
      if (i === key(to) && score < unit * unit) break;
      for (const dx of [-1, 0, 1])
        for (const dz of [-1, 0, 1]) {
          const j = i + dx + dz * size;
          if (
            x + dx < 3 ||
            x + dx > 197 ||
            z + dz < 3 ||
            z + dz > 197 ||
            prev[j] !== -1 ||
            blocked[j]
          )
            continue;
          if (dx && dz && (blocked[i + dx] || blocked[i + dz * size])) continue;
          queue[tail++] = j;
          prev[j] = i;
        }
    }
    const path: V[] = [];
    for (let i = best; i !== start; i = prev[i]) path.push(point(i));
    return path.reverse();
  }
}
class Visitor {
  moving = false;
  constructor(
    public pos: V,
    public angle: number,
  ) {}
  move(next: V) {
    if (this.pos.distanceTo(next) < 0.001) return;
    this.angle = Math.atan2(this.pos.x - next.x, this.pos.z - next.z);
    this.pos.copy(next);
    this.moving = true;
  }
}
export class Visitors {
  people = [
    new Visitor(new V(-13.64, 0.012, -3.42), -2.55),
    new Visitor(new V(-12.78, 0.012, -4.12), -2.02),
  ];
  path: V[] = [];
  private trail: V[] = [];
  private target?: V;
  constructor(
    public grid = new FloorGrid(),
    public assistantVisible = true,
  ) {}
  go(to: V, face?: V) {
    this.target = face;
    this.path = this.grid.route(this.people[0].pos, to);
  }
  stop() {
    this.path = [];
    this.target = undefined;
  }
  // At a shared destination the assistant takes the adjacent seat instead
  // of stopping one pace behind the player.
  approachSeat(seat: V) {
    const [you, other] = this.people;
    this.trail = [];
    const next = this.grid.route(other.pos, seat, [you.pos])[0];
    other.moving = false;
    if (!next) return false;
    other.move(next);
    return true;
  }
  step(direction: V) {
    const [you, other] = this.people;
    const changed = you.moving || other.moving;
    you.moving = other.moving = false;
    const before = you.pos.clone();
    if (direction.lengthSq()) {
      this.stop();
      const d = direction.clone().normalize().multiplyScalar(0.2);
      for (const delta of [d, new V(d.x, 0, 0), new V(0, 0, d.z)]) {
        const p = before.clone().add(delta);
        if (
          delta.lengthSq() &&
          this.grid.free(p) &&
          this.grid.free(before.clone().lerp(p, 0.5))
        ) {
          you.move(p);
          break;
        }
      }
    } else {
      let budget = 0.21;
      while (this.path.length && budget > 0.001) {
        const next = this.path[0],
          dist = you.pos.distanceTo(next);
        if (dist <= budget) {
          you.move(next);
          this.path.shift();
          budget -= dist;
        } else {
          you.move(you.pos.clone().lerp(next, budget / dist));
          break;
        }
      }
    }
    if (!this.path.length && this.target) {
      you.angle = Math.atan2(
        you.pos.x - this.target.x,
        you.pos.z - this.target.z,
      );
      this.target = undefined;
    }
    if (you.moving) {
      if (!this.trail.length) this.trail = this.grid.route(other.pos, before);
      this.trail.push(you.pos.clone());
    }
    if (this.trail.length > 4) {
      const next = this.trail[0],
        d = other.pos.distanceTo(next);
      if (d <= 0.24) {
        other.move(next);
        this.trail.shift();
      } else other.move(other.pos.clone().lerp(next, 0.24 / d));
    }
    return changed || you.moving || other.moving;
  }
}
