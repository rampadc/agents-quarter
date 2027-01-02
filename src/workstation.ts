import { compactLayout } from "./tower/inspection";
import { topFloor, projectFloors, observatoryFloor } from "./tower/commons";
import { createObservatory } from "./tower/observatory-view";
import { breakPose } from "./tower/break-pose";
import { icon } from "./tower/icons";
import { laptopPose } from "./tower/laptop";
import { Visitors, FloorGrid } from "./tower/visitors";
import { floorSignals } from "./tower/signals";
let signals: ReturnType<typeof floorSignals> | undefined;
import { controls } from "./tower/controls";
import { loadVisitors } from "./tower/wardrobe";
let labelledFloor = 0;
let soundUpdate: ReturnType<typeof controls> | undefined;
import { floorCache } from "./tower/floor-cache";
import { buildOffice, rooms } from "./office";
import { maru } from "./maru";
import { projects } from "./tower/building";
import { connectTower } from "./tower/live";
import { waitingList } from "./tower/waiting-list";
import { animateOffice } from "./tower/live-motion";
let motion: ReturnType<typeof animateOffice> | undefined;
let skyRoom: ReturnType<typeof createObservatory> | undefined;
const live = document.documentElement.dataset.tower === "live";
const visitors = live ? loadVisitors() : [];
const assistant = {
  visible: live && localStorage.getItem("tower.assistant") !== "hidden",
  set(visible: boolean) {
    assistant.visible = visible;
    localStorage.setItem("tower.assistant", visible ? "visible" : "hidden");
    skyRoom?.appearanceChanged();
    if (skyRoom && !tower?.active) paint();
    if (!motion) return;
    motion.pair.assistantVisible = visible;
    motion.redraw();
    if (!tower?.active) paint(false, true);
  },
};
const building = live || new URLSearchParams(location.search).has("building");
if (building) document.body.classList.add("building");
let tower: ReturnType<typeof maru> | undefined;
const office = building || new URLSearchParams(location.search).has("office");
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
const main = document.querySelector("main")!,
  renderer = new T.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
  });
main.append(renderer.domElement);
const scene = new T.Scene(),
  V = T.Vector3,
  pi = Math.PI;
renderer.setClearColor(0x213339);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const sun = new T.DirectionalLight(0xffe2bd, 2.45);
sun.position.set(-3, 6, 2);
sun.castShadow = true;
Object.assign(sun.shadow.camera, {
  left: -2.6,
  right: 2.6,
  top: 2.6,
  bottom: -2.6,
  near: 0.1,
  far: 15,
});
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.normalBias = 0.009;
sun.shadow.bias = -0.00025;
sun.shadow.radius = 4;
const fill = new T.DirectionalLight(0xffedda, 1.14);
fill.position.set(2, 3, -4);
const ambient = new T.HemisphereLight(0xfff5eb, 0xe7c7c6, 1.63);
scene.add(sun, fill, ambient);
let daytime = false;
function lightOffice(day: boolean) {
  daytime = day;
  sun.color.setHex(day ? 0xfff3d9 : 0xffe2bd);
  sun.intensity = day ? 2.92 : 2.45;
  sun.position.set(-13, day ? 27 : 34, day ? -11 : 10);
  fill.color.setHex(day ? 0xd6edff : 0xffedda);
  ambient.color.setHex(day ? 0xe2f3ff : 0xfff5eb);
  ambient.intensity = day ? 1.97 : 1.63;
  scene.userData.setDay?.(day);
}
let seed = 8192;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const tile = document.createElement("canvas");
tile.width = tile.height = 256;
const ctx = tile.getContext("2d")!;
ctx.fillStyle = "#f6f1eb";
ctx.fillRect(0, 0, 256, 256);
for (let i = 0; i < 36000; i++) {
  ctx.fillStyle = rand() > 0.45 ? "#57402c48" : "#ffffffba";
  ctx.fillRect(rand() * 256, rand() * 256, rand() * 2.5, 1);
}
const grain = new T.CanvasTexture(tile);
grain.wrapS = grain.wrapT = T.RepeatWrapping;
const materials = new Map<string, T.MeshStandardMaterial>();
function mat(color: string) {
  if (!materials.has(color))
    materials.set(
      color,
      new T.MeshStandardMaterial({
        color,
        map: grain,
        roughness: 1,
        side: T.DoubleSide,
        bumpMap: grain,
        bumpScale: 0.0017,
      }),
    );
  return materials.get(color)!;
}
const ink = "#352933",
  edge = "#ffdfaa",
  sage = "#82916a",
  cream = "#f6e3bc",
  wood = "#bb7245",
  hair = "#382629",
  skin = "#ffbd89",
  pants = "#3e4052",
  brass = "#d99a51";
function put<O extends T.Object3D>(
  par: T.Object3D,
  obj: O,
  x = 0,
  y = 0,
  z = 0,
) {
  par.add(obj);
  obj.position.set(x, y, z);
  return obj;
}
function group(par: T.Object3D, x = 0, y = 0, z = 0) {
  return put(par, new T.Group(), x, y, z);
}
function mesh(
  par: T.Object3D,
  geo: T.BufferGeometry,
  color: string,
  x: number,
  y: number,
  z: number,
) {
  const m = put(par, new T.Mesh(geo, mat(color)), x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}
const sphere = new T.SphereGeometry(1, live ? 10 : 20, live ? 8 : 14),
  cube = new T.BoxGeometry();
function ball(
  p: T.Object3D,
  c: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h = w,
  d = w,
) {
  const m = mesh(p, sphere, c, x, y, z);
  m.scale.set(w, h, d);
  return m;
}
function box(
  p: T.Object3D,
  c: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  r = 0,
) {
  const m = mesh(
    p,
    r ? new RoundedBoxGeometry(w, h, d, live ? 1 : 2, r) : cube,
    c,
    x,
    y,
    z,
  );
  if (!r) m.scale.set(w, h, d);
  return m;
}
function cyl(
  p: T.Object3D,
  c: string,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  b = r,
) {
  return mesh(p, new T.CylinderGeometry(r, b, h, live ? 12 : 24), c, x, y, z);
}
const base = group(scene, 0, 0, 0.41);
box(base, "#76472e", 0, -0.091, 0, 3.34, 0.14, 2.85, 0.045);
box(base, edge, 0, -0.034, 0, 3.36, 0.025, 2.87, 0.01);
for (let i = 0; i < 16; i++)
  box(
    base,
    ["#c48c61", "#ce986b", "#d7a175", "#c28e68"][Math.floor(rand() * 4)],
    0,
    -0.012,
    (i - 7.5) * 0.178,
    3.33,
    0.024,
    0.176,
    0.004,
  );
for (let i = 0; i < 2; i++)
  box(
    base,
    i ? "#a8583a" : edge,
    0,
    0.005 + i * 0.003,
    0.43,
    2.58 - i * 0.045,
    0.005,
    1.86 - i * 0.045,
    0.01,
  );
for (let i = 0; i < 32; i++)
  for (const s of [-1, 1])
    box(
      base,
      "#f2c08d",
      (i - 15.5) * 0.078,
      0.012,
      0.43 + s * 0.86,
      0.042,
      0.002,
      0.008,
    );
const loader = new GLTFLoader();
async function load(id: string, color: string) {
  const g = (await loader.loadAsync("/workstation/" + id + ".gltf")).scene;
  g.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.material = mat(color);
      o.castShadow = o.receiveShadow = true;
    }
  });
  return g;
}
async function furnish() {
  const [desk, lamp, laptop, paper] = await Promise.all([
    load("metal_office_desk", "#587371"),
    load("desk_lamp_arm_01", "#be5a2b"),
    load("classic_laptop", "#464455"),
    load("office_notepads", cream),
  ]);
  scene.add(desk);
  box(scene, wood, 0, 0.787, 0, 2.05, 0.052, 0.96, 0.017);
  box(scene, "#efbc83", 0, 0.817, 0, 2.058, 0.018, 0.97, 0.008);
  put(scene, lamp, -0.83, 0.82, -0.17);
  lamp.scale.setScalar(0.82);
  lamp.rotation.y = -1.45;
  put(scene, laptop, 0, 0.825, 0.164);
  laptop.scale.setScalar(0.81);
  const pad = paper.getObjectByName("office_notepads_yellow_pad")!;
  put(scene, pad, -0.59, 0.828, 0.21);
  pad.rotation.y = 0.22;
  for (let i = 0; i < 7; i++)
    box(pad, "#957862", 0, 0.011, (i - 3) * 0.03, 0.16, 0.002, 0.002);
}
const screen = group(scene, 0, 1.074, 0.021);
box(screen, "#26263c", 0, 0, 0, 0.466, 0.295, 0.013, 0.006);
box(screen, "#485f82", 0, 0, 0.008, 0.444, 0.273, 0.006);
const lines = Array.from({ length: 11 }, (_, i) => {
  const w = 0.07 + rand() * 0.22;
  return box(
    screen,
    [edge, "#a2d5ca", "#dfb3c2"][i % 3],
    -0.186 + w / 2 + (i % 3) * 0.025,
    0.105 - 0.021 * i,
    0.013,
    w,
    0.007,
    0.002,
  );
});
box(scene, ink, 0, 0.906, 0.316, 0.503, 0.013, 0.205, 0.006);
const keys = Array.from({ length: 40 }, (_, i) =>
  box(
    scene,
    "#ead2ad",
    ((i % 10) - 4.5) * 0.046,
    0.916,
    0.253 + Math.floor(i / 10) * 0.042,
    0.041,
    0.01,
    0.034,
    0.003,
  ),
);
const mug = group(scene, 0.53, 0.83, 0.23);
cyl(mug, cream, 0, 0.073, 0, 0.072, 0.146, 0.062);
cyl(mug, "#592f23", 0, 0.145, 0, 0.064, 0.005);
mesh(mug, new T.TorusGeometry(0.045, 0.012, 8, 24), cream, 0.073, 0.076, 0);
const plant = group(scene, -0.413, 0.83, -0.266);
cyl(plant, "#c36542", 0, 0.1, 0, 0.137, 0.2, 0.097);
cyl(plant, edge, 0, 0.19, 0, 0.145, 0.028);
cyl(plant, "#57382d", 0, 0.206, 0, 0.127, 0.01);
for (let i = 0; i < 14; i++) {
  const twig = group(plant, 0, 0.2, 0);
  twig.rotation.y = i * 2.4;
  const leaf = ball(
    twig,
    ["#4f7348", "#9eaa56", "#758c40"][i % 3],
    0.09,
    0.13 + rand() * 0.09,
    0,
    0.076,
    0.17,
    0.012,
  );
  leaf.rotation.z = -0.3 - rand() * 0.95;
}
for (let i = 0; i < 3; i++) {
  box(
    scene,
    [sage, wood, cream][i],
    0.49,
    0.847 + i * 0.044,
    -0.23,
    0.217,
    0.043,
    0.308,
    0.005,
  ).rotation.y = i * 0.12;
}
for (const s of [-1, 1])
  for (let j = 0; j < 3; j++) {
    box(
      scene,
      brass,
      0.717 * s,
      0.262 + 0.184 * j,
      0.48,
      0.156,
      0.02,
      0.025,
      0.005,
    );
  }
