import Phaser from "phaser";
import { roomHeight, roomWidth, seatedWorkerPoses, workerPoses, type WorkerPose } from "./simulation";
import { roomWidths } from "./world-layout";

type Point = [number, number];
type Paint = ReturnType<typeof pixelBrush>;
type Illustration = (paint: Paint) => void;

const ink = "#2c2027";
const darkWood = "#533229";
const wood = "#975935";
const honey = "#ca8a4d";
const maple = "#edb979";
const lightWood = "#ffe0a2";
const navy = "#243047";
const slate = "#465d73";
const blue = "#6490a7";
const white = "#f4d9ad";
const iron = "#404050";
const paper = "#ffe9bd";
const brass = "#e3aa57";

export const propOrigins = { x: 0.5, y: 0.875 };
export const workerOrigins = { x: 0.5, y: 60 / 64 };
export const project = (x: number, y: number) => ({
  x: 330 + (x - y) * 24,
  y: 110 + (x + y) * 12,
});

function pixelBrush(ctx: CanvasRenderingContext2D, ox: number, oy: number) {
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x + ox), Math.round(y + oy), w, h);
  };

  const line = (x: number, y: number, endX: number, endY: number, color: string) => {
    x = Math.round(x);
    y = Math.round(y);
    endX = Math.round(endX);
    endY = Math.round(endY);
    const dx = Math.abs(endX - x);
    const dy = -Math.abs(endY - y);
    const sx = x < endX ? 1 : -1;
    const sy = y < endY ? 1 : -1;
    let error = dx + dy;
    for (;;) {
      rect(x, y, 1, 1, color);
      if (x === endX && y === endY) break;
      const twice = 2 * error;
      if (twice >= dy) { error += dy; x += sx; }
      if (twice <= dx) { error += dx; y += sy; }
    }
  };

  // Scanline fill keeps projected edges on the same pixel grid as the sprites.
  const poly = (points: Point[], fill: string, border?: string) => {
    const rows = points.map((point) => point[1]);
    for (let y = Math.ceil(Math.min(...rows)); y < Math.max(...rows); y++) {
      const edges: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const [ax, ay] = points[i];
        const [bx, by] = points[(i + 1) % points.length];
        if ((ay <= y && by > y) || (by <= y && ay > y)) {
          edges.push(ax + ((bx - ax) * (y - ay)) / (by - ay));
        }
      }
      edges.sort((a, b) => a - b);
      for (let i = 0; i + 1 < edges.length; i += 2) {
        rect(Math.ceil(edges[i]), y, Math.ceil(edges[i + 1]) - Math.ceil(edges[i]), 1, fill);
      }
    }
    if (border) {
      points.forEach(([x, y], i) => {
        const [nx, ny] = points[(i + 1) % points.length];
        line(x, y, nx, ny, border);
      });
    }
  };

  const block = (x: number, y: number, w: number, h: number, fill: string, edge = ink) => {
    rect(x, y, w, h, edge);
    rect(x + 1, y + 1, w - 2, h - 2, fill);
  };

  const box = (
    x: number, y: number, w: number, d: number, h: number,
    top: string, front: string, side: string, edge = ink,
  ) => {
    const rise = Math.floor(w / 2);
    const fall = Math.floor(d / 2);
    poly([[x - d, y + fall], [x + w - d, y + rise + fall], [x + w - d, y + rise + fall + h], [x - d, y + fall + h]], front, edge);
    poly([[x + w - d, y + rise + fall], [x + w, y + rise], [x + w, y + rise + h], [x + w - d, y + rise + fall + h]], side, edge);
    poly([[x, y], [x + w, y + rise], [x + w - d, y + rise + fall], [x - d, y + fall]], top, edge);
  };

  const shade = (width: number, depth: number, shift = 0) => {
    poly([[-width, shift], [-Math.floor(width / 2), shift - depth], [9, shift - depth - 2], [width, shift - 1], [width - 6, shift + depth], [-12, shift + depth + 2]], "#291c29a2");
    poly([[-width + 4, shift], [-6, shift - depth], [width - 3, shift], [5, shift + depth]], "#261b2b9a");
  };

  return { rect, line, poly, block, box, shade };
}

const floorPoint = (x: number, y: number, height = 0): Point => {
  const point = project(x, y);
  return [point.x, point.y - height];
};

