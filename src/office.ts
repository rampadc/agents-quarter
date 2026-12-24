import type { FloorGrid } from "./tower/visitors";
import * as T from "three";
import { applyPlan, preset, type Piece } from "./tower/design";
const brass = "#d9a452",
  walnut = "#70412d",
  oak = "#ba7850",
  pine = "#e2ac75",
  paper = "#ffedc9",
  celadon = "#789985",
  tea = "#9d5037",
  indigo = "#334959",
  bark = "#503329",
  linen = "#e5c6a1";
const pi = Math.PI;
export const rooms = [
  ["Whole floor", 0, 0, 14.5],
  ["Courtyard", -8, -6, 5.6],
  ["Tea room", -11, -11, 3.85],
  ["Studio", 6, -8, 5.6],
  ["Library", -8, 8, 5.7],
  ["Garden", 8, 8, 5.8],
  ["Desk", -4, -4.3, 2.35],
  ["Whiteboard", -4, -12.7, 3.1],
  ["Lounge", 0, 0, 3.5],
] as const;
export function buildOffice(
  scene: T.Scene,
  material: (c: string) => T.MeshStandardMaterial,
  sun: T.DirectionalLight,
  person: T.Group,
  projectFloor = 12,
  desks?: T.Matrix4[],
  grid?: FloorGrid,
) {
  let seed = 761;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (a: string[]) => a[Math.floor(rand() * a.length)];
  const cube = new T.BoxGeometry(),
    disc = new T.CylinderGeometry(0.5, 0.5, 1, 20),
    leaf = new T.IcosahedronGeometry(0.5, 1);
  const batches = new Map<
    T.BufferGeometry,
    { matrix: T.Matrix4; color: T.Color }[]
  >();
  const dummy = new T.Object3D();
  // Mirror around the local diagonal when a module faces the opposite aisle.
  let pivot: { x: number; z: number } | undefined;
  function block(
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    shape: T.BufferGeometry = cube,
    angle = 0,
    lean = 0,
  ) {
    if (pivot) {
      const u = x - pivot.x;
      x = pivot.x + z - pivot.z;
      z = pivot.z + u;
      angle = -pi / 2 - angle;
    }
    if (y + h / 2 > 0.27 && y - h / 2 < 1.65) grid?.block(x, z, w, d, angle);
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, angle, lean, "YXZ");
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    if (!batches.has(shape)) batches.set(shape, []);
    batches
      .get(shape)!
      .push({ matrix: dummy.matrix.clone(), color: new T.Color(c) });
  }
  function area(x: number, z: number, a = 0) {
    const cos = Math.cos(a),
      sin = Math.sin(a);
    return (
      c: string,
      u: number,
      y: number,
      v: number,
      w: number,
      h: number,
      d: number,
      g: T.BufferGeometry = cube,
      r = 0,
      lean = 0,
    ) =>
      block(
        c,
        x + u * cos + v * sin,
        y,
        z + v * cos - u * sin,
        w,
        h,
        d,
        g,
        a + r,
        lean,
      );
  }
  const finishes: ((day: boolean) => void)[] = [];
  const lit = new T.MeshBasicMaterial({ color: "#ffe4ac" });

  function lantern(x: number, z: number, h: number) {
    block(walnut, x, h * 0.5, z, 0.062, h, 0.062, disc);
    block(walnut, x, 0.05, z, 0.45, 0.1, 0.45, disc);
    const shade = new T.Mesh(disc, lit);
    shade.scale.set(0.51, 0.68, 0.51);
    if (pivot)
      shade.position.set(pivot.x + z - pivot.z, h, pivot.z + x - pivot.x);
    else shade.position.set(x, h, z);
    scene.add(shade);
    for (let n = -3; n <= 3; n++)
      block("#cf9867", x, h + n * 0.072, z, 0.514, 0.007, 0.514, disc);
    for (const d of [-0.35, -0.29, 0.29, 0.35])
      block(
        d === 0.35 || d === -0.35 ? walnut : oak,
        x,
        h + d,
        z,
        0.535,
        0.024,
        0.535,
        disc,
      );
  }
  function screen(
    x: number,
    z: number,
    w: number,
    h: number,
    a = 0,
    open = false,
  ) {
    const b = area(x, z, a);
    if (!open) b("#f6d9a6", 0, h / 2, 0, w, h, 0.05);
    for (const y of [0.07, h - 0.07, 0.32, h - 0.33])
      b(walnut, 0, y, 0, w, 0.07, 0.103);
    for (let i = 0; i <= Math.round(w / 0.25); i++) {
      const u = w * (i / Math.round(w / 0.25) - 0.5);
      b(i % 5 ? oak : walnut, u, h / 2, 0, i % 5 ? 0.033 : 0.082, h, 0.09);
    }
    for (const y of [0.49, h - 0.49]) b(oak, 0, y, 0, w, 0.028, 0.09);
  }
  function rug(x: number, z: number, w: number, d: number, c: string) {
    block(linen, x, 0.012, z, w, 0.024, d);
    block(c, x, 0.027, z, w - 0.09, 0.011, d - 0.09);
    for (const s of [-1, 1]) {
      for (const edge of [0.13, 0.18])
        block(linen, x, 0.035, z + s * (d / 2 - edge), w - 0.21, 0.005, 0.016);
      for (let u = -w * 0.5 + 0.08; u < w * 0.5; u += 0.1)
        block(
          linen,
          x + u,
          0.012,
          z + s * (d / 2 + 0.036),
          0.043,
          0.012,
          0.092,
        );
    }
  }
  function plant(x: number, z: number, h = 1.8, y = 0) {
    const scale = h / 2;
    const pot = pick([tea, celadon, linen]);
    block(
      pot,
      x,
      y + 0.26 * scale,
      z,
      0.56 * scale,
      0.52 * scale,
      0.56 * scale,
      disc,
    );
    block(
      walnut,
      x,
      y + 0.52 * scale,
      z,
      0.49 * scale,
      0.018,
      0.49 * scale,
      disc,
    );
    for (let j = 0; j < 4; j++) {
      const a = j * 2.4,
        dx = Math.cos(a),
        dz = Math.sin(a),
        t = (1.32 + rand() * 0.6) * scale;
      block(
        bark,
        x + dx * 0.095 * scale,
        y + t * 0.5 + 0.22 * scale,
        z + dz * 0.095 * scale,
        0.03 * scale,
        t - 0.42 * scale,
        0.03 * scale,
        disc,
        -a,
        -0.14,
      );
      for (let l = 0; l < 5; l++) {
        const r = a + l * 2.4;
        block(
          pick(["#415c3a", "#839445", "#a7ad58", "#657c41"]),
          x + (0.18 * dx + Math.cos(r) * 0.14) * scale,
          y + t - l * 0.13 * scale,
          z + (0.18 * dz + Math.sin(r) * 0.14) * scale,
          0.47 * scale,
          0.079 * scale,
          0.225 * scale,
          leaf,
          -r,
          0.46,
        );
      }
    }
  }
  function shelf(x: number, z: number, w: number, h: number, a = 0) {
    const b = area(x, z, a);
    const count = Math.round(h / 0.42);
    b(walnut, 0, h / 2, -0.165, w, h, 0.05);
    for (let j = 0; j <= count; j++)
      b(oak, 0, (j * h) / count, 0, w, 0.055, 0.43);
    for (let i = 0; i <= 3; i++)
      b(oak, w * (i / 3 - 0.5), h / 2, 0, 0.055, h, 0.42);
    for (let j = 0; j < count; j++)
      for (let i = 0; i < 3; i++) {
        const start = w * (i / 3 - 0.5) + 0.09;
        if (rand() < 0.26) {
          b(
            pick([cream, celadon, tea]),
            start + w / 7,
            0.18 + (j * h) / count,
            0,
            0.25,
            0.29,
            0.25,
            leaf,
          );
          continue;
        }
        for (let k = 0; k < w / 3 - 0.23; k += 0.093) {
          const ht = 0.19 + 0.151 * rand();
          b(
            pick([indigo, tea, celadon, linen, "#b68741", paper]),
            start + k,
            (j * h) / count + 0.03 + ht / 2,
            0,
            0.087,
            ht,
            0.27,
          );
        }
      }
  }
  const cream = "#f6e8cf";
  // The two open edges expose the card and a thin veneer below the floorboards.
  block(bark, 0, -0.27, 0, 32.16, 0.42, 32.16);
  block(pine, 0, -0.09, 0, 32.19, 0.075, 32.19);
  for (let j = 0; j < 100; j++) {
    let x = -16;
    while (x < 15.999) {
      const w = Math.min(16 - x, 2.2 + rand() * 3.7);
      block(
        pick(["#c18c63", "#c89368", "#cf996e", "#c69066", "#cf9e70"]),
        x + w / 2,
        -0.031,
        (j - 49.5) * 0.32,
        w - 0.007,
        0.06,
        0.317,
      );
      x += w;
    }
  }
  for (const side of [0, 1]) {
    const wall = side ? area(-16, 0, pi / 2) : area(0, -16);
    for (let i = 0; i < 16; i++) {
      const x = -15 + i * 2;
      wall("#23374c", x, 2, 0, 2, 4, 0.1);
      for (let k = 0; k < 7; k++) {
        const u = x - 0.85 + k * 0.282,
          y = 1 + rand() * 1.3;
        wall(
          pick(["#38566a", "#31455e", "#162938"]),
          u,
          y * 0.5,
          0.08,
          0.274,
          y,
          0.016,
        );
        for (let f = 0.9; f < y; f += 0.18)
          if (rand() > 0.58)
            wall(
              pick(["#ffc981", "#acc2bc"]),
              u,
              f,
              0.097,
              0.063,
              0.079,
              0.008,
            );
      }
      wall(walnut, x - 1, 2, 0.16, 0.125, 4, 0.22);
      wall(oak, x, 1.04, 0.17, 2, 0.125, 0.25);
      wall("#835438", x, 0.49, 0.13, 2, 0.99, 0.16);
      wall(walnut, x, 3.95, 0.15, 2, 0.21, 0.26);
      if (i % 4 === 0 || i % 4 === 3) {
        const sx = x + (i % 4 === 0 ? -0.42 : 0.42);
        wall("#eed6ae", sx, 2.49, 0.225, 1.12, 2.77, 0.048);
        for (let k = -2; k <= 2; k++)
          wall(oak, sx + k * 0.233, 2.49, 0.27, 0.037, 2.8, 0.051);
        for (const k of [1.28, 1.47, 3.42, 3.64])
          wall(walnut, sx, k, 0.27, 1.12, 0.052, 0.05);
      }
    }
  }
  // Arrival and the raised tea floor.
  block(walnut, -15.62, 1.64, -4.5, 0.64, 3.28, 3.86);
  for (const s of [-1, 1])
    block("#907663", -15.27, 1.37, -4.5 + s * 0.66, 0.07, 2.74, 1.29);
  block(brass, -15.25, 2.96, -4.5, 0.1, 0.104, 0.65);
  rug(-13.78, -4.5, 2.5, 3.36, "#566f69");
  block(walnut, -11.56, 0.117, -11.92, 7.7, 0.23, 6.3);
  for (let i = 0; i < 22; i++)
    block(
      i % 2 ? pine : "#d49c68",
      -15.235 + i * 0.35,
      0.241,
      -11.92,
      0.344,
      0.048,
      6.3,
    );
  screen(-11.7, -14.8, 6.65, 3.35);
  shelf(-14.58, -11.46, 4, 1.67, pi / 2);
  function teaSet(x: number, z: number, y: number) {
    block(walnut, x, y + 0.027, z, 0.82, 0.044, 0.46);
    block(celadon, x, y + 0.18, z, 0.32, 0.31, 0.32, leaf);
    block(celadon, x, y + 0.332, z, 0.18, 0.05, 0.18, disc);
    for (const s of [-1, 1]) {
      block(cream, x + 0.285 * s, y + 0.099, z, 0.15, 0.115, 0.15, disc);
      block("#955b34", x + 0.285 * s, y + 0.158, z, 0.128, 0.008, 0.128, disc);
    }
  }
  function table(
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    low = false,
  ) {
    block(walnut, x, h - 0.074, z, w, 0.092, d);
    block(pine, x, h - 0.012, z, w + 0.027, 0.038, d + 0.027);
    for (const s of [-1, 1])
      for (const t of [-1, 1])
        block(
          walnut,
          x + s * (w / 2 - 0.16),
          h / 2,
          z + t * (d / 2 - 0.13),
          0.091,
          h,
          0.091,
        );
    if (low) teaSet(x, z, h);
  }
  table(-11.25, -12, 3.1, 1.35, 0.64, true);
  for (const s of [-1, 1])
    for (const t of [-1, 0, 1]) {
      block("#704632", -11.25 + t, 0.32, -12 + s * 1.18, 0.76, 0.11, 0.72);
      block(
        t === 0 ? tea : celadon,
        -11.25 + t,
        0.417,
        -12 + s * 1.18,
        0.76,
        0.16,
        0.72,
        leaf,
      );
    }
  if (grid && projectFloor > 4) {
    for (const [x, z, angle] of [
      [-11.36, -9.6, -1.99],
      [-12.64, -9.6, -1.34],
      [-10.08, -9.6, 1.79],
      [-9.12, -12, Math.PI / 2],
      [-13.6, -12, -Math.PI / 2],
    ])
      grid.breaks.push({
        kind: "tea",
        target: new T.Vector3(x, 0.265, z),
        angle,
      });
  }
  plant(-8.42, -13.93, 2.46, 0.26);
  lantern(-8.32, -9.56, 1.92);
  lantern(-13.96, -13.89, 1.75);
  screen(-7.83, -11.46, 3.14, 2.5, pi / 2, true);
  // Central madang with a small sculptural pine, stepping stones and bench.
  block(walnut, -9.52, 0.115, -5.22, 4.44, 0.23, 4.44, disc);
  block("#e2cdae", -9.52, 0.24, -5.22, 4.21, 0.026, 4.21, disc);
  for (let i = 0; i < 60; i++) {
    const a = i * 2.4,
      r = Math.sqrt(rand()) * 1.86;
    block(
      pick(["#7c7c60", "#aaa28e", "#8f9858", "#696b48"]),
      -9.52 + r * Math.cos(a),
      0.29,
      -5.22 + r * Math.sin(a),
      0.24 + rand() * 0.55,
      0.18 + rand() * 0.35,
      0.45,
      leaf,
      a,
    );
  }
  block(bark, -9.53, 1.67, -5.22, 0.31, 3.06, 0.34, disc, 0, -0.19);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.39,
      r = 1.32 - i * 0.117,
      h = 1.75 + i * 0.248;
    block(
      walnut,
      -9.5 + (Math.cos(a) * r) / 2,
      h - 0.38,
      -5.22 + (Math.sin(a) * r) / 2,
      0.147,
      Math.hypot(r, 0.87),
      0.15,
      disc,
      -a,
      -Math.atan2(r, 0.85),
    );
    for (let j = 0; j < 5; j++)
      block(
        pick(["#3b6147", "#69804b", "#879750", "#4b6d45"]),
        -9.5 + Math.cos(a) * r + 0.46 * Math.sin(j * 2),
        h + rand() * 0.28,
        -5.22 + Math.sin(a) * r + 0.46 * Math.cos(j * 2),
        1.23,
        0.55,
        1.08,
        leaf,
        j,
      );
  }
  table(-9.6, -2.68, 3.64, 0.61, 0.47);
  lantern(-12, -6.98, 1.48);
  lantern(-7.35, -3.12, 1.36);
  function seat(x: number, z: number, s: number, c: string) {
    const b = area(x, z, s);
    b(walnut, 0, 0.232, 0, 0.094, 0.41, 0.094, disc);
    b(bark, 0, 0.053, 0, 0.485, 0.063, 0.485, disc);
    b(c, 0, 0.456, 0, 0.568, 0.126, 0.539);
    b(walnut, 0, 0.679, 0.229, 0.556, 0.46, 0.081);
    b(c, 0, 0.733, 0.203, 0.56, 0.36, 0.095);
  }
  function meeting(x: number, z: number, w: number) {
    rug(x, z, w, w * 0.85, "#69817b");
    table(x, z, w * 0.69, 1.22, 0.78);
    for (let i = 0; i < (w > 4 ? 3 : 2); i++)
      for (const s of grid && w === 5.86 && projectFloor > 4 ? [1] : [-1, 1])
        seat(
          x + (i - (w > 4 ? 1 : 0.5)) * 1.09,
          z + s * 1.03,
          s > 0 ? 0 : pi,
          s > 0 ? tea : indigo,
        );
    teaSet(x, z, 0.78);
    screen(x - w * 0.48, z, w * 0.75, 2.29, pi / 2, true);
    block(walnut, x, 1.36, z - w * 0.414, w * 0.76, 2.5, 0.135);
    block(paper, x, 1.43, z - w * 0.414 + 0.08, w * 0.716, 2.15, 0.03);
    for (let j = 0; j < 12; j++)
      block(
        pick([celadon, tea, "#ebbb5b"]),
        x + ((j % 4) - 1.5) * 0.42,
        1.84 - 0.383 * Math.floor(j / 4),
        z - w * 0.414 + 0.12,
        0.31,
        0.232,
        0.019,
      );
  }
  meeting(-4, -11.6, 5.86);
  if (grid && projectFloor > 4) {
    for (const side of [-1, 1]) {
      const x = -4 + side * 1.42;
      for (let row = 0; row < 3; row++) {
        block(
          row === 0 ? celadon : tea,
          x,
          1.85 - row * 0.37,
          -13.9,
          0.46,
          0.034,
          0.02,
        );
        block(indigo, x - 0.04, 1.75 - row * 0.37, -13.9, 0.38, 0.021, 0.02);
      }
    }
    block(oak, -4, 0.47, -13.86, 4.18, 0.065, 0.17);
  }
  plant(-1.12, -13.68, 2.47);
  shelf(-3.87, -7.64, 4.7, 1.41);
  screen(-4.12, -6.62, 4.36, 2.37);
  rug(-4, -4.51, 4.76, 3.92, "#9c5438");
  plant(-6, -6, 2.02);
  lantern(-2.01, -5.99, 1.9);
  plant(-2, -1.45, 2.09);
  function lounge(x: number, z: number) {
    rug(x, z, 4.1, 4.08, "#597773");
    shelf(x, z - 1.79, 3.82, 1.76);
    block(walnut, x, 0.26, z - 0.87, 3.14, 0.43, 0.88);
    block("#808644", x, 0.82, z - 1.222, 3.12, 0.91, 0.24);
    for (let k = -1; k <= 1; k++) {
      block("#9fa05d", x + k, 0.521, z - 0.83, 0.989, 0.254, 0.78);
      block(
        k ? tea : linen,
        x + k,
        0.905,
        z - 1,
        0.6,
        0.6,
        0.36,
        leaf,
        k * 0.3,
      );
    }
    if (grid && projectFloor > 4) {
      // Keep an open path between the low table and all three sofa cushions.
      table(x, z + 1.12, 1.99, 0.68, 0.48, true);
      for (const k of [0, -1, 1]) {
        const point = (offset: number) =>
          pivot
            ? new T.Vector3(x + offset, 0.04, z + k)
            : new T.Vector3(x + k, 0.04, z + offset);
        grid.breaks.push({
          kind: "sofa",
          target: point(0.08),
          seat: point(-0.66).setY(0.148),
          angle: pivot ? -pi / 2 : pi,
        });
      }
      lantern(x - 1.743, z + 0.88, 1.71);
      return;
    }
    table(x, z + 0.31, 1.99, 0.81, 0.48, true);
    for (const s of [-1, 1])
      block(
        s > 0 ? tea : linen,
        x + s * 0.653,
        0.241,
        z + 1.356,
        0.721,
        0.46,
        0.721,
        disc,
      );
    lantern(x - 1.743, z + 0.66, 1.81);
  }
  function bar(x: number, z: number) {
    screen(x, z - 1.716, 3.8, 2.44);
    block("#47685f", x, 0.475, z - 1.205, 3.55, 0.95, 0.826);
    block(pine, x, 0.961, z - 1.205, 3.68, 0.104, 0.91);
    block(oak, x, 1.792, z - 1.51, 3.62, 0.079, 0.376);
    for (let j = -3; j <= 3; j++)
      block(
        j % 2 ? cream : celadon,
        x + j * 0.409,
        1.937,
        z - 1.47,
        0.215,
        0.214,
        0.215,
        disc,
      );
    block(indigo, x - 0.99, 1.345, z - 1.21, 0.562, 0.66, 0.538);
    block(brass, x - 0.99, 1.453, z - 0.936, 0.442, 0.1, 0.028);
    teaSet(x + 0.34, z - 1.21, 1.019);
    table(x, z + 0.48, 2.84, 0.77, 0.986);
    for (let s = -1; s <= 1; s++) {
      block(walnut, x + s, 0.326, z + 1.347, 0.177, 0.652, 0.177, disc);
      block(tea, x + s, 0.67, z + 1.347, 0.56, 0.117, 0.56, disc);
    }
    plant(x + 1.68, z + 0.431, 1.72);
  }
  // Layered ink mountains printed across six hinged paper panels.
  function landscape(x: number, z: number, w: number, y: number) {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 384;
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#f6ddac";
    c.fillRect(0, 0, 1024, 384);
    c.fillStyle = "#c45539";
    c.beginPath();
    c.arc(695, 95, 61, 0, pi * 2);
    c.fill();
    for (let j = 0; j < 4; j++) {
      c.fillStyle = ["#bea279", "#82917a", "#436860", "#284553"][j];
      c.beginPath();
      c.moveTo(0, 384);
      for (let u = 0; u <= 1024; u += 2) {
        const v =
          149 +
          j * 50 +
          51 * Math.sin(u * 0.012 + j * 3) +
          21 * Math.sin(u * 0.036 + j * 1.9) +
          8 * Math.sin(u * 0.091) +
          rand() * 5;
        c.lineTo(u, v);
      }
      c.lineTo(1024, 384);
      c.fill();
    }
    for (let j = 0; j < 43000; j++) {
      c.fillStyle = j % 2 ? "#ffefa42b" : "#47230726";
      c.fillRect(rand() * 1024, rand() * 384, 1 + rand() * 4, 1);
    }
    for (let j = 0; j <= 6; j++) {
      c.fillStyle = "#653f28";
      c.fillRect((1024 * j) / 6 - 3, 0, 6, 384);
    }
    const print = new T.CanvasTexture(canvas);
    print.colorSpace = T.SRGBColorSpace;
    const painting = new T.Mesh(
      new T.PlaneGeometry(w, w * 0.375),
      new T.MeshStandardMaterial({ map: print }),
    );
    painting.position.set(x, y, z);
    scene.add(painting);
    block(walnut, x, y, z - 0.048, w + 0.11, w * 0.375 + 0.12, 0.06);
  }
  landscape(-11.7, -14.65, 5.6, 1.89);
  landscape(-4, -6.48, 3.56, 1.51);

  const people: { matrix: T.Matrix4; color: string }[] = [];
  const shared = desks && projectFloor <= 4;
  if (shared) {
    // Common floors share the arrival court but have no project seating.
    if (projectFloor === 1) {
      block("#41535d", -4, 0.51, -3.9, 5, 1.02, 1.06);
      block(linen, -4, 1.05, -3.9, 5.12, 0.09, 1.14);
      for (let i = -11; i <= 11; i++)
        block(oak, -4 + i * 0.212, 0.53, -3.35, 0.07, 0.98, 0.04);
      for (const x of [-5.1, -2.9]) block(ink, x, 1.34, -4, 0.74, 0.48, 0.058);
      lounge(-10, 6);
      lounge(9, -9);
      for (const x of [1, 8])
        for (const z of [2, 10]) {
          rug(x, z, 5.7, 4.2, "#8b7964");
          landscape(x, z - 1.55, 4.9, 1.72);
          table(x, z + 0.96, 3, 0.64, 0.43);
          lantern(x - 2.19, z, 1.8);
        }
      for (const x of [-11, -5, 3, 10]) plant(x, 13, 2.15);
    } else if (projectFloor === 2) {
      bar(-4, -4);
      bar(6, -12);
      lounge(-10, 10);
      lounge(10, 10);
      for (const x of [-10, -3, 4, 11])
        for (const z of [2, 6]) {
          table(x, z, 4.32, 1.14, 0.76);
          teaSet(x, z, 0.77);
          for (const s of [-1, 1])
            for (const u of [-1.32, 0, 1.32])
              seat(x + u, z + s * 1.01, s > 0 ? 0 : pi, s > 0 ? tea : celadon);
        }
      for (const x of [3, 10]) {
        rug(x, -5, 4.5, 4.5, indigo);
        table(x, -5, 1.6, 1.6, 0.78, true);
        teaSet(x, -5, 0.79);
        for (const s of [-1, 1]) seat(x, -5 + s * 1.17, s > 0 ? 0 : pi, cream);
      }
    } else if (projectFloor === 3) {
      for (const x of [-10, -3, 4, 11])
        for (const z of [4, 11]) meeting(x, z, 5.5);
      block(walnut, 7, 0.18, -12, 12, 0.36, 3.6);
      block(ink, 7, 2.19, -13.4, 6.2, 3.4, 0.18);
      block(paper, 7, 2.19, -13.28, 6, 3.2, 0.08);
      block(oak, 3, 0.96, -11.7, 1, 1.2, 0.7);
      for (let row = 0; row < 5; row++)
        for (let col = -4; col <= 4; col++)
          if (col) seat(7 + col * 1.15, -9 + row * 1.58, 0, indigo);
      lounge(-4, -4);
    } else {
      for (const x of [-10, -3, 4, 11]) {
        lounge(x, 10);
        shelf(x, 13.9, 4.7, 2.2);
      }
      for (const x of [3, 10]) {
        lounge(x, -10);
        lounge(x, -4);
      }
      for (const x of [-10, -3, 4, 11]) {
        rug(x, 3, 5.4, 5.4, "#6f825e");
        for (const u of [-1, 0, 1])
          plant(x + u, 2 + u * 0.35, 2.7 - Math.abs(u) * 0.7);
        table(x, 4.3, 3.8, 0.73, 0.44);
        lantern(x + 2, 4.5, 1.6);
      }
      bar(-4, -4);
    }
  }
  const plan: Piece[] = shared
    ? []
    : (JSON.parse(
        localStorage.getItem("office-v1-" + projectFloor) ?? "null",
      ) ??
      preset(
        projectFloor === 19
          ? [2, 1, 5, 0, 4, 3]
          : projectFloor === 3
            ? [3, 2, 2, 5, 2, 3]
            : [0, 5, 3, 2, 1, 4],
      ));
  if (desks && !shared) {
    applyPlan(plan);
    grid?.block(-4, -4.55, 2.42, 2.04);
  }
  for (const [i, p] of plan.entries()) {
    const x = (p.u * 32) / 1480 - 16,
      z = (p.v * 32) / 1480 - 16;
    if (p.kind === 6) {
      plant(x, z, 2.24);
      if (x > 0 && z > 0) {
        plant(x + 0.32, z - 0.33, 1.33);
        plant(x - 0.34, z + 0.26, 1);
        // Approach the small planter on the west side of the garden cluster.
        if (grid && projectFloor > 4 && x > 5 && x < 10)
          grid.breaks.push({
            kind: "garden",
            target: new T.Vector3(x - 1.2, 0.012, z + 0.69),
            angle: -0.85,
          });
      }
      continue;
    }
    if (p.kind >= 0) {
      pivot = p.turn ? { x, z } : undefined;
      if (p.kind === 2) {
        shelf(x, z - 1.66, 3.94, 2.32);
        block(walnut, x, 1.56, z - 1.43, 1.43, 1.18, 0.04);
        block(paper, x, 1.56, z - 1.4, 1.35, 1.11, 0.03);
        for (let k = 0; k < 6; k++)
          block(
            k % 2 ? celadon : tea,
            x + ((k % 3) - 1) * 0.31,
            1.72 - 0.283 * Math.floor(k / 3),
            z - 1.37,
            0.23,
            0.173,
            0.01,
          );
        table(x, z, 2.95, 1.15, 0.74);
        for (const side of [-1, 1]) seat(x + 0.73 * side, z + 1.01, 0, celadon);
        lantern(x - 1.73, z + 0.88, 1.71);
        plant(x + 1.61, z + 0.96, 1.55);
        for (let k = 0; k < 4; k++)
          block(
            [tea, cream, celadon, linen][k],
            x - 0.67,
            0.785 + k * 0.072,
            z,
            0.47,
            0.071,
            0.335,
            cube,
            0.06 * k,
          );
      } else if (p.kind === 4) {
        block("#526958", x, 0.023, z, 3.78, 0.04, 3.78, disc);
        block("#9baf8b", x, 0.05, z, 3.56, 0.023, 3.56, disc);
        block(walnut, x, 0.4, z, 0.47, 0.72, 0.47, disc);
        block(pine, x, 0.786, z, 1.78, 0.112, 1.78, disc);
        teaSet(x, z, 0.84);
        for (let k = 0; k < 4; k++)
          seat(
            x + Math.sin((k * pi) / 2) * 1.27,
            z + Math.cos((k * pi) / 2) * 1.27,
            (k * pi) / 2,
            k % 2 ? indigo : tea,
          );
        screen(x, z - 1.99, 3.5, 1.84, 0, true);
        for (let k = -2; k <= 2; k++)
          plant(x + 0.72 * k, z - 1.662, 1.47 + Math.abs(k) * 0.59);
        lantern(x - 1.5, z + 1.47, 1.55);
        plant(x + 1.54, z + 1.39, 1.75);
      } else if (p.kind === 0) meeting(x, z, 3.96);
      else if (p.kind === 3 || p.kind === 5) lounge(x, z);
      else bar(x, z);
      pivot = undefined;
      continue;
    }
    const a = p.turn ? pi / 2 : 0,
      b = area(x, z, a);
    const tint = x < 0 ? "#76806a" : z < 0 ? "#577478" : "#985a44";
    b("#654537", 0, 0.014, 0, 5.27, 0.023, 3.38);
    b(
      x < 0 ? "#a5a07b" : z < 0 ? "#97a296" : "#b78062",
      0,
      0.03,
      0,
      5.2,
      0.014,
      3.31,
    );
    for (const side of [-1, 1]) {
      b(linen, 0, 0.039, side * 1.55, 5.07, 0.006, 0.03);
      for (let k = -7; k <= 7; k++)
        b(
          linen,
          k * 0.319,
          0.039,
          side * 1.48,
          0.063,
          0.006,
          0.063,
          cube,
          0.785,
        );
    }
    b(walnut, 0, 0.764, 0, 5.03, 0.116, 1.671);
    b("#edbf88", 0, 0.84, 0, 5.084, 0.057, 1.704);
    for (const s of [-1, 1]) {
      b(walnut, s * 2.27, 0.39, 0, 0.128, 0.764, 1.53);
      b(tint, s * 1.42, 1.083, 0, 1.69, 0.434, 0.07);
      b(pine, s * 1.42, 1.308, 0, 1.72, 0.054, 0.083);
      for (let j = -1; j <= 1; j++) {
        const u = j * 1.66;
        if (desks) {
          const angle = a + (s > 0 ? 0 : pi);
          grid?.block(
            x + u * Math.cos(a) + s * 1.18 * Math.sin(a),
            z + s * 1.18 * Math.cos(a) - u * Math.sin(a),
            0.62,
            0.87,
            angle,
          );
          desks.push(
            new T.Matrix4()
              .makeRotationY(angle)
              .setPosition(
                x + u * Math.cos(a) + s * 0.285 * Math.sin(a),
                0.006,
                z + s * 0.285 * Math.cos(a) - u * Math.sin(a),
              ),
          );
        } else
          seat(
            x + u * Math.cos(a) + s * 1.104 * Math.sin(a),
            z + s * 1.104 * Math.cos(a) - u * Math.sin(a),
            a + (s === 1 ? 0 : pi),
            tint,
          );
        if (
          desks
            ? false
            : (j === (i % 3) - 1 && s === (i % 2 ? 1 : -1)) ||
              (i % 4 === 0 && j === 1 && s === -1)
        ) {
          const angle = a + (s > 0 ? 0 : pi);
          const pos = new T.Vector3(
            x + u * Math.cos(a) + s * 1.076 * Math.sin(a),
            0.006,
            z + s * 1.076 * Math.cos(a) - u * Math.sin(a),
          );
          people.push({
            matrix: new T.Matrix4().makeRotationY(angle).setPosition(pos),
            color: [tea, indigo, celadon, cream, "#ac784d"][i % 5],
          });

          b(cream, u - 0.472, 0.951, s * 0.515, 0.118, 0.16, 0.118, disc);
          b(walnut, u - 0.472, 1.032, s * 0.515, 0.102, 0.004, 0.102, disc);
          b(ink, u, 0.896, s * 0.5, 0.617, 0.046, 0.392);
          b(indigo, u, 1.123, s * 0.329, 0.617, 0.422, 0.038);
          b("#729aaa", u, 1.123, s * 0.352, 0.565, 0.364, 0.009);
        }
        if (rand() < 0.42)
          b(
            pick([tea, cream, indigo]),
            u + 0.48,
            0.899,
            s * 0.49,
            0.273,
            0.05,
            0.369,
            cube,
            0.086,
          );
      }
    }
    plant(x, z, 0.727, 0.87);
    if (i > 7)
      for (const side of [-1, 1])
        plant(
          x + Math.cos(a) * side * 0.59,
          z - Math.sin(a) * side * 0.59,
          0.625,
          0.87,
        );
    const sign = i % 2 ? 1 : -1;
    b(walnut, sign * 2.38, 1, 0, 0.096, 0.31, 0.096, disc);
    b(linen, sign * 2.38, 1.29, 0, 0.322, 0.317, 0.322, disc);
    b(tea, sign * 2.38, 1.456, 0, 0.326, 0.026, 0.326, disc);
    for (const side of [-1, 1]) {
      b(walnut, side * 2.375, 0.46, 0, 0.28, 0.66, 1.54);
      for (let k = 0; k < 7; k++)
        b(oak, side * 2.522, 0.458, (k - 3) * 0.213, 0.04, 0.648, 0.053);
      b("#c8894b", side * 1.63, 1.111, 0.049, 0.201, 0.169, 0.019);
      b(cream, side * 1.421, 1.086, 0.046, 0.165, 0.198, 0.015);
    }
  }
  if (grid && projectFloor > 4) {
    // Reading spaces in the library aisle. Preserve clearance for custom layouts.
    for (const [x, z, angle] of [
      [-9.44, 7.68, -1.72],
      [-7.36, 9.44, -2.9],
    ]) {
      const target = new T.Vector3(x, 0.012, z);
      if (grid.free(target))
        grid.breaks.push({ kind: "library", target, angle });
    }
  }
  // Share one seated pose across occupied stations. The courtyard desk remains live.
  const inv = person.matrixWorld.clone().invert();
  person.traverse((o) => {
    if (!(o instanceof T.Mesh) || !people.length) return;
    const m = new T.InstancedMesh(
      o.geometry,
      material("#ffffff"),
      people.length,
    );
    const local = inv.clone().multiply(o.matrixWorld);
    const original = (o.material as T.MeshStandardMaterial).color;
    people.forEach((p, i) => {
      const transform = p.matrix.clone().multiply(local);
      if (local.elements[13] > 1.14) {
        const delta = ((i % 3) - 1) * 0.21;
        transform.premultiply(
          p.matrix
            .clone()
            .multiply(new T.Matrix4().makeRotationY(delta))
            .multiply(p.matrix.clone().invert()),
        );
      }
      m.setMatrixAt(i, transform);
      const color = ["82916a", "94a279", "a1ab76", "67754e"].includes(
        original.getHexString(),
      )
        ? new T.Color(p.color)
        : original;
      m.setColorAt(i, color);
    });
    m.castShadow = true;
    scene.add(m);
  });
  // Only retint the windows, paper screens and textiles. Preserve the
  // furniture instances, routes and actor timelines during a time change.
  const daylight = new Map(
    Object.entries({
      "23374c": "#acd9ed",
      "38566a": "#89aabb",
      "31455e": "#799caf",
      "162938": "#688496",
      ffc981: "#e4f5ff",
      acc2bc: "#b5d5df",
      eed6ae: "#fff6e4",
      f6d9a6: "#f9ebce",
      "789985": "#88aa92",
      "334959": "#476478",
      "9d5037": "#b46247",
    }).map(([key, value]) => [key, new T.Color(value)]),
  );
  for (const [geo, entries] of batches) {
    const m = new T.InstancedMesh(geo, material("#ffffff"), entries.length);
    entries.forEach(({ matrix, color }, i) => {
      m.setMatrixAt(i, matrix);
      m.setColorAt(i, color);
    });
    if (grid) {
      const changes = entries.flatMap(({ color }, index) => {
        const bright = daylight.get(color.getHexString());
        return bright ? [{ index, color, bright }] : [];
      });
      finishes.push((day) => {
        for (const { index, color, bright } of changes)
          m.setColorAt(index, day ? bright : color);
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      });
    }
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  }
  if (grid)
    scene.userData.setDay = (day: boolean) => {
      lit.color.set(day ? "#e2d3bd" : "#ffe4ac");
      for (const finish of finishes) finish(day);
    };
  sun.position.set(-13, 34, 10);
  Object.assign(sun.shadow.camera, {
    left: -24,
    right: 24,
    top: 24,
    bottom: -24,
    near: 0.1,
    far: 80,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.025;
  return people.map((p) => new T.Vector3().setFromMatrixPosition(p.matrix));
}
const ink = "#352933";