const chair = group(scene);
cyl(chair, ink, 0, 0.23, 0, 0.047, 0.35);
cyl(chair, brass, 0, 0.29, 0, 0.052, 0.05);
for (let i = 0; i < 5; i++) {
  const leg = group(chair);
  leg.rotation.y = i * pi * 0.4;
  box(leg, ink, 0.137, 0.109, 0, 0.29, 0.044, 0.04, 0.012);
  cyl(leg, ink, 0.25, 0.058, 0, 0.048, 0.043).rotation.x = pi / 2;
}
box(chair, wood, 0, 0.41, 0, 0.52, 0.057, 0.465, 0.025);
box(chair, "#455963", 0, 0.452, 0, 0.52, 0.072, 0.47, 0.034);
for (const s of [-1, 1])
  box(
    chair,
    wood,
    s * 0.185,
    0.675,
    0.238,
    0.035,
    0.505,
    0.038,
    0.009,
  ).rotation.x = 0.09;
box(chair, edge, 0, 0.865, 0.26, 0.531, 0.32, 0.075, 0.037);
box(chair, "#435a65", 0, 0.865, 0.249, 0.54, 0.305, 0.086, 0.04);
box(chair, "#a56540", 0, 1.025, 0.257, 0.5, 0.03, 0.065, 0.013);
const person = group(scene),
  body = group(person),
  head = group(body, 0, 0.734, -0.049);
// Loft cut profiles into a single paper shell. Keep the front and side contours independent.
type Row = [number, number, number, number, number];
function form(parent: T.Object3D, color: string, rows: Row[]) {
  const pts: number[] = [],
    uv: number[] = [],
    ids: number[] = [];
  rows.forEach(([x, y, z, rx, rz], j) => {
    for (let k = 0; k <= 40; k++) {
      const a = (k * pi) / 20,
        n = j * 41 + k;
      pts.push(x + rx * Math.sin(a), y, z - rz * Math.cos(a));
      uv.push(k / 40, j / (rows.length - 1));
      if (j && k) ids.push(n - 42, n - 1, n, n - 42, n, n - 41);
    }
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(ids);
  geo.computeVertexNormals();
  return mesh(parent, geo, color, 0, 0, 0);
}
function fold(
  parent: T.Object3D,
  color: string,
  z: number,
  points: number[][],
  depth = 0.008,
) {
  const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
  const geo = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i);
    // Keep the blouse planar under the folded jacket so the torso cannot pierce it.
    if (color !== "#fff1d3")
      pos.setZ(
        i,
        pos.getZ(i) + 1.3 * x * x + Math.max(0, y - 0.469) ** 2 * 4.5,
      );
  }
  geo.computeVertexNormals();
  return mesh(parent, geo, color, 0, 0, z);
}
function thread(
  parent: T.Object3D,
  c: string,
  r: number,
  ...coords: number[][]
) {
  return mesh(
    parent,
    new T.TubeGeometry(
      new T.CatmullRomCurve3(coords.map(([x, y, z]) => new V(x, y, z))),
      18,
      r,
      6,
      false,
    ),
    c,
    0,
    0,
    0,
  );
}
ball(body, pants, 0, 0.004, 0, 0.184, 0.114, 0.137);
form(body, sage, [
  [0, -0.012, 0, 0.001, 0.001],
  [0, -0.01, 0, 0.205, 0.149],
  [0, 0.018, 0, 0.208, 0.15],
  [0, 0.193, 0, 0.169, 0.123],
  [0, 0.33, -0.008, 0.18, 0.14],
  [0, 0.46, 0, 0.219, 0.128],
  [0, 0.505, 0, 0.182, 0.119],
  [0, 0.544, 0, 0.08, 0.084],
  [0, 0.545, 0, 0.001, 0.001],
]);
cyl(body, skin, 0, 0.556, 0, 0.064, 0.173);
cyl(body, cream, 0, 0.544, 0, 0.081, 0.052, 0.103).scale.z = 0.94;
fold(body, "#fff1d3", -0.154, [
  [-0.074, 0.489],
  [0, 0.527],
  [0.074, 0.489],
  [0.001, 0.204],
]);
for (const s of [-1, 1]) {
  const patch = (c: string, z: number, points: number[][]) =>
    fold(
      body,
      c,
      z,
      points.map(([x, y]) => [x * s, y]),
    );
  patch("#67754e", -0.157, [
    [-0.009, 0.166],
    [0.026, 0.274],
    [0.102, 0.515],
    [0.172, 0.439],
    [0.132, 0.412],
    [0.16, 0.383],
  ]);
  patch("#a1ab76", -0.171, [
    [0, 0.189],
    [0.094, 0.515],
    [0.158, 0.448],
    [0.114, 0.419],
    [0.145, 0.385],
  ]);
  patch("#fff5db", -0.18, [
    [0, 0.501],
    [0.064, 0.548],
    [0.098, 0.473],
    [0.057, 0.427],
  ]);
  patch("#a2a878", -0.128, [
    [0.064, 0.13],
    [0.172, 0.153],
    [0.172, 0.13],
    [0.066, 0.106],
  ]);
  thread(
    body,
    "#65724e",
    0.003,
    [s * 0.052, 0.53, 0.065],
    [s * 0.074, 0.387, 0.122],
    [s * 0.086, 0.195, 0.105],
    [s * 0.105, 0.01, 0.13],
  );
  ball(body, sage, s * 0.184, 0.448, 0, 0.076, 0.073, 0.087);
}
for (let i = 0; i < 3; i++)
  ball(body, brass, 0.016, 0.05 + 0.065 * i, -0.151, 0.011, 0.011, 0.006);