export function drawRoom({ rect, line, poly }: Paint, width: number, day = false) {
  const diamond = (x1: number, y1: number, x2: number, y2: number): Point[] => [
    floorPoint(x1, y1), floorPoint(x2, y1), floorPoint(x2, y2), floorPoint(x1, y2),
  ];
  const [far, right, front, left] = diamond(0, 0, width, roomHeight);
  const shadowPoint = ([x, y]: Point, dy: number): Point => [x, y + dy];
  const outset = ([x, y]: Point, dx: number, dy: number): Point => [x + dx, y + dy];

  poly([outset(left, -19, 17), outset(far, -1, 10), outset(right, 18, 12), outset(right, 21, 30), outset(front, 13, 40), outset(front, -36, 32), outset(left, -23, 40)], "#14121e86");
  poly([outset(left, 0, 16), outset(far, 0, 16), outset(right, 8, 15), outset(right, 7, 25), outset(front, 2, 31), outset(left, -1, 27)], "#171522ba");
  poly([left, front, shadowPoint(front, 20), shadowPoint(left, 20)], "#604135", "#281e2a");
  poly([front, right, shadowPoint(right, 20), shadowPoint(front, 20)], "#402e33", "#281e2a");
  line(...outset(left, 1, 15), ...shadowPoint(front, 15), "#7e5641");
  line(...shadowPoint(front, 15), ...shadowPoint(right, 15), "#654439");
  line(...outset(left, 1, 19), ...shadowPoint(front, 19), "#33252e");
  line(...shadowPoint(front, 19), ...shadowPoint(right, 19), "#2a222d");

  poly([far, right, front, left], "#965b39", "#291e2a");
  const floor = ["#ae7048", "#b4794d", "#ba7e50", "#a86b46", "#b0754b", "#b87a4e", "#ac6c47", "#b2774f"];
  for (let row = 0; row < roomHeight * 4; row++) {
    const y = row / 4;
    const offset = (row % 4) * 0.43;
    for (let index = -1; index < 8; index++) {
      const x = Math.max(0, index * 1.74 + offset);
      const end = Math.min(width, (index + 1) * 1.74 + offset);
      if (end <= x) continue;
      const seed = (row * 71 + (index + 2) * 43 + row * index * 3) >>> 0;
      const points = diamond(x, y, end, y + 0.25);
      const [a, b, c] = points;
      poly(points, floor[seed % floor.length]);
      line(...a, ...b, "#995e3f");
      line(...b, ...c, "#905539");
      if (end - x > 0.6) {
        const grain = x + 0.16 + ((seed >> 3) % 9) / 20;
        line(...floorPoint(grain, y + 0.15), ...floorPoint(Math.min(grain + 0.28 + (seed % 7) / 20, end - 0.08), y + 0.15), seed % 3 === 0 ? "#d5945b" : "#c28554");
      }
    }
  }

  // The two exposed thresholds have a brass edge and recessed footing.
  poly([left, front, shadowPoint(front, 7), shadowPoint(left, 7)], "#805038", ink);
  poly([front, right, shadowPoint(right, 7), shadowPoint(front, 7)], "#683f36", ink);
  line(...left, ...front, "#e8a562");
  line(...front, ...right, "#cb8d54");
  line(...outset(left, 4, 3), ...outset(front, -1, 1), "#ae7047");
  line(...outset(front, 3, 0), ...outset(right, -3, 2), "#ab7048");

  function wall(north: boolean, start: number, end: number) {
    const at = (u: number, h: number): Point => north ? floorPoint(u, 0, h) : floorPoint(0, u, h);
    const panel = (x1: number, h1: number, x2: number, h2: number, fill: string, edge?: string) => {
      poly([at(x1, h1), at(x2, h1), at(x2, h2), at(x1, h2)], fill, edge);
    };
    const rail = (h: number, color: string) => line(...at(start, h), ...at(end, h), color);
    const direction = north ? 1 : -1;
    const outside = ([x, y]: Point): Point => [x + direction * 8, y - 4];
    const plaster = north ? "#e0bfa1" : "#c49e88";
    const ceiling = north ? "#f6dbb6" : "#ead1ac";
    panel(start, 0, end, 72, plaster, "#533a3c");
    poly([at(start, 72), at(end, 72), outside(at(end, 72)), outside(at(start, 72))], ceiling, ink);
    poly([at(end, 0), at(end, 72), outside(at(end, 72)), outside(at(end, 0))], north ? "#b68d73" : "#906356", ink);
    rail(71, "#fff0ce");
    rail(67, north ? "#ce9f82" : "#b38470");
    rail(65, north ? "#f0d1ad" : "#d9b394");
    panel(start, 1, end, 15, north ? "#806053" : "#6c4a46");
    rail(15, "#583e3e");
    rail(13, north ? "#c8946d" : "#b17d65");
    rail(4, "#a97556");
    rail(1, "#48323a");

    for (let x = start + 0.22; x < end - 0.2; x += 0.47) {
      const speckle = Math.round(x * 79) % 41;
      const [px, py] = at(x, 20 + speckle);
      rect(px, py, speckle % 3 + 1, 1, north ? "#d6aa91" : "#b78e78");
    }

    function window(x1: number, x2: number) {
      panel(x1 - 0.1, 20, x2 + 0.1, 64, "#a27862", "#624950");
      panel(x1 - 0.025, 23, x2 + 0.025, 62, "#704f54");
      panel(x1, 25, x2, 61, day ? "#8fc3dd" : "#354761");
      panel(x1, 26, x2, 55, day ? "#a9d6e6" : "#425e7c");
      panel(x1, 25, x2, 39, day ? "#d3eaea" : "#668297");
      for (let building = 0, x = x1; x < x2 - 0.03; building++, x += 0.19) {
        const width = Math.min(0.1875, x2 - x);
        const tall = 32 + ((building * 29 + Math.round(x1 * 18)) % 14);
        panel(x, 25, x + width, tall, building % 3 === 0 ? (day ? "#7d9aaa" : "#28334b") : day ? "#92adb8" : "#32425c");
        if (building % 2 === 0) {
          for (let h = tall - 4; h > 27; h -= 5) {
            const [lightX, lightY] = at(x + width * 0.45, h);
            rect(lightX, lightY, 1 + (building % 4 === 0 ? 1 : 0), 1, day ? "#c6dce0" : (h + building) % 3 === 0 ? "#a5baba" : "#e2b16a");
          }
        }
      }
      for (let x = x1 + 0.12, i = 0; !day && x < x2; x += 0.31, i++) {
        const [px, py] = at(x, 48 + (i * 7) % 11);
        rect(px, py, 1, 1, i % 2 ? "#a6acc3" : "#d2b993");
      }
      panel(x1 + 0.16, 26, x1 + 0.23, 58, "#8c9ca35a");
      panel(x2 - 0.32, 26, x2 - 0.24, 58, "#7899a35a");
      for (let x = x1 + 0.69; x < x2 - 0.18; x += 0.71) {
        panel(x, 24, x + 0.105, 62, "#c39880");
        line(...at(x + 0.035, 24), ...at(x + 0.035, 61), "#ead0a9");
        line(...at(x + 0.105, 24), ...at(x + 0.105, 61), "#6e575c");
      }
      line(...at(x1 - 0.065, 62), ...at(x2 + 0.045, 62), "#f7dcba");
      line(...at(x1, 42), ...at(x2, 42), "#ad9e92");
      line(...at(x1, 41), ...at(x2, 41), "#625d65");
      poly([at(x1 - 0.16, 23), at(x2 + 0.15, 23), [at(x2 + 0.15, 23)[0] - direction * 4, at(x2 + 0.15, 23)[1] + 2], [at(x1 - 0.16, 23)[0] - direction * 4, at(x1 - 0.16, 23)[1] + 2]], "#f1d4a8", "#805d53");
      line(...at(x1 - 0.11, 19), ...at(x2 + 0.09, 19), "#72554d");
      line(...at(x1 - 0.01, 18), ...at(x2, 18), "#a57562");
    }

    if (north) {
      window(0.44, 2.62);
      window(3.05, 5.20);
      if (end >= 8) window(5.68, 7.84);
      if (end >= 11) window(8.31, 10.46);
      if (end === roomWidth) {
        const [x, y] = at(11.15, 54);
        rect(x - 5, y - 7, 13, 13, "#916e60");
        rect(x - 6, y - 8, 13, 13, "#4d3a40");
        rect(x - 4, y - 6, 9, 9, "#eed2a8");
        rect(x, y - 4, 1, 4, "#59433d");
        rect(x + 1, y - 1, 2, 1, "#59433d");
        rect(x - 4, y + 6, 9, 2, "#ae8066");
      }
    } else if (start === 0) {
      window(0.5, 2.68);
      window(3.06, 5.22);
      window(5.67, 7.84);
    } else if (end >= 12) {
      window(10.13, 11.72);
    }
  }

  poly([floorPoint(0, 0), floorPoint(width, 0), floorPoint(width, 0.37), floorPoint(0.34, 0.37), floorPoint(0.34, 8.5), floorPoint(0, 8.5)], "#4d30324d");
  poly(diamond(0, 9.78, 0.34, roomHeight), "#4d30324d");
  wall(true, 0, width);
  wall(false, 0, 8.5);
  wall(false, 9.78, roomHeight);

  poly([floorPoint(0, 8.5, 72), floorPoint(0, 8.68, 72), floorPoint(0, 8.68), floorPoint(0, 8.5)], "#b3876c", "#634849");
  poly([floorPoint(0, 9.6, 72), floorPoint(0, 9.78, 72), floorPoint(0, 9.78), floorPoint(0, 9.6)], "#bc9177", "#634849");
  poly(diamond(0, 8.68, 0.24, 9.6), "#c79a64", "#6d493b");
  line(...floorPoint(0.06, 8.73), ...floorPoint(0.06, 9.57), "#eed397");
  line(...floorPoint(0, 8.65, 69), ...floorPoint(0, 9.62, 69), "#dcc19e");
  line(...floorPoint(0, 8.65, 67), ...floorPoint(0, 9.62, 67), "#674547");
}

