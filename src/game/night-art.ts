import type Phaser from "phaser";
import { addArt, drawRoom, project } from "./art";
import { roomWidth } from "./simulation";
import { roomWidths } from "./world-layout";

export const roomArt = { width: 720, height: 480 };
const ink = "#2c2027";
/** Where the lift doors stand in the wall. */
export const liftAt = project(0, 9.14);
/** The widest room already has a clock face on the back wall, so the working one covers it. */
export function clockAt(width: number) {
  const wall = width === roomWidth ? project(11.15, 0) : project(0, 8.18);
  return { x: wall.x, y: wall.y - 54 };
}

export const dayRoom = (width: number) => `room-day-${width}`;

/** Draws everything the late shift adds. It runs the first time Tower view is on. */
export function buildNightArt(scene: Phaser.Scene) {
  if (scene.textures.exists("lift-doors")) return;
  for (const width of roomWidths)
    addArt(scene, dayRoom(width), roomArt.width, roomArt.height, 0, 0, (paint) => drawRoom(paint, width, true));

  addArt(scene, "lift-doors", 48, 96, 24, 80, ({ poly, line, rect }) => {
    // The opening runs down the left wall, so its far side is up and to the right.
    const at = (across: number, height: number): [number, number] => [11 - across * 22, -5.5 + across * 11 - height];
    poly([at(0, 0), at(1, 0), at(1, 66), at(0, 66)], "#6f7f88", ink);
    poly([at(0.05, 1), at(0.48, 1), at(0.48, 60), at(0.05, 60)], "#a9b7ba", "#56656e");
    poly([at(0.52, 1), at(0.95, 1), at(0.95, 60), at(0.52, 60)], "#96a6ab", "#56656e");
    line(...at(0.14, 6), ...at(0.14, 55), "#cdd8d6");
    line(...at(0.62, 6), ...at(0.62, 55), "#b7c5c6");
    poly([at(0.32, 61), at(0.68, 61), at(0.68, 65), at(0.32, 65)], "#2c3a44");
    const [x, y] = at(0.5, 63);
    rect(x - 1, y - 1, 3, 2, "#ffc570");
  });

  addArt(scene, "drinks-machine", 128, 128, 64, 112, ({ shade, box, poly, line, rect }) => {
    shade(26, 10);
    box(-6, -66, 40, 22, 52, "#e5e2d5", "#cfd3cd", "#98a4a6");
    poly([[-25, -51], [8, -35], [8, -7], [-25, -23]], "#24404f", "#5d727b");
    const cans = ["#b95327", "#57765d", "#ffc570", "#536e82", "#f6f1df"];
    for (let row = 0; row < 3; row++) {
      for (let column = 0; column < 7; column++) {
        const x = -23 + column * 4;
        const y = -47 + row * 9 + column * 2;
        rect(x, y, 3, 5, cans[(column + row * 2) % cans.length]);
        rect(x, y, 3, 1, "#e9eee9");
      }
      line(-24, -41 + row * 9, 7, -26 + row * 9, "#7fa0ab");
    }
    poly([[-24, -13], [-4, -3], [-4, 3], [-24, -7]], "#2c3a44", "#7c8a8d");
    rect(3, -2, 3, 5, "#ffc570");
  });

  for (const lit of [false, true])
    addArt(scene, lit ? "desk-lamp-lit" : "desk-lamp", 24, 32, 12, 28, ({ poly, line, rect }) => {
      poly([[-5, 0], [0, -3], [5, 0], [0, 3]], "#4a596a", ink);
      line(0, -1, 0, -13, "#87929e");
      line(1, -1, 1, -13, ink);
      poly([[-6, -12], [-3, -19], [4, -19], [7, -12]], lit ? "#ffc570" : "#6f7f88", ink);
      rect(-4, -13, 9, 2, lit ? "#fff0c4" : "#536e82");
    });

  addArt(scene, "coffee-can", 9, 14, 4, 13, ({ block, rect }) => {
    block(-3, -10, 7, 10, "#b95327");
    rect(-2, -7, 5, 3, "#f6f1df");
    rect(-2, -9, 5, 1, "#d0d7d2");
  });
  addArt(scene, "notebook", 12, 12, 6, 10, ({ poly, line }) => {
    poly([[-5, -5], [1, -8], [5, -3], [-1, 0]], "#f6f1df", ink);
    line(-2, -5, 1, -6, "#536e82");
    line(-1, -3, 2, -4, "#536e82");
  });
}

