import { approaches, ground, project, walkable, distance, side } from "./plan";
import type { Point } from "./activity";
// Ground-space grid. No diagonal corner cuts. Equal cost paths always break
// ties in the same order, independent of browser timing.
const step = 10,
  n = side / step,
  total = n * n;
const nodes = Array.from({ length: total }, (_, i) =>
  project((i % n) * step, Math.floor(i / n) * step),
);
let free: boolean[], edges: number[][];
export function rebuild() {
  free = nodes.map(walkable);
  edges = nodes.map((p, i) =>
    free[i]
      ? [1, n, -1, -n]
          .filter(
            (d) =>
              free[i + d] &&
              walkable([
                (p[0] + nodes[i + d][0]) / 2,
                (p[1] + nodes[i + d][1]) / 2,
              ]),
          )
          .map((d) => i + d)
      : [],
  );
}
rebuild();
export const spacing = 48;
function nearest(p: Point) {
  const [u, v] = ground(p);
  const base = Math.round(v / step) * n + Math.round(u / step);
  let best = -1,
    score = Infinity;
  for (let r = 0; r < 20; r++) {
    for (let j = -r; j <= r; j++)
      for (let k = -r; k <= r; k++) {
        if (Math.max(Math.abs(j), Math.abs(k)) !== r) continue;
        const i = base + n * j + k;
        if (free[i] && distance(nodes[i], p) < score) {
          best = i;
          score = distance(nodes[i], p);
        }
      }
    if (best >= 0 && score < (r + 0.5) * step * Math.SQRT2) break;
  }
  return best;
}
export function route(from: Point, to: Point, others: Point[] = []): Point[] {
  const start = nearest(from),
    end = nearest(to);
  if (start < 0 || end < 0) return [];
  const prev = new Int32Array(total).fill(-1),
    queue = new Int32Array(total);
  const blocked = new Uint8Array(total);
  // Chairs are private endpoints. Exempt only the seat being entered or vacated.
  for (const p of [
    ...others,
    ...approaches.filter((q) => distance(q, to) > 32 && distance(q, from) > 40),
  ]) {
    const [u, v] = ground(p),
      base = Math.round(v / step) * n + Math.round(u / step);
    for (let j = -5; j <= 5; j++)
      for (let k = -5; k <= 5; k++) {
        const i = base + n * j + k;
        if (free[i] && distance(nodes[i], p) < spacing + 3) blocked[i] = 1;
      }
  }
  let head = 0,
    tail = 1,
    best = start;
  queue[0] = start;
  prev[start] = start;
  while (head < tail) {
    const i = queue[head++];
    if (distance(nodes[i], to) < distance(nodes[best], to)) best = i;
    if (i === end) {
      best = i;
      break;
    }
    for (const j of edges[i]) {
      if (prev[j] !== -1 || blocked[j]) continue;
      prev[j] = i;
      queue[tail++] = j;
    }
  }
  const path: Point[] = [];
  for (let j = best; j !== start; j = prev[j]) path.push(nodes[j]);
  path.reverse();
  if (
    best === end &&
    walkable(to) &&
    others.every((q) => distance(q, to) >= spacing)
  )
    path.push(to);
  return path;
}
export class Walker {
  path: Point[] = [];
  goal?: Point;
  stuck = 0;
  flip = false;
  constructor(public position: Point) {}
  stop() {
    this.path = [];
    this.goal = undefined;
  }
  advance(goal: Point, amount: number, others: Point[]) {
    if (!this.goal || distance(goal, this.goal) > 10 || this.stuck >= 5) {
      this.path = route(this.position, goal, others);
      this.goal = goal;
      this.stuck = 0;
    }
    const before = this.position;
    while (this.path.length && amount > 0) {
      const dest = this.path[0],
        p = this.position,
        d = distance(dest, p);
      const f = d ? Math.min(1, amount / d) : 1;
      const next: Point = [
        p[0] + (dest[0] - p[0]) * f,
        p[1] + (dest[1] - p[1]) * f,
      ];
      if (
        others.some(
          (q) =>
            distance(q, next) < spacing && distance(q, next) <= distance(q, p),
        )
      )
        break;
      this.position = next;
      amount -= d;
      if (f === 1) this.path.shift();
    }
    const moved = distance(before, this.position) > 0.01;
    if (moved) this.flip = before[0] > this.position[0];
    this.stuck = moved ? 0 : this.stuck + 1;
    return moved;
  }
}