function monitor({ poly, line, rect }: Paint, x: number, y: number, w = 23) {
  const skew = Math.round(w * 0.34);
  poly([[x + 9, y + 17], [x + 17, y + 21], [x + 13, y + 24], [x + 3, y + 20]], "#44404d", ink);
  rect(x + 10, y + 12, 5, 8, ink);
  rect(x + 11, y + 11, 3, 8, slate);
  poly([[x - 3, y - skew - 7], [x, y - skew - 9], [x, y + 12], [x - 3, y + 9]], "#443442", ink);
  poly([[x, y - skew - 9], [x + w, y - 9], [x + w, y + 12], [x, y + 12 - skew]], "#35303d", ink);
  poly([[x + 2, y - skew - 7], [x + w - 2, y - 8], [x + w - 2, y + 8], [x + 2, y + 9 - skew]], "#85afbd", "#5d778a");
  poly([[x + 3, y - skew - 6], [x + w - 3, y - 7], [x + w - 3, y + 5], [x + 3, y + 6 - skew]], "#385c78");
  line(x + 3, y - skew - 6, x + w - 3, y - 7, "#abccd0");
  for (let row = 0; row < 3; row++) {
    const start = y - skew - 2 + row * 3;
    line(x + 5, start, x + 6, start, row === 1 ? "#efae78" : "#a7c8d1");
    line(x + 8, start + 1, x + 15 + row % 2 * 4, start + 4, "#7caebc");
  }
  rect(x + w - 4, y + 9, 1, 1, "#e8bb62");
}

function keys({ poly, line }: Paint, x: number, y: number, columns = 10) {
  const w = columns * 2 + 2;
  const d = Math.floor(w / 2) - 1;
  poly([[x, y], [x + w, y + d], [x + w - 7, y + d + 4], [x - 7, y + 4]], "#55424b", ink);
  for (let i = 0; i < columns; i++) {
    const step = i * 2;
    line(x - 1 + step, y + 2 + i, x + step, y + 2 + i, "#b6aaa0");
    line(x - 4 + step, y + 4 + i, x - 3 + step, y + 4 + i, "#e4cdad");
  }
}

function mug({ line, block, rect }: Paint, x: number, y: number, color = "#c76555") {
  block(x + 5, y + 2, 4, 4, color);
  block(x, y, 7, 8, color);
  line(x + 1, y + 1, x + 5, y + 1, "#f2ceb0");
  rect(x + 2, y + 1, 3, 1, "#4b292c");
  rect(x + 1, y + 3, 1, 3, "#efac8c");
}

function sharedDesk({ box, line, poly }: Paint, workshop: boolean) {
  const legs = workshop ? slate : "#986144";
  poly([[-26, -35], [73, 13], [24, 35], [-73, -10]], "#291c2986");
  poly([[-23, -29], [66, 13], [24, 31], [-65, -10]], "#261b2b75");
  box(-24, -57, 7, 8, 21, maple, legs, darkWood);
  box(55, -16, 7, 8, 22, maple, legs, darkWood);
  box(-58, -36, 7, 8, 20, maple, legs, darkWood);
  box(23, 3, 8, 9, 21, maple, legs, darkWood);
  box(-24, -63, 92, 44, 5, workshop ? maple : "#edc99d", honey, "#865944");
  line(-67, -41, 23, 4, "#ffe3b4");
  line(24, 4, 67, -17, "#e7ad77");
  line(-58, -42, -32, -29, "#dda774");
  line(-33, -49, -7, -36, "#f7d7a8");
  line(-7, -46, 37, -24, "#e6b785");
  line(-7, -22, 17, -10, "#dda774");
  line(14, -12, 32, -3, "#f7d7a8");
  line(40, -26, 53, -19, "#dea475");
  for (const x of [-24, 24]) {
    const y = x / 2 - 29;
    poly([[x - 5, y], [x, y - 2], [x + 5, y], [x, y + 3]], "#725447", "#b68b66");
    line(x - 2, y, x, y + 1, "#97775b");
  }
}

function islandEquipment(paint: Paint, far: boolean) {
  const { poly, line, rect } = paint;
  const x = far ? -4 : 4;
  const y = far ? -25 : -33;
  const keyX = far ? 3 : -12;
  const keyY = far ? -39 : -29;
  poly([[keyX - 2, keyY - 3], [keyX + 19, keyY + 7], [keyX + 8, keyY + 13], [keyX - 13, keyY + 3]], "#736c67", "#957d6b");
  keys(paint, keyX, keyY, 7);
  poly([[x - 7, y], [x + 1, y - 4], [x + 8, y], [x, y + 4]], slate, ink);
  rect(x - 2, y - 9, 4, 10, navy);
  rect(x, y - 8, 1, 8, "#8494a4");
  poly([[x - 12, y - 25], [x - 9, y - 27], [x + 13, y - 16], [x + 10, y - 14]], far ? "#708297" : "#8b9ba7", navy);
  poly([[x + 10, y - 14], [x + 13, y - 16], [x + 13, y - 1], [x + 10, y + 1]], "#3a485b", navy);
  poly([[x - 12, y - 25], [x + 10, y - 14], [x + 10, y + 1], [x - 12, y - 10]], far ? "#46566a" : navy, ink);
  if (far) {
    line(x - 9, y - 22, x + 6, y - 14, "#728497");
    line(x - 8, y - 20, x - 3, y - 17, "#354456");
    line(x - 8, y - 18, x - 3, y - 15, "#354456");
    line(x + 1, y - 11, x + 7, y - 8, "#38475a");
    rect(x + 6, y - 3, 2, 1, "#c3a176");
  } else {
    poly([[x - 10, y - 22], [x + 8, y - 13], [x + 8, y - 2], [x - 10, y - 11]], "#4f7899", "#7d9caf");
    line(x - 9, y - 21, x + 7, y - 13, "#b1cad9");
    line(x - 8, y - 17, x - 5, y - 16, "#e9b47e");
    line(x - 3, y - 15, x + 4, y - 12, "#a8c1d0");
    line(x - 8, y - 14, x + 4, y - 8, "#82a6be");
    rect(x + 7, y - 1, 1, 1, brass);
  }
}

