import type { Point } from "./activity";
export const side = 1480;
export const centreY = 132 + side * 0.58;
export const project = (u: number, v: number): Point => [
  768 + u - v,
  132 + (u + v) * 0.58,
];
export const ground = ([x, y]: Point): Point => [
  ((y - 132) / 0.58 + x - 768) / 2,
  ((y - 132) / 0.58 - x + 768) / 2,
];
export const span = 6;
// Four neighbourhoods per wing, two banks of three places at each bench.
export const benches = [
  ["Studio A", 945, 140],
  ["Studio B", 924, 606],
  ["West", 186, 876],
  ["East", 1289, 140],
  ["Library", 204, 1340],
  ["Garden", 540, 862],
  ["Workshop", 546, 1338],
  ["Window", 1285, 602],
  ["South A", 940, 876],
  ["South B", 1285, 876],
  ["South C", 914, 1343],
  ["South D", 1280, 1340],
].map(([name, u, v]) => ({
  name: String(name),
  rotated: false,
  u: Number(u),
  v: Number(v),
  origin: project(+u, +v),
}));
export const seats = benches.flatMap(({ u, v }) =>
  Array.from({ length: span }, (_, i) =>
    project(u + ((i % 3) - 1) * 78, v + (i < 3 ? 19 : -19)),
  ),
);
export const approaches = seats.map(([x, y], i): Point =>
  i % span < 3 ? [x - 46, y + 27] : [x + 46, y - 27],
);
// The middle of each neighbourhood stays clear of the desk approaches.
// Each room module has its own footprint; circulation runs around the perimeter.
export const zones: Point[] = [
  [946, 363],
  [1280, 368],
  [185, 1114],
  [550, 1106],
  [901, 1100],
  [1262, 1120],
];
export const plants: Point[] = [
  [376, 875],
  [377, 1345],
  [745, 1270],
  [1112, 130],
  [1110, 585],
  [1108, 895],
  [1100, 1330],
  [1270, 742],
].map(([u, v]) => project(u, v));
export const distance = (a: Point, b: Point) =>
  Math.hypot(a[0] - b[0], (a[1] - b[1]) / 0.58);
type Polygon = Point[];
// Contact polygons at floor height, not the visible outlines of the tall art.
export const fixed: Polygon[] = [
  [
    [262, 460],
    [460, 360],
    [458, 381],
    [296, 477],
  ],
  [
    [453, 329],
    [589, 261],
    [668, 236],
    [796, 199],
    [808, 307],
    [681, 388],
    [574, 351],
  ],
  [
    [260, 553],
    [498, 411],
    [615, 459],
    [667, 552],
    [665, 613],
    [467, 689],
    [258, 608],
  ],
  [
    [907, 565],
    [1068, 480],
    [1176, 535],
    [1176, 596],
    [1002, 646],
    [907, 600],
  ],
  [
    [1182, 531],
    [1330, 440],
    [1469, 500],
    [1469, 554],
    [1295, 647],
    [1185, 600],
  ],
  [
    [432, 762],
    [582, 686],
    [687, 737],
    [512, 850],
    [432, 800],
  ],
  [
    [851, 734],
    [948, 687],
    [1101, 767],
    [1101, 808],
    [1012, 858],
  ],
  // Meeting room has one doorway on the near wall, between x=854 and x=946.
  [
    [807, 350],
    [852, 374],
    [852, 382],
    [807, 358],
  ],
  [
    [938, 414],
    [1098, 494],
    [1098, 502],
    [938, 422],
  ],
  [
    [1098, 494],
    [1228, 378],
    [1230, 386],
    [1100, 502],
  ],
  [
    [809, 350],
    [807, 190],
    [816, 190],
    [817, 350],
  ],
  [
    [966, 323],
    [1028, 296],
    [1102, 337],
    [1040, 359],
    [994, 350],
  ],
  [
    [38, 516],
    [92, 489],
    [128, 536],
    [84, 567],
  ],
];
function segmentDistance(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0],
    dy = (b[1] - a[1]) / 0.58;
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p[0] - a[0]) * dx + ((p[1] - a[1]) * dy) / 0.58) / (dx * dx + dy * dy),
    ),
  );
  return Math.hypot(p[0] - a[0] - dx * t, (p[1] - a[1]) / 0.58 - dy * t);
}
function hits(p: Point, poly: Polygon) {
  let inside = false;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    if (segmentDistance(p, a, b) < 20) return true;
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1])
    )
      inside = !inside;
  }
  return inside;
}
export function walkable(p: Point) {
  const [u, v] = ground(p);
  if (Math.min(u, v, side - u, side - v) < 25) return false;
  if (
    benches.some(
      (b) =>
        Math.abs(b.u - u) < (b.rotated ? 55 : 134) &&
        Math.abs(b.v - v) < (b.rotated ? 134 : 55),
    )
  )
    return false;
  if (zones.some(([a, b]) => Math.abs(a - u) < 104 && Math.abs(b - v) < 104))
    return false;
  if (plants.some((q) => distance(q, p) < 54)) return false;
  if (u < 790 && v < 790 && fixed.some((poly) => hits(p, poly))) return false;
  return true;
}