ball(body, "#c56b36", 0.118, 0.355, -0.151, 0.014, 0.014, 0.007);
ball(body, edge, 0.118, 0.355, -0.158, 0.005);
const face = "#ffca98";
form(head, face, [
  [0, -0.178, -0.084, 0.002, 0.003],
  [0, -0.166, -0.074, 0.063, 0.058],
  [0, -0.125, -0.044, 0.124, 0.113],
  [0, -0.064, -0.022, 0.169, 0.15],
  [0, 0.003, -0.006, 0.188, 0.175],
  [0, 0.08, 0, 0.192, 0.184],
  [0, 0.155, 0, 0.18, 0.168],
  [0, 0.224, 0.012, 0.13, 0.116],
  [0, 0.252, 0.021, 0.001, 0.001],
]);
form(head, face, [
  [0, -0.036, -0.175, 0.009, 0.007],
  [0, -0.021, -0.183, 0.018, 0.026],
  [0, 0.028, -0.174, 0.01, 0.009],
]);
const eyes: T.Group[] = [];
for (const s of [-1, 1]) {
  ball(head, face, s * 0.179, -0.021, 0.003, 0.031, 0.048, 0.028);
  ball(head, "#d98967", s * 0.201, -0.019, -0.005, 0.008, 0.023, 0.014);
  ball(head, brass, s * 0.194, -0.06, -0.006, 0.013);
  ball(head, cream, s * 0.196, -0.078, -0.006, 0.009, 0.013, 0.01);
  const eye = group(head, s * 0.079, 0.024, -0.166);
  eye.rotation.y = -s * 0.43;
  eyes.push(eye);
  ball(eye, ink, 0, 0, 0, 0.009, 0.014, 0.005);
  ball(eye, cream, -0.002, 0.005, -0.005, 0.0025);
  thread(
    eye,
    hair,
    0.003,
    [-0.012 * s, 0.008, -0.002],
    [0.002 * s, 0.012, -0.003],
    [0.018 * s, 0.01, 0],
  );
  thread(
    head,
    "#634036",
    0.004,
    [s * 0.053, 0.066, -0.178],
    [s * 0.082, 0.075, -0.168],
    [s * 0.111, 0.066, -0.149],
  );
  const blush = ball(
    head,
    "#ee9a73",
    s * 0.113,
    -0.023,
    -0.14,
    0.029,
    0.011,
    0.004,
  );
  blush.rotation.y = -s * 0.71;
}
thread(
  head,
  "#ad5742",
  0.004,
  [-0.032, -0.072, -0.169],
  [-0.008, -0.08, -0.173],
  [0.017, -0.078, -0.172],
  [0.033, -0.071, -0.169],
);
// Swept overlapping locks and a low tied ponytail.
form(head, hair, [
  [0, -0.121, 0.093, 0.047, 0.032],
  [0, -0.071, 0.083, 0.155, 0.104],
  [0, 0.035, 0.068, 0.212, 0.147],
  [0, 0.142, 0.022, 0.21, 0.181],
  [0, 0.213, 0.009, 0.178, 0.173],
  [0, 0.267, 0.018, 0.116, 0.124],
  [0, 0.287, 0.027, 0.001, 0.001],
]);
for (const s of [-1, 1]) {
  const part = s < 0 ? -0.061 : -0.04;
  form(head, s < 0 ? "#402c2b" : "#482f2d", [
    [s * 0.177, -0.028, -0.048, 0.004, 0.006],
    [s * 0.177, 0.013, -0.061, 0.018, 0.044],
    [s * 0.163, 0.074, -0.083, 0.038, 0.067],
    [s * 0.126, 0.123, -0.105, 0.069, 0.078],
    [s * 0.084 + part * 0.48, 0.17, -0.121, s < 0 ? 0.076 : 0.125, 0.071],
    [part * 0.68 + s * 0.062, 0.219, -0.086, s < 0 ? 0.072 : 0.131, 0.087],
    [part * 0.61 + s * 0.047, 0.267, -0.036, s < 0 ? 0.043 : 0.091, 0.072],
    [part, 0.278, 0.002, 0.004, 0.004],
  ]);
  thread(
    head,
    "#69433a",
    0.003,
    [part, 0.259, -0.119],
    [s * 0.103, 0.195, -0.18],
    [s * 0.166, 0.112, -0.15],
    [s * 0.185, 0.048, -0.093],
  );
}
const tail = group(head, 0, 0.002, 0.196);
ball(tail, "#9e5831", 0, 0, 0.018, 0.066, 0.067, 0.043);
form(tail, "#412c29", [
  [0.03, -0.349, 0.137, 0.001, 0.002],
  [0.013, -0.305, 0.151, 0.049, 0.037],
  [0, -0.217, 0.134, 0.076, 0.065],
  [0, -0.094, 0.099, 0.081, 0.072],
  [0, -0.018, 0.069, 0.064, 0.052],
  [0, 0.024, 0.047, 0.03, 0.03],
]);
thread(
  tail,
  "#68463b",
  0.004,
  [0.031, -0.01, 0.115],
  [0.05, -0.096, 0.155],
  [0.047, -0.203, 0.184],
  [0.032, -0.304, 0.183],
);
if (live) {
  const mark = (o: T.Object3D, style: string) => (o.userData.style = style);
  for (const part of body.children) {
    if (!(part instanceof T.Mesh)) continue;
    const c = part.material.color.getHexString();
    if (c === "82916a") mark(part, "torso");
    else if (c !== "ffbd89" && c !== "3e4052") mark(part, "lapel");
  }
  for (const part of head.children) {
    if (!(part instanceof T.Mesh)) continue;
    const c = part.material.color.getHexString();
    if (["402c2b", "482f2d", "69433a"].includes(c)) mark(part, "fringe");
    if ((c === "d99a51" || c === "f6e3bc") && part.position.y < 0)
      mark(part, "earring");
  }
  tail.traverse((o) => mark(o, "tail"));
  mark(
    form(head, face, [
      [0, -0.16, -0.065, 0.09, 0.074],
      [0, -0.113, -0.038, 0.148, 0.129],
      [0, -0.05, -0.02, 0.174, 0.15],
    ]),
    "jaw",
  );
  for (const s of [-1, 1]) {
    mark(ball(body, sage, s * 0.201, 0.433, 0, 0.075, 0.081, 0.09), "shoulder");
    mark(
      ball(head, hair, 0.17 * s, 0.052, 0.021, 0.049, 0.115, 0.117),
      "hair0",
    );
    mark(ball(head, hair, 0.17 * s, -0.019, 0.04, 0.061, 0.189, 0.14), "hair2");
    mark(
      ball(head, hair, 0.167 * s, -0.088, 0.078, 0.064, 0.298, 0.131),
      "hair5",
    );
  }
  mark(ball(head, hair, 0, 0.154, -0.091, 0.204, 0.106, 0.114), "hair0");
  for (let i = -2; i <= 2; i++) {
    const lock = ball(
      head,
      i % 2 ? hair : "#482f2d",
      i * 0.074,
      0.19 - 0.013 * i * i,
      -0.112,
      0.091,
      0.11,
      0.098,
    );
    lock.rotation.z = -0.38 + i * 0.13;
    mark(lock, "hair1");
  }
  mark(ball(head, hair, 0, -0.006, 0.114, 0.223, 0.22, 0.118), "hair2");
  mark(ball(head, hair, 0, 0.217, 0.186, 0.127, 0.128, 0.119), "hair3");
  mark(ball(head, "#482f2d", 0, 0.225, 0.221, 0.109, 0.105, 0.097), "hair3");
  mark(ball(head, hair, 0, -0.092, 0.166, 0.207, 0.319, 0.103), "hair5");
  mark(
    fold(body, "#863e3b", -0.19, [
      [-0.026, 0.5],
      [0.026, 0.5],
      [0.012, 0.458],
      [0.036, 0.254],
      [0, 0.201],
      [-0.036, 0.254],
      [-0.012, 0.458],
    ]),
    "tie",
  );
  mark(cyl(body, "#94a279", 0, 0.552, 0, 0.092, 0.106, 0.111), "neck");
  mark(cyl(body, "#67754e", 0, 0.596, 0, 0.095, 0.015), "neck");
  // Soft, dropped-shoulder knits over a pointed poplin collar.
  mark(
    form(body, "#94a279", [
      [0, -0.069, 0, 0.217, 0.157],
      [0, -0.045, 0, 0.226, 0.163],
      [0, 0.229, 0, 0.211, 0.153],
      [0, 0.414, 0, 0.244, 0.147],
      [0, 0.48, 0, 0.202, 0.129],
      [0, 0.54, 0, 0.084, 0.092],
    ]),
    "knit",
  );
  mark(
    fold(body, "#fff1d3", -0.166, [
      [-0.092, 0.491],
      [0, 0.544],
      [0.092, 0.491],
      [0, 0.286],
    ]),
    "knit",
  );
  for (const s of [-1, 1]) {
    mark(
      fold(body, "#fff5db", -0.183, [
        [0, 0.502],
        [s * 0.056, 0.554],
        [s * 0.109, 0.473],
        [s * 0.064, 0.426],
      ]),
      "shirt",
    );
    mark(
      thread(
        body,
        "#67754e",
        0.011,
        [s * 0.095, 0.49, -0.148],
        [s * 0.056, 0.372, -0.161],
        [0, 0.282, -0.17],
      ),
      "knit",
    );
  }
  mark(box(body, "#67754e", 0, 0.113, -0.167, 0.028, 0.345, 0.012), "cardigan");
  mark(
    box(body, "#94a279", 0, 0.239, -0.155, 0.024, 0.457, 0.008),
    "shirtfront",
  );
  for (let i = 0; i < 4; i++) {
    mark(ball(body, "#573e30", 0, 0.228 - i * 0.079, -0.179, 0.01), "cardigan");
    mark(ball(body, cream, 0, 0.368 - i * 0.09, -0.163, 0.008), "shirtfront");
  }
  const belt = cyl(body, "#74482e", 0, 0.13, 0, 0.194, 0.044);
  belt.scale.z = 0.76;
  mark(belt, "belt");
  mark(box(body, brass, 0, 0.13, -0.15, 0.06, 0.042, 0.015), "belt");
  mark(
    form(body, sage, [
      [0, -1, 0, 0.298, 0.251],
      [0, -0.966, 0, 0.303, 0.253],
      [0, -0.29, 0, 0.233, 0.193],
      [0, 0.046, 0, 0.209, 0.154],
    ]),
    "hem",
  );
  mark(
    form(body, sage, [
      [0, -1, 0, 0.239, 0.192],
      [0, -0.976, 0, 0.242, 0.191],
      [0, -0.26, 0, 0.224, 0.166],
      [0, 0.046, 0, 0.215, 0.154],
    ]),
    "coat",
  );
  mark(
    thread(
      body,
      "#67754e",
      0.009,
      [0.01, 0.034, -0.156],
      [0.016, -0.26, -0.169],
      [0.01, -0.976, -0.194],
    ),
    "coat",
  );
  for (const y of [-0.09, -0.28, -0.47])
    mark(
      ball(body, brass, 0.046, y, -0.163 + y * 0.038, 0.013, 0.02, 0.007),
      "coat",
    );
}
const up = new V(0, 1, 0);
function bone(c: string, r: number, b: number) {
  const m = cyl(person, c, 0, 0, 0, live && c === pants ? 0.095 : b, 1, r);
  if (live) m.userData.style = c === pants ? "trousers" : "sleeve";
  if (c === "#94a279") {
    cyl(m, cream, 0, 0.46, 0, 0.052, 0.082);
    cyl(m, "#727d50", 0, 0.389, 0, 0.061, 0.084);
    cyl(m, "#adb481", 0, 0.342, 0, 0.062, 0.013);
  }
  return (a: T.Vector3, d: T.Vector3) => {
    const delta = d.clone().sub(a);
    m.position.lerpVectors(a, d, 0.5);
    m.scale.y = delta.length() + 0.018;
    m.quaternion.setFromUnitVectors(up, delta.normalize());
  };
}
const limbs = [-1, 1].map((s) => {
  const upper = bone(sage, 0.083, 0.075),
    lower = bone("#94a279", 0.074, 0.053),
    thigh = bone(pants, 0.099, 0.079),
    shin = bone(pants, 0.081, 0.062);
  const elbow = ball(person, sage, 0, 0, 0, 0.075),
    knee = ball(person, pants, 0, 0, 0, 0.08),
    hand = group(person),
    shoe = group(person);
  ball(hand, skin, 0, 0, 0, 0.05, 0.035, 0.061);
  const fingers = Array.from({ length: 4 }, (_, i) =>
    ball(hand, skin, (i - 1.5) * 0.021, -0.006, -0.052, 0.012, 0.016, 0.036),
  );
  box(shoe, "#543835", 0, 0, -0.036, 0.143, 0.094, 0.25, 0.045);
  box(shoe, "#a16b4a", 0, -0.041, -0.036, 0.148, 0.02, 0.255, 0.01);
  return { s, upper, lower, thigh, shin, elbow, knee, hand, shoe, fingers };
});
const ease = (a: number, b: number, t: number) => {
  const f = T.MathUtils.clamp((t - a) / (b - a), 0, 1);
  return f * f * (3 - 2 * f);
};
function pose(frame: number, march?: number, phase?: number, gesture?: number) {
  const t = frame / 12,
    q = t <= 7.5 ? t : 15 - t;
  const walk = ease(0, 1.85, q),
    pull = ease(2.16, 2.99, q),
    step = ease(3.02, 3.96, q),
    sit = ease(4.02, 5.05, q),
    roll = ease(5.12, 5.94, q),
    type = ease(5.51, 6.12, q);
  const grab = ease(1.42, 2.09, q) - ease(3, 3.43, q),
    stride = march === undefined ? walk * 4 + step * 2 : march * 2;
  const gait = Math.sin(pi * stride),
    bob = Math.abs(gait) * 0.037;
  chair.position.z = 0.673 + 0.54 * pull - 0.384 * roll;
  person.position.set(
    -1.41 + 0.987 * walk + 0.423 * ease(3.26, 4.01, q),
    0,
    0.922 +
      0.157 * pull -
      0.38 * ease(2.97, 3.61, q) +
      0.47 * sit -
      0.384 * roll,
  );
  person.rotation.y = (-pi / 2) * (1 - step) - pi * ease(12.92, 13.55, t);
  // Shift weight before lifting from the chair, then recover into the turn.
  const rising = ease(9.62, 10.02, t) - ease(10.11, 10.65, t);
  const hip = 0.94 + bob - 0.352 * sit - 0.027 * Math.sin(pi * sit);
  body.position.set(
    0.018 * Math.sin(pi * stride) * (1 - sit),
    hip + 0.003 * Math.sin(t * 3),
    0,
  );
  body.rotation.y = 0.095 * gait + 0.14 * grab;
  body.rotation.z = 0.044 * gait + 0.055 * grab;
  tail.rotation.x =
    -0.14 +
    0.2 * Math.sin(t * 6) * (1 - sit) +
    0.05 * Math.sin(t * 4) +
    0.22 * Math.sin(pi * sit);
  tail.rotation.z =
    0.22 * Math.sin(pi * stride - 0.6) + 0.21 * grab - 0.11 * type;
  body.rotation.x =
    -0.065 -
    0.235 * Math.sin(pi * sit) -
    0.056 * type -
    0.07 * grab -
    0.153 * rising;
  head.rotation.x =
    0.045 -
    0.19 * grab +
    0.14 * Math.sin(pi * sit) +
    type * (0.096 - 0.16 * (ease(6.53, 6.94, t) - ease(7.36, 7.92, t))) +
    0.017 * Math.sin(t * 4);
  head.rotation.y =
    -0.43 * grab +
    (-0.078 + 0.108 * Math.sin(t * 2)) * type +
    0.13 * Math.sin(t * 2.8) * (1 - sit) -
    0.46 * (ease(12.72, 13.12, t) - ease(13.26, 13.71, t));
  eyes.forEach(
    (e) =>
      (e.scale.y = [16, 17, 54, 83, 84, 116, 153].includes(frame) ? 0.12 : 1),
  );
  const rest =
    gesture !== undefined && gesture >= 100
      ? breakPose(gesture + 200)
      : undefined;
  const point =
    gesture === undefined ? 0 : ease(4, 13, gesture) - ease(27, 37, gesture);
  if (gesture !== undefined) {
    head.rotation.y = 0.23 * Math.sin((gesture * pi) / 12) * (1 - point);
    head.rotation.x = 0.08 * Math.sin((gesture * pi) / 12);
    body.rotation.x -= point * 0.08;
  }
  if (rest) {
    head.rotation.y = rest.turn;
    head.rotation.x = rest.tilt;
    body.rotation.x -= rest.lean;
    if (rest.time === 7 || rest.time === 8)
      eyes.forEach((e) => (e.scale.y = 0.12));
  }
  person.updateMatrix();
  const device =
    phase === undefined
      ? undefined
      : laptopPose(
          phase,
          march === undefined ? frame : -1 - march * 8,
          person.matrix,
        );
  if (device) {
    body.rotation.x -= device.lean;
    head.rotation.x += device.lean * 0.65;
  }
  person.updateWorldMatrix(true, true);
  const localContact = (point: T.Vector3) =>
    person.worldToLocal(person.parent!.localToWorld(point));
  keys.forEach((k) => (k.position.y = 0.916));
  lines.forEach(
    (l, i) =>
      (l.visible = i < 3 + Math.floor(T.MathUtils.clamp((t - 6) * 2.7, 0, 8))),
  );
  for (const {
    s,
    upper,
    lower,
    thigh,
    shin,
    elbow,
    knee,
    hand,
    shoe,
    fingers,
  } of limbs) {
    const travel =
      march === undefined ? (t < 7.5 ? walk : 1 - walk) : march / 2;
    const cycle = (travel * 2 + (s > 0 ? 0.5 : 0)) % 1;
    const swing = ease(0, 0.5, cycle);
    const planted = (cycle < 0.5 ? cycle - swing : cycle - 1) * 0.4935 + 0.1234;
    const moving =
      march === undefined ? ease(0, 0.105, travel) - ease(0.895, 1, travel) : 1;
    const foot = new V(
      s * 0.105,
      0.066,
      planted * moving - 0.118 * s * Math.sin(pi * step * 2) - 0.451 * sit,
    );
    foot.y +=
      0.08 * Math.sin(pi * swing) * moving +
      0.075 * Math.max(0, -s * Math.sin(2 * pi * step)) +
      0.041 * Math.max(0, s * Math.sin(2 * pi * pull));
    if (rest?.seated) foot.y -= 0.106 * sit;
    shoe.position.copy(foot);
    const root = new V(0.098 * s, hip, 0),
      joint = new V(
        0.11 * s,
        0.493 + 0.085 * sit + foot.y - 0.066,
        foot.z * 0.54 - 0.042 - 0.184 * sit,
      );
    thigh(root, joint);
    knee.position.copy(joint);
    shin(joint, foot);
    const shoulder = person.worldToLocal(
      body.localToWorld(new V(0.184 * s, 0.46, 0)),
    );
    shoe.rotation.x = rest?.seated ? 0 : (0.23 * (foot.y - 0.066)) / 0.085;
    const wrist = new V(
      (0.239 + 0.034 * Math.sin(pi * sit)) * s,
      hip - 0.078 + 0.19 * sit,
      -foot.z * (1 - sit) - 0.17 * sit,
    );
    if (s === 1)
      wrist.lerp(
        localContact(new V(-0.205, 1.03, chair.position.z + 0.256)),
        grab,
      );
    const tap = (frame + (s === 1 ? 2 : 0)) % 4,
      idx = (s < 0 ? 2 : 7) + 10 * (1 + (Math.floor((frame + 3 * s) / 7) % 2));
    const key = keys[idx];
    wrist.lerp(
      localContact(
        new V(
          key.position.x,
          0.944 + [0, 0.006, 0.017, 0.009][tap],
          key.position.z + 0.068,
        ),
      ),
      type,
    );
    if (type > 0.97 && tap === 0) key.position.y -= 0.007;
    const grip = device?.grip(s);
    if (grip) wrist.lerp(grip.target, grip.weight);
    if (gesture !== undefined && s === 1) {
      wrist.lerp(
        new V(
          0.16 + 0.13 * Math.sin(gesture * 0.34),
          1.55 + 0.095 * Math.cos(gesture * 0.46),
          -0.495,
        ),
        point,
      );
    }
    if (rest && s === 1) {
      wrist.lerp(rest.right, rest.seated ? sit : 1);
    }
    if (rest?.seated && s < 0) {
      wrist.lerp(
        rest.phone.clone().add(new V(-0.08, -0.065, 0.015)),
        rest.browse,
      );
    }
    if (rest?.reading && s < 0) {
      wrist.copy(rest.book).add(new V(-0.19, -0.095, 0.08));
    }
    hand.position.copy(wrist);
    hand.rotation.x = -1.25 * (1 - type) * (1 - (s === 1 ? grab : 0));
    if (grip)
      hand.rotation.x = T.MathUtils.lerp(
        hand.rotation.x,
        grip.pitch,
        grip.weight,
      );
    if (s === 1) hand.rotation.x = rest ? -0.12 : hand.rotation.x * (1 - point);
    fingers.forEach(
      (f, i) =>
        (f.position.y =
          -0.006 - (tap === 0 && i === frame % 3 ? 0.006 : 0) * type),
    );
    if (s === 1 && grab > 0.3) hand.rotation.z = -0.4;
    else hand.rotation.z = 0;
    const mid = shoulder.clone().lerp(wrist, 0.5);
    mid.x += s * (0.04 + 0.055 * grab);
    mid.z += 0.037 + 0.111 * type;
    mid.y -= 0.045 + 0.113 * type + 0.07 * grab;
    upper(shoulder, mid);
    lower(mid, wrist);
    elbow.position.copy(mid);
  }
}
const cameras = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
].map(([x, z]) => {
  const c = new T.OrthographicCamera(-2, 2, 2, -2, 0.1, 30);
  c.position.set(5 * x, 5.56, 5 * z + 0.38);
  c.lookAt(0, 0.56, 0.38);
  return c;
});
let view = 0,
  frame = 0,
  playing = true,
  speed = 1,
  stamp = 0;