const props: Record<string, Illustration> = {
  desk(paint) {
    const { box, line, poly, rect, shade } = paint;
    shade(32, 11, 0);
    box(-12, -27, 12, 15, 19, "#a6704e", "#855337", "#51372e");
    box(22, -21, 5, 7, 19, maple, "#986144", darkWood);
    box(6, -17, 15, 13, 19, honey, "#995f42", darkWood);
    for (let i = 0; i < 3; i++) {
      const y = -8 + i * 5;
      line(-5, y, 7, y + 6, "#653e33");
      rect(0, y + 3, 3, 1, "#e8ac68");
    }
    box(-6, -40, 39, 25, 5, maple, honey, darkWood);
    line(-30, -27, 7, -9, lightWood);
    line(8, -9, 32, -21, "#e6a35e");
  },
  "desk-equipment"(paint) {
    const { poly, rect } = paint;
    poly([[-14, -30], [7, -20], [-3, -15], [-25, -25]], "#693c3d", "#92514a");
    monitor(paint, -12, -43);
    keys(paint, -14, -30);
    mug(paint, 16, -25);
    rect(11, -22, 4, 2, "#f5d19b");
    rect(12, -21, 2, 1, "#b9784d");
  },
  "shared-desk-equipment": (paint) => islandEquipment(paint, false),
  "shared-desk-equipment-far": (paint) => islandEquipment(paint, true),
  chair({ shade, line, rect, poly, box }) {
    shade(15, 6);
    line(-8, -2, 8, -5, ink);
    line(0, -4, 9, 1, ink);
    line(0, -4, -2, 3, ink);
    line(-5, -2, 7, -4, "#737180");
    rect(-10, -2, 4, 3, ink);
    rect(7, 0, 4, 3, ink);
    rect(-3, 2, 4, 3, ink);
    rect(-1, -15, 3, 12, iron);
    box(0, -21, 17, 14, 3, "#647181", navy, iron);
    line(-14, -12, -15, -24, iron);
    line(1, -5, 0, -17, iron);
    poly([[-18, -35], [-14, -38], [2, -30], [1, -17], [-3, -14], [-18, -22]], "#4a596a", ink);
    poly([[-18, -35], [-3, -27], [-3, -14], [-18, -22]], "#586779", ink);
    line(-17, -34, -4, -27, "#8293a0");
    line(-15, -26, -6, -22, "#465264");
    line(-2, -27, 1, -29, "#a0a9ae");
  },
  "chair-far"({ shade, line, rect, poly, box }) {
    shade(15, 6);
    line(-10, 1, 6, -5, ink);
    line(0, -4, 9, 1, ink);
    line(0, -4, -2, 4, ink);
    rect(-11, 0, 4, 3, ink);
    rect(7, 0, 4, 3, ink);
    rect(-3, 2, 4, 3, ink);
    rect(-1, -15, 3, 12, iron);
    poly([[1, -38], [5, -41], [21, -33], [20, -20], [17, -18], [1, -26]], "#485567", ink);
    poly([[1, -38], [17, -30], [17, -18], [1, -26]], "#617083", ink);
    line(3, -36, 15, -30, "#8b9ba8");
    line(4, -31, 14, -26, "#526276");
    box(-1, -21, 16, 13, 3, "#687587", navy, iron);
    line(12, -11, 12, -22, iron);
    line(12, -22, 17, -19, "#87929e");
  },
  plant({ shade, box, rect, poly, line }) {
    shade(16, 6);
    box(0, -16, 13, 12, 10, "#dcad73", "#ba754d", "#91533f");
    box(0, -17, 14, 13, 3, "#5d3e37", "#db9463", "#b16c4d");
    line(0, -9, 0, -34, "#4f5c64");
    line(0, -14, -12, -33, "#41595d");
    line(0, -15, 13, -27, "#4d646a");
    const leaves: Point[][] = [
      [[0,-19],[-10,-20],[-17,-28],[-17,-32],[-12,-32],[-6,-27]],
      [[-1,-20],[-4,-32],[-2,-39],[2,-42],[5,-35],[4,-26]],
      [[3,-19],[7,-28],[15,-33],[19,-32],[17,-27],[10,-21]],
      [[0,-16],[-9,-16],[-14,-21],[-15,-24],[-11,-24],[-5,-21]],
      [[1,-16],[7,-22],[14,-23],[17,-20],[14,-17],[7,-15]],
      [[-4,-27],[-11,-31],[-12,-37],[-9,-39],[-5,-36],[-3,-31]],
    ];
    leaves.forEach((points, i) => poly(points, ["#527679", "#63848e", "#476b76"][i % 3], "#2e424b"));
    line(-15, -30, -7, -25, "#86a5a3");
    line(1, -38, 0, -25, "#89a9ad");
    line(14, -30, 7, -24, "#7a9ca3");
    line(-11, -22, -5, -19, "#769596");
    rect(-7, -7, 1, 5, "#edb67f");
  },
  bookcase({ shade, box, poly, line, rect }) {
    shade(29, 11);
    box(-13, -62, 47, 15, 49, "#bc824e", "#694736", "#58392f");
    line(-27, -53, 19, -30, "#e6a167");
    line(20, -29, 32, -35, "#e3a36c");
    poly([[-26, -50], [16, -29], [16, 13], [-26, -8]], "#442d31", "#452c2a");
    const colors = ["#bc6658", "#839ca8", "#e1aa5e", "#a48d82", "#536a87", "#c2a285", "#975052", "#879988"];
    for (let row = 0; row < 3; row++) {
      const y = -39 + row * 14;
      for (let i = 0; i < 12; i++) {
        const x = -24 + i * 3;
        const base = y + Math.floor(i * 1.5);
        const height = 8 + (i * 7 + row * 3) % 5;
        rect(x, base - height, i % 4 === 0 ? 3 : 2, height, colors[(i + row * 3) % colors.length]);
        rect(x, base - 3, 2, 1, "#dfba96");
      }
      line(-27, y + 1, 17, y + 23, "#cb8951");
      line(-27, y + 3, 17, y + 25, "#442a2b");
    }
    line(-27, -53, -27, -4, "#aa6f4c");
    line(18, -28, 18, 15, "#b57952");
    line(23, -28, 23, 11, "#714838");
  },
  server({ shade, box, line, poly, rect }) {
    shade(23, 9);
    box(-3, -64, 25, 21, 49, "#535464", "#303040", "#384155");
    poly([[-22, -50], [0, -39], [0, 5], [-22, -6]], "#211f2e", "#616477");
    for (let row = 0; row < 5; row++) {
      const y = -47 + row * 8;
      line(-20, y, -2, y + 9, "#6d7585");
      line(-20, y + 1, -2, y + 10, "#3f4b64");
      line(-20, y + 4, -13, y + 7, "#637985");
      rect(-8, y + 6, 2, 2, row % 3 ? "#9ac7cb" : "#e9a45e");
      rect(-4, y + 8, 1, 1, "#b36b67");
    }
    line(2, -38, 2, 5, "#536274");
    for (let x = 6; x < 19; x += 3) {
      const y = -40 - Math.floor(x / 2);
      line(x, y, x, y + 18, "#282a39");
      line(x + 1, y, x + 1, y + 18, "#566172");
    }
    line(-22, -53, -4, -62, "#8c8b97");
    line(-5, -60, 16, -50, "#6d7986");
  },
  coffee(paint) {
    const { shade, box, line, rect, poly, block } = paint;
    shade(25, 9);
    box(-6, -35, 32, 19, 22, maple, "#8f573e", "#603b32");
    line(-23, -24, 7, -9, lightWood);
    line(-23, -18, 4, -5, "#704234");
    line(-10, -11, -10, 2, "#673c31");
    rect(-18, -10, 3, 2, brass);
    rect(-5, -4, 3, 2, brass);
    box(-5, -58, 20, 13, 19, "#b8aca2", "#605563", "#424557");
    poly([[-16,-47],[-1,-40],[-1,-29],[-16,-36]], "#322a38", "#d1aba0");
    rect(-7, -44, 3, 2, "#eaa65d");
    line(-15, -44, -10, -42, "#a0a0aa");
    rect(-10, -41, 2, 5, "#b1a99c");
    mug(paint, -13, -38, "#e2ba87");
    mug(paint, 12, -28, "#698fa6");
    block(18, -28, 4, 6, "#d4a56c", "#654744");
    rect(19, -27, 2, 2, "#f6dab0");
  },
  vending({ shade, box, line, poly, rect }) {
    shade(26, 10);
    box(-5, -64, 27, 22, 48, "#ed8c72", "#a74445", "#763344");
    line(-26, -52, -6, -62, "#ffc2a2");
    line(-25, -51, 0, -38, "#f5a68b");
    poly([[-24,-47],[-1,-36],[-1,-10],[-24,-21]], "#866d6d", "#462b3b");
    poly([[-22,-45],[-3,-35],[-3,-13],[-22,-23]], "#c5a382");
    const drinks = ["#d06759", "#d9a256", "#7ea4b5", "#d9c599", "#706591", "#b86e5c"];
    for (let row = 0; row < 3; row++) {
      const y = -43 + row * 8;
      for (let i = 0; i < 6; i++) {
        const x = -21 + i * 3;
        const yy = y + Math.round(i * 1.5);
        rect(x, yy, 2, 5, drinks[(i + 2 * row) % drinks.length]);
        rect(x, yy, 2, 1, "#f7dfaf");
        rect(x, yy + 3, 2, 1, "#e9d1ad");
      }
      line(-22, y + 5, -4, y + 14, "#62545d");
    }
    rect(-24, -19, 8, 2, "#db8b75");
    poly([[-19,-12],[-4,-5],[-4,0],[-19,-8]], "#622f40", "#4c2b36");
    rect(5, -30, 6, 5, "#302738");
    rect(6, -30, 4, 2, "#e8b05e");
    rect(7, -23, 2, 3, "#da8873");
    line(18, -44, 18, -1, "#ba5f5e");
  },
  whiteboard({ shade, poly, line, rect }) {
    shade(33, 9);
    line(-25, -1, -14, -6, ink);
    line(17, 8, 26, 3, ink);
    rect(-22, -31, 4, 29, iron);
    rect(-21, -29, 1, 26, "#aaa19a");
    rect(18, -16, 4, 25, iron);
    rect(19, -16, 1, 24, "#aaa19a");
    poly([[-32,-64],[32,-32],[32,-8],[-32,-40]], "#60525b", ink);
    poly([[-30,-61],[30,-31],[30,-11],[-30,-41]], "#f3e9d4", "#aa9788");
    line(-29, -60, 29, -31, "#fff6e3");
    for (let row = 0; row < 3; row++) {
      const y = -54 + row * 5;
      line(-25, y + 1, -23, y + 2, "#a95554");
      line(-20, y + 3, -9 + row * 3, y + 8 + row, "#5a737f");
    }
    poly([[4,-41],[13,-37],[13,-31],[4,-35]], "#adc0b2", "#627b78");
    line(13, -34, 19, -31, "#627b78");
    poly([[19,-34],[26,-30],[26,-24],[19,-28]], "#e8bb82", "#a88265");
    line(-31, -40, 31, -9, "#d7c1a4");
    line(5, -22, 11, -19, "#986068");
    line(15, -17, 20, -15, "#586d83");
  },
  meeting(paint) {
    const { box, shade, line, poly, rect } = paint;
    shade(44, 15, 1);
    box(-25, -20, 7, 9, 21, honey, wood, darkWood);
    box(26, -10, 7, 9, 18, honey, wood, darkWood);
    box(-5, -6, 7, 9, 19, honey, wood, darkWood);
    box(-11, -43, 59, 35, 6, "#bb794b", "#905536", "#5f392e");
    line(-45, -25, 12, 3, "#e7ab6c");
    line(12, 3, 46, -14, "#d99557");
    line(-30, -26, 3, -10, "#a2623e");
    line(-14, -17, -2, -11, "#d79258");
    line(16, -26, 37, -16, "#d5955e");
    poly([[-4,-28],[17,-18],[9,-14],[-12,-24]], "#565064", "#5e3b3b");
    poly([[-6,-30],[13,-21],[7,-17],[-12,-27]], paper, "#866758");
    line(-6, -27, 6, -21, "#829195");
    line(-5, -26, 2, -23, "#a4a094");
    line(-3, -26, 5, -22, "#9e6660");
    mug(paint, -32, -26, "#6e8999");
    mug(paint, 24, -16, "#de9862");
    rect(2, -15, 3, 2, "#eeb666");
  },
  sofa({ shade, box, poly, line, rect }) {
    shade(40, 13, 2);
    box(-22, -8, 5, 5, 7, wood, darkWood, ink);
    box(22, 2, 5, 5, 7, wood, darkWood, ink);
    box(-10, -23, 48, 29, 9, "#48627c", "#323f59", "#202a41");
    box(7, -49, 48, 12, 26, "#657b90", "#3e566f", "#34445f");
    line(-4, -42, 42, -19, "#8191a0");
    line(-2, -34, 42, -12, "#536e85");
    poly([[-11,-29],[10,-19],[-8,-10],[-29,-20]], "#5c7389", "#26374e");
    poly([[11,-19],[33,-8],[15,1],[-7,-10]], "#567087", "#26374e");
    line(-27, -19, -8, -10, "#8392a0");
    line(-5, -8, 14, 1, "#7a909e");
    box(-10, -36, 8, 30, 14, "#6d8396", "#485d75", "#31425e");
    box(35, -14, 8, 29, 14, "#6d8396", "#475e75", "#2f3f59");
    line(-36, -21, -32, -19, "#b0b2b3");
    line(7, 1, 13, 4, "#a1a9ad");
    poly([[17,-24],[21,-29],[31,-24],[32,-18],[28,-14],[18,-19]], "#bd745b", "#633f49");
    line(21, -26, 28, -22, "#f5ae83");
    rect(26, -21, 2, 2, "#d88b70");
  },
  filing({ shade, box, line, rect }) {
    shade(21, 8);
    box(-1, -49, 24, 22, 38, "#95a1a5", "#687781", "#495666");
    line(-22, -37, 1, -25, "#bbc3bd");
    line(3, -25, 22, -35, "#9daaa8");
    for (let i = 0; i < 3; i++) {
      const y = -33 + i * 11;
      line(-21, y, 0, y + 10, "#83949a");
      line(-21, y + 9, 0, y + 19, "#394250");
      rect(-13, y + 6, 7, 3, "#3f4453");
      rect(-12, y + 6, 5, 1, "#c6ae8b");
      rect(-8, y + 11, 3, 2, "#d2c9ad");
    }
    line(4, -22, 4, 10, "#81838c");
    line(17, -31, 17, 0, "#556879");
  },
  rug({ poly, line }) {
    poly([[-8,-30],[46,-4],[11,14],[-44,-12]], "#493739", "#52302e");
    poly([[-8,-33],[44,-7],[9,11],[-43,-15]], "#374c66", "#2a2c42");
    poly([[-8,-29],[37,-7],[9,7],[-36,-15]], "#526b82", "#d2a06b");
    poly([[-7,-25],[28,-7],[9,3],[-27,-15]], "#455971", "#76909e");
    poly([[-2,-22],[16,-13],[2,-6],[-16,-15]], "#687f8e", "#9a9d98");
    poly([[-1,-18],[9,-13],[2,-9],[-8,-14]], "#a88167", "#d0aa7d");
    for (let i = 0; i < 10; i++) {
      const x = -39 + i * 5;
      line(x, -13 + Math.floor(i * 2.5), x - 3, -11 + Math.floor(i * 2.5), i % 2 ? "#c59b71" : "#8f8179");
      line(x + 37, -32 + Math.floor(i * 2.5), x + 40, -34 + Math.floor(i * 2.5), i % 2 ? "#c59b71" : "#8f8179");
    }
  },
  lamp({ shade, box, poly, line, rect }) {
    shade(15, 6);
    box(0, -6, 13, 13, 3, "#95704f", "#72513e", "#443340");
    rect(-1, -49, 4, 47, "#523943");
    rect(0, -47, 1, 42, "#e0ab66");
    line(1, -49, 8, -53, "#7f5b4a");
    poly([[-6,-67],[8,-63],[16,-48],[9,-45],[-9,-51],[-14,-56]], "#d78850", "#553d43");
    poly([[-6,-66],[7,-62],[8,-50],[-7,-55]], "#f4c17d");
    poly([[-12,-55],[9,-48],[16,-49],[10,-45],[-8,-50]], "#ffe3a3", "#bf825b");
    line(-6, -65, 6, -62, "#ffe4a1");
    rect(8, -43, 1, 8, "#987052");
    rect(7, -36, 3, 2, "#d7a169");
  },
  workbench(paint) {
    const { shade, box, line, rect, poly, block } = paint;
    shade(39, 14);
    box(-22, -22, 18, 12, 21, "#ac7751", "#6b4b47", "#553837");
    box(15, -15, 17, 13, 19, "#ac7751", "#768087", "#405060");
    for (let i = 0; i < 3; i++) {
      line(3, -6 + i * 5, 17, 1 + i * 5, "#383743");
      rect(8, -4 + i * 5, 5, 1, "#c9b6a1");
    }
    box(-9, -43, 48, 27, 7, "#cd965d", "#a36545", "#624536");
    line(-35, -29, 10, -7, "#f0bb79");
    line(10, -7, 37, -20, "#d49a62");
  },
  "workbench-equipment"(paint) {
    const { block, line, poly, rect } = paint;
    poly([[-19,-34],[14,-17],[28,-24],[-4,-40]], slate, "#536274");
    monitor(paint, -14, -48, 26);
    keys(paint, -10, -28);
    block(23, -25, 12, 8, "#5e6875");
    rect(24, -24, 8, 2, "#e7bd6f");
    rect(25, -21, 2, 2, "#a35b58");
    rect(29, -21, 2, 2, "#9ebbc4");
    line(-27, -30, -22, -28, "#f0b96f");
    rect(-28, -31, 3, 2, "#714944");
  },
};