export type Pool = { x: number; y: number; reach: number; warm: boolean };
const dark = "rgb(16 24 58 / 0.62)";
const throughGlass = "rgb(16 24 58 / 0.12)";
/** Three flat steps, widest first, keep the light on the same pixel grid as the room. */
const steps = [
  { size: 1, warm: "rgb(44 34 48 / 0.46)", cool: "rgb(24 44 72 / 0.5)" },
  { size: 0.7, warm: "rgb(88 58 34 / 0.28)", cool: "rgb(40 78 104 / 0.36)" },
  { size: 0.4, warm: "rgb(255 186 92 / 0.14)", cool: "rgb(120 178 200 / 0.18)" },
];

/** Paints a see-through dark layer that is thinner around each lamp and at the windows. */
export function paintNight(texture: Phaser.Textures.CanvasTexture, outline: CanvasImageSource, width: number, pools: readonly Pool[]) {
  const { context } = texture;
  const swap = (x: number, y: number, w: number, h: number, color: string) => {
    context.clearRect(x, y, w, h);
    context.fillStyle = color;
    context.fillRect(x, y, w, h);
  };
  swap(0, 0, roomArt.width, roomArt.height, dark);
  for (const { size, warm, cool } of steps) {
    for (const pool of pools) {
      const reach = Math.round((pool.reach * size) / 4) * 2;
      for (let row = -reach; row < reach; row += 2) {
        const half = Math.round(Math.sqrt(1 - (row / reach) ** 2) * reach) * 2;
        swap(Math.round(pool.x) - half, Math.round(pool.y) + row, half * 2, 2, pool.warm ? warm : cool);
      }
    }
  }
  for (const [north, from, to] of windowsIn(width)) {
    context.save();
    traceWall(context, north, from, to, 25, 61);
    context.clip();
    swap(0, 0, roomArt.width, roomArt.height, throughGlass);
    context.restore();
  }
  context.globalCompositeOperation = "destination-in";
  context.drawImage(outline, 0, 0);
  context.globalCompositeOperation = "source-over";
}

function traceWall(context: CanvasRenderingContext2D, north: boolean, from: number, to: number, low: number, high: number) {
  const corner = (along: number, height: number) => {
    const { x, y } = north ? project(along, 0) : project(0, along);
    return [x, y - height] as const;
  };
  context.beginPath();
  context.moveTo(...corner(from, low));
  context.lineTo(...corner(to, low));
  context.lineTo(...corner(to, high));
  context.lineTo(...corner(from, high));
  context.closePath();
}

/** The shape the dark covers: the room, plus the gap in its wall where the lift stands. */
export function roomOutline(room: CanvasImageSource) {
  const canvas = document.createElement("canvas");
  canvas.width = roomArt.width;
  canvas.height = roomArt.height;
  const context = canvas.getContext("2d")!;
  context.drawImage(room, 0, 0);
  traceWall(context, false, 8.5, 9.78, 0, 72);
  context.fill();
  return canvas;
}

function windowsIn(width: number): Array<[boolean, number, number]> {
  const north: Array<[boolean, number, number]> = [[true, 0.44, 2.62], [true, 3.05, 5.2], [true, 5.68, 7.84], [true, 8.31, 10.46]];
  const west: Array<[boolean, number, number]> = [[false, 0.5, 2.68], [false, 3.06, 5.22], [false, 5.67, 7.84], [false, 10.13, 11.72]];
  return [...north.filter(([, , end]) => end <= width), ...west];
}