const names = office
  ? rooms.slice(0, live ? rooms.length : 7).map((r) => r[0])
  : ["All four", "NW", "NE", "SE", "SW", "Close-up"];
const range = document.querySelector("input")!,
  play = document.querySelector<HTMLButtonElement>("#play")!;
const portrait = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 30);
let shiftX = 0,
  shiftZ = 0,
  magnify = 1;
const held = new Set<string>(),
  taps = new Set<string>();
let visitDone: (() => void) | undefined;
function interactive() {
  return (
    live &&
    !!tower &&
    !tower.active &&
    !tower.busy &&
    !document.hidden &&
    !document.querySelector("dialog[open],#tower-menu")
  );
}
function floorPoint(clientX: number, clientY: number) {
  const rect = renderer.domElement.getBoundingClientRect();
  const ray = new T.Raycaster();
  ray.setFromCamera(
    new T.Vector2(
      (2 * (clientX - rect.left)) / rect.width - 1,
      1 - (2 * (clientY - rect.top)) / rect.height,
    ),
    portrait,
  );
  return ray.ray.intersectPlane(new T.Plane(new V(0, 1, 0), 0), new V())!;
}
function centerOn(pos: T.Vector3) {
  shiftX = pos.x - rooms[view][1];
  shiftZ = pos.z - rooms[view][2];
  document
    .querySelectorAll("nav button")
    .forEach((b) => b.classList.remove("on"));
}
function releaseKeys() {
  held.clear();
  taps.clear();
}
if (live) {
  window.addEventListener("blur", releaseKeys);
  window.addEventListener("keyup", (e) => held.delete(e.code));
  window.addEventListener("keydown", (e) => {
    if (
      skyRoom ||
      !interactive() ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      !/^Key[WASD]$/.test(e.code) ||
      e.target instanceof HTMLInputElement
    )
      return;
    e.preventDefault();
    visitDone = undefined;
    held.add(e.code);
    taps.add(e.code);
  });
}
let agentZoom = 1;
try {
  const saved = Number(localStorage.getItem("tower.mobile.agentZoom"));
  if (saved >= 0.65 && saved <= 10) agentZoom = saved;
} catch { /* Storage is optional. */ }
function rememberZoom() {
  if (!live || tower?.active || view !== 6 || !compactLayout()) return;
  agentZoom = magnify;
  try {
    localStorage.setItem("tower.mobile.agentZoom", String(agentZoom));
  } catch { /* Keep the session preference. */ }
}
function zoomScene(factor: number, save = true) {
  if (tower?.busy) return;
  if (tower?.active) tower.changeZoom(factor);
  else {
    magnify = T.MathUtils.clamp(magnify * factor, 0.65, live ? 10 : 5);
    if (save) rememberZoom();
    paint();
  }
}
if (office) {
  document.title = "Courtyard · Late Shift";
  document.querySelector("header small")!.textContent = "ORCHID　 /　 12F";
  document.querySelector("header b")!.textContent = "Courtyard";
  main.style.touchAction = "none";
  main.style.cursor = "grab";
  main.onwheel = (e) => {
    if (
      tower?.busy ||
      (tower?.active && !(e.target instanceof HTMLCanvasElement))
    )
      return;
    if (tower?.active && !live) return;
    e.preventDefault();
    zoomScene(Math.exp(-e.deltaY * 0.001));
  };
  let drag: T.Vector3 | undefined;
  const touches = new Map<number, T.Vector2>();
  let pinching = false;
  function span() {
    const [a, b] = touches.values();
    return a.distanceTo(b);
  }
  // Capture both fingers before the walk and floor selection handlers run.
  main.addEventListener("pointerdown", (e) => {
    if (!touches.size) pinching = false;
    if (!live || e.pointerType !== "touch" || e.target !== renderer.domElement) return;
    touches.set(e.pointerId, new T.Vector2(e.clientX, e.clientY));
    if (touches.size > 1) {
      pinching = true;
      drag = undefined;
      e.stopImmediatePropagation();
    } else pinching = false;
  }, true);
  main.addEventListener("pointermove", (e) => {
    const point = touches.get(e.pointerId);
    if (!point || touches.size !== 2) return;
    const before = span();
    point.set(e.clientX, e.clientY);
    if (before > 4 && span() > 4) zoomScene(span() / before, false);
  }, true);
  function endTouch(e: PointerEvent) {
    if (touches.delete(e.pointerId) && pinching) {
      if (!touches.size) rememberZoom();
      e.stopImmediatePropagation();
    }
  }
  main.addEventListener("pointerup", endTouch, true);
  main.addEventListener("pointercancel", endTouch, true);
  main.addEventListener("click", (e) => {
    if (pinching && e.target === renderer.domElement) e.stopImmediatePropagation();
  }, true);
  main.onpointerdown = (e) => {
    if (
      tower?.active ||
      tower?.busy ||
      e.target !== renderer.domElement ||
      e.button !== 0
    )
      return;
    main.setPointerCapture(e.pointerId);
    drag = floorPoint(e.clientX, e.clientY);
    main.style.cursor = "grabbing";
  };
  main.onpointerup = main.onpointercancel = () => {
    drag = undefined;
    main.style.cursor = "grab";
  };
  main.onpointermove = (e) => {
    if (skyRoom || !drag || !main.hasPointerCapture(e.pointerId) || !e.buttons) return;
    const delta = drag.clone().sub(floorPoint(e.clientX, e.clientY));
    centerOn(
      new V(rooms[view][1] + shiftX, 0, rooms[view][2] + shiftZ).add(delta),
    );
    paint();
  };
}
if (!live) {
  const link = document.createElement("a");
  link.href = office ? "workstation.html" : "workstation.html?office";
  link.textContent = office ? "Workstation ↗" : "Office ↗";
  document.querySelector("footer")!.append(link);
  if (!building) {
    const exterior = document.createElement("a");
    exterior.href = "workstation.html?building";
    exterior.textContent = "Office Tower ↗";
    document.querySelector("footer")!.prepend(exterior);
  }
}
let cachedFloor: ReturnType<typeof floorCache> | undefined;
function paint(force = false, animation = false) {
  if (tower?.active && !force) {
    tower.draw();
    return;
  }
  if (!live) pose(frame);
  const w = renderer.domElement.width,
    h = renderer.domElement.height;
  renderer.setScissorTest(false);
  renderer.setClearColor(daytime ? 0x91acb8 : 0x142329);
  renderer.clear();
  renderer.setScissorTest(true);
  renderer.setClearColor(0x23373b);
  const span = view ? 1 : 2,
    ww = Math.floor(w / span),
    hh = Math.floor(h / span),
    size = Math.max(2.08, (2.23 * hh) / ww);
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  if (office) {
    const [, x, z, r] = rooms[view],
      extent = Math.max(r, ((view ? 1.31 : 1.81) * r * h) / w) / magnify;
    const at = new V(x + shiftX, view ? 1.12 : 1.95, z + shiftZ);
    portrait.position.copy(at).add(new V(34, view === 6 ? 21 : 34, 34));
    portrait.far = 125;
    portrait.lookAt(at);
    const offset = live && view === 6 && compactLayout() && h > w ? extent * 0.22 : 0;
    portrait.top = extent - offset;
    portrait.bottom = -extent - offset;
    portrait.left = (-extent * w) / h;
    portrait.right = -portrait.left;
    portrait.updateProjectionMatrix();
    renderer.setViewport(0, 0, w, h);
    renderer.setScissor(0, 0, w, h);
    if (skyRoom) {
      skyRoom.draw(renderer, magnify);
    } else if (live && motion) {
      cachedFloor ??= floorCache(renderer, scene, portrait);
      cachedFloor(motion.furnitureChanged() || !animation);
      signals?.draw(portrait, motion.heads, motion.pair, motion.boardLabels, motion.reactions);
    } else renderer.render(scene, portrait);
  } else if (view === 5) {
    const t = frame / 12,
      q = Math.min(t, 15 - t),
      sit = ease(4, 5.5, q),
      zoom = ease(5.2, 6.6, q);
    const at = new V(
      person.position.x + 0.12 * (1 - sit),
      1.04 + 0.094 * zoom,
      person.position.z - 0.17 * zoom,
    );
    const h = Math.max(1.16 - 0.615 * zoom, ((0.99 - 0.24 * zoom) * hh) / ww);
    portrait.position
      .copy(at)
      .add(new V(5, 1.52 + zoom * 0.21, 4.42 - 6.8 * ease(2.86, 5.95, q)));
    portrait.lookAt(at);
    portrait.top = h;
    portrait.bottom = -h;
    portrait.left = (-h * ww) / hh;
    portrait.right = -portrait.left;
    portrait.updateProjectionMatrix();
    renderer.setViewport(0, 0, w, renderer.domElement.height);
    renderer.setScissor(0, 0, w, renderer.domElement.height);
    renderer.render(scene, portrait);
  }
  if (!office)
    cameras.forEach((cam, i) => {
      if (view && i !== view - 1) return;
      const x = view ? 0 : (i % 2) * ww,
        y = view ? 0 : i < 2 ? hh : 0;
      renderer.setViewport(x, y, ww, hh);
      renderer.setScissor(x + 1, y + 1, ww - 2, hh - 2);
      cam.top = size;
      cam.bottom = -size;
      cam.right = (size * ww) / hh;
      cam.left = -cam.right;
      cam.updateProjectionMatrix();
      renderer.render(scene, cam);
    });
  range.value = String(frame);
  document.querySelector("output")!.textContent =
    (frame / 12).toFixed(1) + " / 15 s";
  document.querySelector("#phase")!.textContent = [
    "Approach",
    "Pull chair",
    "Step around",
    "Sit down",
    "Roll in",
    "Type",
    "Roll back",
    "Stand up",
    "Step aside",
    "Tuck chair",
    "Leave",
  ][
    [1.6, 3, 4, 5.1, 6, 9, 9.9, 11, 12, 13.4, 16].findIndex(
      (v) => frame / 12 < v,
    )
  ];
}
function pause(state: boolean) {
  playing = !state;
  play.textContent = state ? "Play" : "Pause";
  stamp = performance.now();
}
play.onclick = () => pause(playing);
range.oninput = () => {
  pause(true);
  frame = Number(range.value);
  paint();
};
document.querySelector<HTMLButtonElement>("#reset")!.onclick = () => {
  frame = 0;
  pause(false);
  paint();
};
document.querySelector<HTMLButtonElement>("#speed")!.onclick = (e) => {
  speed = speed === 1 ? 0.5 : 1;
  (e.target as HTMLElement).textContent = speed + "×";
};
function resize() {
  renderer.setSize(
    Math.round(
      main.clientWidth * Math.min(devicePixelRatio, office ? 1.35 : 2),
    ),
    Math.round(
      main.clientHeight * Math.min(devicePixelRatio, office ? 1.35 : 2),
    ),
    false,
  );
  paint();
}
function tick(t: number) {
  soundUpdate?.(
    motion?.sounds ?? [],
    !!tower?.active || !!tower?.busy || document.hidden,
    rooms[view][1] + shiftX,
    rooms[view][2] + shiftZ,
    portrait.top,
    portrait.right,
    tower?.outside ?? true,
    signals?.speakers,
  );
  if (
    live &&
    tower &&
    !tower.active &&
    !tower.busy &&
    !document.hidden &&
    (skyRoom || t - stamp >= 1000 / 12)
  ) {
    if (skyRoom) {
      if (skyRoom.update(t)) paint();
    } else if (motion) {
      const elapsed = Math.floor(((t - stamp) * 12) / 1000);
      stamp += (elapsed * 1000) / 12;
      if (!interactive()) releaseKeys();
      const pressed = (key: string) => Number(held.has(key) || taps.has(key));
      const horizontal = pressed("KeyD") - pressed("KeyA");
      const vertical = pressed("KeyS") - pressed("KeyW");
      taps.clear();
      const direction = new V(vertical + horizontal, 0, vertical - horizontal);
      const changed = motion.advance(
        direction.lengthSq() && !held.size ? 1 : Math.min(12, elapsed),
        direction,
      );
      const player = motion.pair.people[0];
      const screen = player.pos.clone().project(portrait);
      const follow =
        held.size > 0 &&
        player.moving &&
        Math.max(Math.abs(screen.x), Math.abs(screen.y)) > 0.72;
      if (follow) centerOn(player.pos);
      if (changed) paint(false, !follow);
      else
        signals?.draw(portrait, motion.heads, motion.pair, motion.boardLabels, motion.reactions);
      if (!motion.pair.path.length && visitDone) {
        const done = visitDone;
        visitDone = undefined;
        done();
      }
    }
  }
  if (!live && !tower?.active && playing && t - stamp >= 1000 / 12 / speed) {
    frame = (frame + 1) % 180;
    stamp = t - ((t - stamp) % (1000 / 12 / speed));
    paint();
  }
  requestAnimationFrame(tick);
}
furnish()
  .then(() => {
    if (office) {
      const station = group(scene, -4, 0, -4.1);
      station.rotation.y = pi;
      base.visible = false;
      for (const item of [...scene.children])
        if (item !== station && !(item instanceof T.Light)) station.add(item);
      pose(82);
      if (!building) buildOffice(scene, mat, sun, person);
      else {
        let current = 0,
          lastKey = "",
          positions: T.Vector3[] = [];
        let down: [number, number] | undefined;
        const canvas = renderer.domElement;
        function hit(e: PointerEvent) {
          if (!live || tower?.active) return -1;
          const r = canvas.getBoundingClientRect();
          let nearest = -1,
            best = Infinity;
          for (const [i, pos] of positions.entries()) {
            if (!pos) continue;
            const project = (height: number) => {
              const p = pos
                .clone()
                .add(new V(0, height, 0))
                .project(portrait);
              return new T.Vector2(
                ((p.x + 1) * r.width) / 2 + r.left,
                ((1 - p.y) * r.height) / 2 + r.top,
              );
            };
            const head = project(1.49),
              foot = project(0.35);
            const d = Math.hypot(
              head.x - e.clientX,
              Math.max(head.y - e.clientY, 0, e.clientY - foot.y),
            );
            if (
              d < best &&
              d < Math.max(10, (r.height * 0.21) / portrait.top)
            ) {
              nearest = i;
              best = d;
            }
          }
          return nearest;
        }
        function visit(
          index: number,
          inspect?: (x: number, y: number) => void,
        ) {
          if (!interactive() || !motion || !feed) return;
          const id = feed.occupants()[index]?.id;
          if (!id) return;
          releaseKeys();
          visitDone = undefined;
          if (!motion.approach(index)) return;
          visitDone = function arrived() {
            const next = feed.occupants().findIndex((w) => w.id === id);
            if (next < 0 || !motion) return;
            if (!inspect) {
              feed.pick(next);
              return;
            }
            const laptop = motion.screenAt(id);
            // An incoming agent may reach the desk after the visitor.
            if (laptop === null) {
              visitDone = arrived;
              return;
            }
            if (!laptop) return;
            if (motion.pair.people[0].pos.distanceTo(laptop) > 2.65) {
              if (motion.approach(next) && motion.pair.path.length)
                visitDone = arrived;
              return;
            }
            centerOn(laptop);
            paint();
            const p = laptop.project(portrait),
              rect = canvas.getBoundingClientRect();
            inspect(
              rect.left + ((1 + p.x) * rect.width) / 2,
              rect.top + ((1 - p.y) * rect.height) / 2,
            );
          };
        }
        function selectAgent(index: number) {
          if (!interactive()) return;
          feed?.pick(index);
          visit(index);
        }
        if (live) signals = floorSignals(selectAgent);
        main.addEventListener("pointerdown", (e) => {
          down =
            interactive() && e.target === canvas && e.button === 0
              ? [e.clientX, e.clientY]
              : undefined;
        });
        main.addEventListener("pointercancel", () => {
          down = undefined;
        });
        main.addEventListener("pointerup", (e) => {
          if (
            down &&
            interactive() &&
            Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5
          ) {
            if (skyRoom) {
              skyRoom.pick(e);
              down = undefined;
              return;
            }
            const i = hit(e);
            if (i >= 0) selectAgent(i);
            else {
              visitDone = undefined;
              motion?.pair.go(floorPoint(e.clientX, e.clientY));
            }
          }
          down = undefined;
        });
        main.addEventListener("pointermove", (e) => {
          if (!e.buttons && !tower?.active)
            main.style.cursor = skyRoom
              ? (skyRoom.hover(e) ? "pointer" : "default")
              : (hit(e) >= 0 ? "pointer" : "grab");
        });
        const original = new Set(scene.children);
        const feed = live
          ? connectTower(
              () => {
                if (!tower || tower.busy) return;
                if (tower.active) {
                  tower.updateDirectory();
                  return;
                }
                if (populate(current)) paint();
              },
              (index) => {
                visitDone = undefined;
                const pos = positions[index];
                if (!pos) return;
                if (compactLayout()) {
                  view = 6;
                  magnify = agentZoom;
                }
                centerOn(pos);
                paint();
              },
              visit,
            )
          : undefined;
        if (live) {
          person.visible = false;
          for (const el of document.querySelectorAll<HTMLElement>(
            "footer button,footer strong,footer output,footer input",
          ))
            el.hidden = true;
        }
        function populate(floor: number, initial = false) {
          const tenant = feed?.current(),
            workers = feed?.occupants();
          if (initial) signals?.reset();
          const events = feed?.client.getSnapshot().state?.events ?? [];
          signals?.update(events, workers ?? []);
          const project = projects.find((p) => p.floor === floor)!;
          document.querySelector("header small")!.textContent =
            (live ? (tenant?.name ?? "Unavailable") : project.name) +
            "　 /　 " +
            floor +
            "F";
          document.querySelector("header b")!.textContent =
            floor === 19
              ? "Review centre"
              : floor === 3
                ? "Quiet studios"
                : "Courtyard";
          if (live && (floor <= 4 || floor === observatoryFloor))
            document.querySelector("header b")!.textContent =
              tenant?.task ?? "";
          const observing = live && floor === observatoryFloor;
          document.body.classList.toggle("observing", observing);
          if (live && floor !== labelledFloor) {
            const zones = [
              [
                "Reception",
                "Tea room",
                "East lounge",
                "West lounge",
                "Gallery",
              ],
              ["Coffee bar", "Tea room", "Café", "Lounge", "Dining"],
              [
                "Welcome",
                "Tea room",
                "Auditorium",
                "Client rooms",
                "Meeting rooms",
              ],
              ["Pantry", "Tea room", "Reading room", "Library", "Garden"],
            ];
            document
              .querySelectorAll<HTMLButtonElement>("nav button")
              .forEach((b, i) => {
                b.hidden = observing || (floor <= 4 && i >= 6);
                b.textContent = zones[floor - 1]?.[i - 1] ?? rooms[i][0];
              });
          }
          labelledFloor = floor;
          station.visible = !observing && (!live || floor > 4);
          const key = JSON.stringify([floor, tenant?.id, feed?.page()]);
          if (key === lastKey) {
            return motion?.sync(workers ?? [], initial, events) ?? false;
          }
          lastKey = key;
          for (const child of [...scene.children])
            if (!original.has(child)) {
              scene.remove(child);
              if (child instanceof T.InstancedMesh) {
                if (
                  child.geometry.userData.liveLaptop ||
                  child.geometry.userData.liveCup
                )
                  child.geometry.dispose();
                child.dispose();
              } else if (child instanceof T.Mesh) {
                child.geometry.dispose();
                child.material.map?.dispose();
                child.material.dispose();
              }
            }
          current = floor;
          motion = undefined;
          skyRoom?.dispose();
          skyRoom = undefined;
          if (observing) {
            skyRoom = createObservatory(paint, { person, pose, looks: visitors, assistant });
            positions = [];
            return true;
          }
          pose(82);
          visitDone = undefined;
          const grid = new FloorGrid();
          const desks: T.Matrix4[] = [];
          positions = buildOffice(
            scene,
            mat,
            sun,
            person,
            floor,
            live ? desks : undefined,
            live ? grid : undefined,
          );
          if (live) {
            lightOffice(daytime);
            motion = animateOffice(
              scene,
              desks,
              person,
              chair,
              pose,
              mat("#ffffff"),
              visitors,
              new Visitors(grid, assistant.visible),
            );
            motion.sync(workers ?? [], true, events);
            positions = motion.positions;
          }
          return true;
        }
        tower = maru(
          renderer,
          mat,
          (floor) => {
            visitDone = undefined;
            motion?.pair.stop();
            releaseKeys();
            view = 0;
            shiftX = shiftZ = 0;
            magnify = 1;
            feed?.open(topFloor - floor);
            document
              .querySelectorAll("nav button")
              .forEach((b, i) => b.classList.toggle("on", !i));
            populate(floor, true);
            return skyRoom?.ready;
          },
          () => paint(true),
          () => {
            stamp = performance.now();
            if (live && populate(current)) paint();
          },
          feed?.at,
        );
        document.title = live ? "Agents Quarter" : "Office Tower";
        if (live && feed) {
          pose(0);
          const openTower = async () => {
            if (!tower?.active || tower.busy) return;
            // Revisit the last floor, otherwise prefer an occupied project.
            let floor = current && feed.at(topFloor - current) ? current : 0;
            for (let i = projectFloors; !floor && i > 0; i--) {
              const tenant = feed.at(i);
              if (tenant && "lit" in tenant && tenant.lit) floor = topFloor - i;
            }
            await tower.visit(floor || (feed.at(projectFloors) ? topFloor - projectFloors : 1));
          };
          soundUpdate = controls(
            person,
            visitors,
            () => pose(0),
            zoomScene,
            async () => {
              if (!tower || tower.busy) return;
              if (tower.active && compactLayout()) await openTower();
              if (tower.active) return;
              if (skyRoom) {
                skyRoom.appearanceChanged();
                paint();
                return;
              }
              motion?.redraw();
              view = 6;
              if (motion)
                centerOn(
                  motion.pair.people[0].pos
                    .clone()
                    .lerp(
                      motion.pair.people[1].pos,
                      assistant.visible ? 0.5 : 0,
                    ),
                );
              magnify = 1.55;
              document
                .querySelectorAll("nav button")
                .forEach((b) => b.classList.remove("on"));
              paint();
            },
            (day) => {
              tower?.setDay(day);
              lightOffice(day);
              paint();
            },
            assistant,
          );
          const bar = document.querySelector(".tower-tools")!;
          bar.prepend(tower.motionButton);
          for (const inward of [true, false]) {
            const travel = document.createElement("button");
            travel.className = inward ? "tower-open" : "tower-close";
            travel.title = inward ? "Open tower" : "Close tower";
            travel.setAttribute("aria-label", travel.title);
            travel.append(icon(inward ? "enter" : "exit"));
            travel.onclick = () => inward ? openTower() : tower?.returnHome();
            bar.prepend(travel);
          }
          const menu = document.createElement("button");
          menu.append(icon("settings"), "Settings");
          const goTo = async (id: string, worker?: string) => {
            // Floors can move during the trip, so check and travel once more.
            for (
              let trip = 0;
              trip < 2 && (tower?.active || feed.current()?.id !== id);
              trip++
            ) {
              const floor = feed.locate(id);
              if (!floor) return;
              await tower?.visit(floor);
            }
            if (worker) feed.select(worker);
          };
          menu.onclick = async () => {
            const { openMenu } = await import("./tower/menu");
            openMenu(feed.client, goTo);
          };
          const classic = document.createElement("a");
          classic.href = "classic.html";
          classic.textContent = "Classic office";
          bar.querySelector(".tower-extras")!.append(menu, classic);
          bar.prepend(
            waitingList(feed.client, async (id, worker) => {
              await goTo(id, worker);
              visit(feed.occupants().findIndex((w) => w.id === worker));
            }),
          );
        }
      }
    }
    names.forEach((name, i) => {
      const b = document.createElement("button");
      b.textContent = name;
      document.querySelector("nav")!.append(b);
      b.onclick = () => {
        view = i;
        shiftX = shiftZ = 0;
        if (live && i === 8) {
          const pos = motion?.lounge();
          if (pos) centerOn(pos);
        }
        if (live && i === 6) {
          const pos = motion?.occupiedDesk();
          if (pos) {
            shiftX = pos.x - rooms[6][1];
            shiftZ = pos.z - rooms[6][2];
          }
        }
        magnify = live && i === 6 && compactLayout() ? agentZoom : 1;
        document
          .querySelectorAll("nav button")
          .forEach((el, j) => el.classList.toggle("on", j === i));
        document.querySelector("#labels")!.innerHTML = (
          office
            ? [
                live
                  ? "WASD or click to walk · Drag to pan · Scroll to zoom"
                  : "Drag to pan · Scroll to zoom",
              ]
            : i
              ? [name]
              : names.slice(1)
        )
          .map((n) => "<span>" + n + "</span>")
          .join("");
        paint();
      };
    });
    document
      .querySelector(office ? "nav button" : "nav button:last-child")!
      .dispatchEvent(new Event("click"));
    new ResizeObserver(resize).observe(main);
    resize();
    requestAnimationFrame(tick);
  })
  .catch((e) => {
    document.querySelector("#phase")!.textContent = "Loading failed";
    console.error(e);
  });