function drawWorker(paint: Paint, mara: boolean, pose: WorkerPose, frame: number, facing?: "front" | "back") {
  const { shade, rect: pixel, line, poly } = paint;
  const walking = !facing && (pose === "walk" || pose === "carry");
  const typing = pose === "type";
  const planning = pose === "plan";
  const packing = pose === "pack";
  const seated = typing || Boolean(facing);
  const bob = seated ? 5 : walking && frame % 2 === 1 ? -1 : 0;
  const stride = walking ? [-5, -2, 5, 2][frame] : 0;
  const look = pose === "idle" ? [0, -1, 1, 0][frame] : typing ? 1 : 0;
  const blink = pose === "idle" && frame === 3;
  const skin = mara ? "#c58a67" : "#e8ad76";
  const litSkin = mara ? "#e6aa7c" : "#ffd39a";
  const skinShade = mara ? "#985844" : "#c48559";
  const hair = mara ? "#3f2a34" : "#5d3c34";
  const hairLight = mara ? "#71505a" : "#996347";
  const cloth = mara ? "#ad5a5e" : "#547891";
  const clothLight = mara ? "#e28977" : "#83a6b3";
  const clothDark = mara ? "#713e52" : "#344c68";
  const pants = mara ? "#39374d" : "#36475a";
  const pantsLight = mara ? "#5a4e65" : "#557184";
  const move = ([x, y]: Point): Point => [x, y + bob];
  const shape = (points: Point[], fill: string, border = ink) => poly(points.map(move), fill, border);
  const detail = (x: number, y: number, w: number, h: number, color: string) => pixel(x, y + bob, w, h, color);
  const mark = (x: number, y: number, nx: number, ny: number, color: string) => line(x, y + bob, nx, ny + bob, color);
  const face = (x: number, y: number, w: number, h: number, color: string) => detail(x + look, y, w, h, color);

  if (facing) shade(13, 3, -3);
  else shade(13, 4, 1);
  function leg(x: number, step: number, far: boolean) {
    const shoe = x + step + (seated ? 6 : 0);
    const ankle = step === 0 || step > 2 || !far ? -4 : -6;
    if (seated) {
      poly([[x - 3,-12],[x + 5,-13],[shoe + 3,-10],[shoe + 2,ankle],[shoe - 2,ankle],[shoe - 3,-8],[x - 2,-8]], pants, ink);
      line(x - 1, -11, shoe + 1, -11, pantsLight);
    } else {
      poly([[x - 3,-17],[x + 3,-17],[shoe + 2,ankle],[shoe - 2,ankle]], pants, ink);
      line(x - 2, -15, shoe - 1, ankle - 1, pantsLight);
    }
    poly([[shoe - 3,ankle - 1],[shoe + 2,ankle - 1],[shoe + 5,ankle + 2],[shoe + 5,ankle + 4],[shoe - 4,ankle + 4],[shoe - 4,ankle + 1]], far ? navy : "#67515a", ink);
    line(shoe - 2, ankle + 1, shoe + 3, ankle + 1, far ? "#a59790" : "#f0cfaa");
    line(shoe - 3, ankle + 3, shoe + 4, ankle + 3, "#a99897");
  }
  leg(-4, -stride, true);
  leg(4, stride, false);
  if (facing === "back") {
    const reach = typing ? [-40, -41, -40, -39][frame] : packing ? [-38, -35, -39, -36][frame] : -27;
    if (typing || packing) {
      shape([[-9,-27],[-3,-31],[3,-33],[8,reach + 1],[12,reach + 2],[10,reach + 6],[1,-25],[-7,-22]], clothDark);
      shape([[8,reach + 1],[12,reach],[15,reach + 1],[14,reach + 4],[10,reach + 5]], skin);
    }
    shape([[-11,-27],[-7,-31],[2,-33],[9,-29],[11,-23],[9,-17],[6,-13],[-6,-13],[-11,-19]], cloth);
    shape([[-11,-26],[-7,-25],[-5,-18],[-7,-14],[-11,-17],[-13,-22]], clothDark);
    mark(-9, -27, -5, -29, clothLight);
    mark(-5, -29, 2, -29, clothLight);
    mark(-5, -15, 6, -15, clothDark);
    shape([[5,-28],[10,-27],[12,-26],[15,reach + 3],[18,reach + 4],[17,reach + 7],[11,-19],[7,-19],[4,-23]], clothDark);
    mark(8, -26, 10, -23, clothLight);
    shape([[15,reach + 3],[17,reach],[21,reach],[22,reach + 2],[20,reach + 5],[17,reach + 6]], skin);
    detail(18, reach + 1, 3, 1, litSkin);
    if (pose === "carry") {
      paint.box(8, -26 + bob, 13, 8, 9, "#d2a568", "#b78049", "#8c5d3d");
      detail(10, -23, 2, 7, "#ecce8e");
    }

    shape([[-3,-35],[6,-36],[8,-32],[6,-29],[1,-29],[-3,-31]], skinShade);
    shape([[7,-45],[12,-43],[14,-41],[13,-36],[11,-34],[7,-36],[6,-40]], skin);
    detail(11, -41, 2, 3, litSkin);
    detail(11, -38, 1, 2, skinShade);
    if (mara) {
      shape([[-14,-47],[-11,-52],[-5,-56],[4,-56],[10,-53],[13,-49],[13,-45],[10,-43],[9,-38],[6,-35],[3,-32],[0,-27],[-6,-25],[-11,-27],[-12,-30],[-15,-34],[-15,-42]], hair);
      mark(-12, -45, -9, -51, hairLight);
      mark(-9, -51, -3, -54, hairLight);
      mark(-7, -47, -1, -52, "#855d66");
      mark(-8, -44, -8, -37, hairLight);
      mark(-8, -37, -4, -31, hairLight);
      mark(3, -51, 8, -49, hairLight);
      detail(7, -44, 3, 1, "#e2aa70");
      detail(10, -35, 2, 2, "#f0bd72");
    } else {
      shape([[-12,-49],[-7,-53],[5,-53],[10,-49],[12,-43],[9,-41],[9,-37],[6,-34],[-2,-33],[-8,-36],[-11,-40]], hair);
      mark(-8, -40, -4, -36, hairLight);
      mark(-1, -35, 4, -36, hairLight);
      shape([[3,-49],[15,-51],[20,-49],[17,-46],[9,-43],[3,-45]], "#344d67");
      mark(12, -49, 17, -49, "#a4b4b6");
      shape([[-14,-48],[-12,-54],[-8,-57],[2,-58],[8,-55],[12,-51],[12,-47],[9,-44],[3,-43],[-5,-44],[-11,-45]], "#466986");
      shape([[-12,-49],[-9,-54],[-4,-56],[-3,-51],[-5,-47],[-9,-46]], "#668fa5", "#547b90");
      mark(-2, -56, 1, -51, "#789dad");
      mark(1, -51, 1, -45, "#789dad");
      detail(-6, -46, 5, 1, "#dfbc85");
    }
    return;
  }
  shape([[-9,-28],[-4,-32],[5,-32],[10,-26],[10,-22],[7,-17],[6,-13],[-6,-13],[-10,-17]], cloth);
  shape([[-9,-25],[-4,-24],[-4,-19],[-6,-16],[-10,-18],[-11,-21]], clothDark);
  shape([[1,-31],[5,-30],[7,-25],[5,-17],[2,-14],[-1,-17],[-2,-25]], mara ? "#f2bb92" : "#c1a990", clothDark);
  mark(4, -27, 3, -19, mara ? "#cf806d" : "#947f7c");
  mark(-7, -26, -5, -20, clothLight);
  detail(-8, -18, 3, 1, clothLight);
  detail(5, -21, 2, 2, "#e7aa63");
  detail(-3, -16, 7, 1, clothDark);

  if (facing === "front" && (typing || packing)) {
    const reach = (typing ? [-23, -24, -23, -22] : [-25, -22, -26, -23])[frame];
    shape([[7,-28],[11,-27],[13,-24],[17,reach],[19,reach + 3],[14,reach + 5],[10,-19],[7,-20],[6,-24]], clothDark);
    mark(9, -26, 13, reach + 2, clothLight);
    shape([[16,reach],[20,reach - 1],[22,reach + 1],[21,reach + 4],[18,reach + 5],[16,reach + 3]], skin);
    detail(18, reach, 3, 1, litSkin);
    if (packing) detail(19, reach + 2, 4, 3, "#e8debc");
  } else if (planning || packing) {
    const reach = (planning ? [-38, -36, -40, -35] : [-26, -23, -29, -24])[frame];
    shape([[7, -28], [11, -27], [13, -25], [17, reach + 2], [20, reach + 3], [18, reach + 6], [12, -20], [8, -20], [6, -24]], clothDark);
    shape([[17, reach + 1], [19, reach], [22, reach], [23, reach + 2], [21, reach + 4], [18, reach + 4]], skin);
    if (planning) detail(22, reach - 2, 2, 2, "#e3e5c8");
    else detail(19, reach + 2, 5, 3, "#e8debc");
  } else if (typing) {
    const tap = [0, -2, -1, 1][frame];
    shape([[7,-28],[11,-27],[12,-25],[16,-33],[19,-32],[19,-29],[12,-19],[8,-20],[6,-24]], clothDark);
    mark(10, -25, 12, -22, clothLight);
    mark(12, -22, 16, -30, clothLight);
    shape([[16,-33],[18,-36 + tap],[22,-37 + tap],[23,-35 + tap],[22,-32 + tap],[19,-31],[17,-30]], skin);
    detail(19, -36 + tap, 3, 1, litSkin);
  } else {
    const reach = walking ? Math.round(-stride / 2) : 0;
    shape([[7,-28],[10,-27],[11,-24],[10 + reach,-21],[12 + reach,-21],[13 + reach,-18],[11 + reach,-16],[8 + reach,-17],[6,-21],[5,-25]], clothDark);
    mark(8, -26, 8 + reach, -21, clothLight);
    shape([[10 + reach,-21],[13 + reach,-21],[14 + reach,-18],[12 + reach,-16],[9 + reach,-17],[9 + reach,-19]], skin);
    detail(11 + reach, -20, 2, 1, litSkin);
  }
  if (pose === "carry") {
    paint.box(8, -26 + bob, 13, 8, 9, "#d2a568", "#b78049", "#8c5d3d");
    detail(10, -23, 2, 7, "#ecce8e");
  }

  shape([[-4,-35],[5,-35],[5,-31],[2,-28],[-3,-30]], skinShade);
  if (mara) {
    shape([[-13,-43],[-15,-40],[-16,-34],[-13,-30],[-12,-26],[-6,-26],[-3,-30],[-5,-44]], hair);
    mark(-13,-39,-13,-33,hairLight);
    mark(-12,-34,-9,-30,"#5b3d4a");
  }
  shape([[-11,-47],[-6,-53],[4,-54],[10,-51],[13,-46],[13,-41],[16,-39],[14,-36],[13,-32],[9,-29],[1,-29],[-5,-32],[-10,-34],[-12,-41]], skin);
  shape([[-8,-44],[-6,-48],[3,-51],[8,-49],[11,-45],[11,-40],[14,-38],[11,-36],[11,-32],[8,-31],[0,-31],[-5,-35],[-7,-40]], litSkin, skin);
  shape([[-12,-42],[-9,-44],[-6,-42],[-6,-38],[-7,-36],[-11,-37],[-13,-39]], skin);
  detail(-10, -41, 2, 3, skinShade);
  detail(-9, -41, 1, 1, litSkin);

  if (mara) {
    shape([[-13,-47],[-12,-50],[-9,-53],[-5,-56],[4,-56],[10,-54],[12,-51],[12,-46],[9,-47],[8,-49],[5,-50],[2,-47],[-2,-45],[-6,-44],[-7,-39],[-10,-41],[-12,-43]], hair);
    mark(-9, -49, -4, -53, hairLight);
    mark(-6, -50, 2, -54, "#855d66");
    mark(-3, -49, 1, -51, "#634451");
    mark(6, -54, 10, -51, hairLight);
    detail(-10, -44, 3, 1, "#e2aa70");
    detail(-11, -43, 2, 1, "#e2aa70");
    detail(-8, -36, 2, 2, "#f0bd72");
    detail(-8, -34, 1, 1, "#df925d");
  } else {
    shape([[-11,-50],[-6,-53],[5,-53],[10,-49],[11,-44],[7,-44],[6,-47],[1,-47],[-3,-44],[-5,-40],[-8,-42],[-11,-42]], hair);
    mark(-8, -44, -5, -47, hairLight);
    shape([[-13,-49],[-12,-54],[-8,-57],[2,-58],[8,-55],[12,-51],[12,-47],[4,-45],[-4,-45],[-10,-46]], "#466986");
    shape([[-12,-50],[-9,-55],[-4,-56],[-2,-52],[-2,-48],[-8,-47]], "#668fa5", "#547b90");
    shape([[2,-55],[7,-54],[10,-51],[10,-48],[5,-47],[2,-48]], "#789dad", "#587d94");
    detail(4, -53, 3, 2, "#dfbc85");
    shape([[-3,-46],[9,-49],[16,-49],[19,-47],[16,-44],[9,-43],[1,-44]], "#344d67");
    mark(9, -48, 16, -48, "#a4b4b6");
    detail(-3, -54, 2, 1, "#96b0b8");
  }
  face(1, -43, 3, 1, hair);
  face(8, -43, 3, 1, hair);
  if (blink) {
    face(1, -40, 3, 1, ink);
    face(9, -40, 2, 1, ink);
  } else {
    face(1, -41, 3, 4, "#f7d4a1");
    face(2, -41, 2, 4, ink);
    face(9, -41, 2, 4, ink);
    face(2, -41, 1, 1, "#fff0c5");
    face(9, -41, 1, 1, "#fff0c5");
  }
  face(11, -37, 2, 1, skinShade);
  face(mara ? 4 : 5, -33, mara ? 4 : 3, 1, mara ? "#9f4d51" : "#a36251");
  face(0, -36, 2, 1, mara ? "#cc785f" : "#d59160");
  if (!mara) {
    face(6, -37, 1, 1, "#c28663");
    face(-2, -35, 1, 1, "#c28663");
  }
}

