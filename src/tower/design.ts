import {
  benches,
  plants,
  zones,
  project,
  ground,
  seats,
  approaches,
  distance,
  side,
} from "./plan";
import { route, rebuild } from "./navigation";
import { entrance } from "./activity";
export type Piece = { u: number; v: number; kind: number; turn: boolean };
export const labels = [
  "Meeting room",
  "Coffee bar",
  "Whiteboard",
  "Lounge",
  "Review room",
  "Kitchen",
  "Tree",
];
export const snap = (x: number) => Math.round(x / 10) * 10;
const banks = benches.map(({ u, v }) => [u, v]);
const trees = plants.map(ground),
  rooms = zones.slice();
export function preset(kinds: number[]): Piece[] {
  return [...banks, ...rooms, ...trees].map(([u, v], i) => ({
    u: snap(u),
    v: snap(v),
    kind: i < 12 ? -1 : (kinds[i - 12] ?? 6),
    turn: [2, 4, 8, 10, 3, 15, 17].includes(i),
  }));
}
export function bounds(p: Piece): [number, number] {
  const [w, h] = p.kind === -1 ? [120, 90] : p.kind === 6 ? [28, 28] : [90, 90];
  return p.turn ? [h, w] : [w, h];
}
export function valid(p: Piece, list: Piece[], skip: number) {
  const [w, h] = bounds(p);
  if (
    Math.min(p.u - w, p.v - h, side - p.u - w, side - p.v - h) < 10 ||
    (p.u - w < 745 && p.v - h < 745)
  )
    return false;
  return list.every((q, i) => {
    const [a, b] = bounds(q);
    return (
      i === skip ||
      Math.abs(q.u - p.u) >= a + w + 10 ||
      Math.abs(q.v - p.v) >= b + h + 10
    );
  });
}
export function applyPlan(list: Piece[]) {
  zones.length = plants.length = 0;
  list.forEach(({ u, v, kind, turn }, i) => {
    if (kind === 6) plants.push(project(u, v));
    else if (kind >= 0) zones.push([u, v]);
    else {
      Object.assign(benches[i], { u, v, rotated: turn, origin: project(u, v) });
      for (let j = 0; j < 6; j++) {
        const a = ((j % 3) - 1) * 78,
          b = j < 3 ? 19 : -19;
        const [x, y] = (seats[i * 6 + j] = project(
          u + (turn ? b : a),
          v + (turn ? a : b),
        ));
        approaches[i * 6 + j] = [
          x + (turn ? -1 : 1) * (j < 3 ? -46 : 46),
          y + (j < 3 ? 27 : -27),
        ];
      }
    }
  });
  rebuild();
}
export function blockedSeat() {
  return approaches.findIndex((p) => {
    const end = route(entrance, p).at(-1);
    return !end || distance(end, p) > 0.01;
  });
}