function drawNotice({ poly, rect }: Paint, attention: boolean) {
  const color = attention ? "#f7cc79" : "#8ac7f5";
  const shade = attention ? "#c88745" : "#5187bb";
  poly([[-11, -14], [11, -14], [15, -10], [15, 8], [11, 12], [2, 12], [-7, 18], [-7, 12], [-11, 12], [-15, 8], [-15, -10]], "#221f2c");
  poly([[-10, -12], [10, -12], [13, -9], [13, 7], [10, 10], [1, 10], [-5, 14], [-5, 10], [-10, 10], [-13, 7], [-13, -9]], shade);
  poly([[-9, -11], [9, -11], [12, -8], [12, 6], [9, 8], [-9, 8], [-12, 6], [-12, -8]], color);
  rect(-2, 4, 4, 3, "#222735");
  if (attention) {
    rect(-5, -8, 10, 2, "#222735");
    rect(-6, -6, 3, 3, "#222735");
    rect(3, -6, 3, 4, "#222735");
    rect(-2, -3, 6, 3, "#222735");
    rect(-2, -1, 3, 3, "#222735");
  } else {
    rect(-2, -8, 4, 10, "#222735");
  }
}

export function addArt(scene: Phaser.Scene, name: string, width: number, height: number, x: number, y: number, draw: Illustration) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Pixel art requires a 2D canvas");
  draw(pixelBrush(ctx, x, y));
  scene.textures.addCanvas(name, canvas);
}

export function buildArt(scene: Phaser.Scene): void {
  const add = (name: string, width: number, height: number, x: number, y: number, draw: Illustration) =>
    addArt(scene, name, width, height, x, y, draw);

  for (const width of roomWidths) {
    add(width === roomWidth ? "room" : `room-${width}`, 720, 480, 0, 0, (paint) => drawRoom(paint, width));
  }
  add("shared-desk", 160, 288, 80, 252, (paint) => sharedDesk(paint, false));
  add("shared-workbench", 160, 288, 80, 252, (paint) => sharedDesk(paint, true));
  for (const [name, draw] of Object.entries(props)) add(name, 128, 128, 64, 112, draw);
  add("notice-attention", 36, 38, 18, 18, (paint) => drawNotice(paint, true));
  add("notice-completed", 36, 38, 18, 18, (paint) => drawNotice(paint, false));
  add("notice-conversation", 24, 19, 12, 9, ({ poly, rect }) => {
    poly([[-9, -7], [8, -7], [11, -4], [11, 4], [8, 7], [2, 7], [-2, 9], [-2, 7], [-8, 7], [-11, 4], [-11, -4]], paper, navy);
    for (const x of [-5, -1, 3]) rect(x, -1, 2, 2, slate);
  });
  for (const worker of ["mara", "pip"]) {
    for (const pose of workerPoses) {
      for (let frame = 0; frame < 4; frame++) {
        add(`worker-${worker}-${pose}-${frame}`, 48, 64, 24, 60, (paint) => drawWorker(paint, worker === "mara", pose, frame));
      }
    }
    for (const facing of ["front", "back"] as const) {
      for (const pose of seatedWorkerPoses) {
        for (let frame = 0; frame < 4; frame++) {
          add(`worker-${worker}-${facing}-${pose}-${frame}`, 48, 64, 24, 60, (paint) => drawWorker(paint, worker === "mara", pose, frame, facing));
        }
      }
    }
  }
}
