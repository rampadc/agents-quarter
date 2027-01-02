// Bundle with esbuild --bundle --format=iife for an offline interactive study.
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import {
  mergeGeometries,
  mergeVertices,
} from "three/addons/utils/BufferGeometryUtils.js";

const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(19, 1, 0.1, 90);
const renderer = new T.WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);
scene.background = new T.Color(0xa08b80);
renderer.toneMapping = T.ACESFilmicToneMapping;
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0.46, 3.98, 2);
camera.position.set(8, 1.45, 31);
controls.update();
controls.saveState();
let seed = 52;
function random() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
function texture(w, h, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext("2d"), w, h);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}
function finish(color, options = {}) {
  return new T.MeshStandardMaterial({ color, ...options });
}
const grain = texture(512, 512, (ctx, w, h) => {
  ctx.fillStyle = "#c59a7d";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 2400; i++) {
    const x = random() * w;
    ctx.strokeStyle = random() < 0.5 ? "#43140326" : "#ffdfaf26";
    ctx.lineWidth = random() * 2;
    ctx.beginPath();
    for (let y = 0; y <= h; y += 8)
      ctx.lineTo(x + 4 * Math.sin(y * 0.01227 + x * 0.027) + random(), y);
    ctx.stroke();
  }
});
const walnut = finish(0x985539, {
  map: grain,
  bumpMap: grain,
  bumpScale: 0.014,
});
const dark = finish(0x351810),
  brass = finish(0xf7af53, { metalness: 0.32, roughness: 0.26 });
const sage = finish(0x849168),
  cream = finish(0xffdfaf);
const lamp = new T.MeshBasicMaterial({ color: 0xffdf99, toneMapped: false });
const glass = finish(0xabcada, {
  transparent: true,
  opacity: 0.13,
  depthWrite: false,
  side: T.DoubleSide,
});
function put(parent, geometry, material, x, y, z) {
  const obj = new T.Mesh(geometry, material);
  obj.position.set(x, y, z);
  parent.add(obj);
  return obj;
}
function box(parent, mat, x, y, z, w, h, d, r = 0) {
  return put(
    parent,
    r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d),
    mat,
    x,
    y,
    z,
  );
}
function ball(parent, mat, x, y, z, w, h, d) {
  const obj = put(parent, new T.SphereGeometry(1, 12, 8), mat, x, y, z);
  obj.scale.set(w, h, d);
  return obj;
}
function light(parent, x, y, z, power, range) {
  const obj = new T.PointLight(0xffb15d, power, range);
  obj.position.set(x, y, z);
  parent.add(obj);
}
const fill = new T.HemisphereLight(0xffe3cf, 0x996050, 1);
scene.add(fill);
const key = new T.DirectionalLight(0xffe1bc, 1.65);
key.position.set(4, 6, 6);
scene.add(key);
// All dimensions in metres. Every bay shares the same radial datum.
const radius = 13,
  half = 0.68,
  count = 11,
  step = (2 * half) / count;
function frame(angle, distance) {
  const group = new T.Group();
  group.position.set(
    Math.sin(angle) * distance,
    0,
    radius - Math.cos(angle) * distance,
  );
  group.rotation.y = -angle;
  scene.add(group);
  return group;
}
// Horizontal section in plan. The rail follows the same two cubic curves
// as the deck, including the return around each end of the reading area.
const ringX = 1.85,
  ringZ = 3.65,
  aperture = 2.79;
function profile(width, middle, shoulder, inset = 0) {
  const path = new T.Shape();
  const w = width - inset;
  path.moveTo(-w, -2.95);
  path.bezierCurveTo(
    -w,
    -shoulder + inset,
    -w + 1,
    -shoulder + inset,
    -w + 2,
    -shoulder + inset,
  );
  path.bezierCurveTo(
    -3.8,
    -shoulder + inset,
    -3.4,
    -middle + inset,
    0,
    -middle + inset,
  );
  path.bezierCurveTo(
    3.4,
    -middle + inset,
    3.8,
    -shoulder + inset,
    w - 2.65,
    -shoulder + inset,
  );
  path.bezierCurveTo(
    w - 1.18,
    -shoulder + inset,
    w,
    -shoulder + inset + 0.92,
    w,
    -2.95,
  );
  path.lineTo(w, -2.5);
  path.quadraticCurveTo(0, 3.35, -w, -2.5);
  path.closePath();
  return path;
}
function slab(dimensions, y, height, material, inset, bevel, hole = false) {
  const shape = profile(...dimensions, inset);
  if (hole) {
    const opening = new T.Path();
    opening.absarc(ringX, -ringZ, aperture, 0, 2 * Math.PI, true);
    shape.holes.push(opening);
  }
  const geo = new T.ExtrudeGeometry(shape, {
    depth: height,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 3,
    curveSegments: 36,
  });
  geo.rotateX(-Math.PI / 2);
  put(scene, geo, material, 0, y, 0);
}
const balcony = [7.67, 3.36, 5.25],
  roof = [8.03, 6.83, 6.97];
slab([8.14, 5.78, 5.95], -0.23, 0.19, walnut, 0, 0.035);
slab([8.14, 5.78, 5.95], -0.056, 0.018, brass, -0.018, 0.006);
for (const [dims, y, recess] of [
  [balcony, 3.18, false],
  [roof, 6.82, true],
]) {
  slab(dims, y, 0.37, walnut, 0, 0.036, recess);
  for (const offset of [-0.045, 0.38]) {
    slab(dims, y + offset, 0.032, walnut, -0.043, 0.012, recess);
    slab(dims, y + offset + 0.028, 0.012, brass, -0.052, 0.005, recess);
  }
  for (let i = -4; i <= 4; i++) {
    const group = frame(i * 0.15, 10.3);
    if (
      recess &&
      Math.hypot(group.position.x - ringX, group.position.z - ringZ) <
        aperture + 0.2
    )
      continue;
    ball(group, brass, 0, y - 0.064, 0, 0.13, 0.04, 0.13);
    ball(group, lamp, 0, y - 0.094, 0, 0.095, 0.018, 0.095);
    if (i % 2 === 0) light(group, 0, y - 0.43, 0.08, recess ? 2 : 3, 3.6);
  }
}
const rail = new T.CurvePath();
rail.curves = profile(...balcony, 0.1).curves.slice(0, 4);
function railPoint(t, y) {
  const p = rail.getPoint(t);
  return new T.Vector3(p.x, y, -p.y);
}
for (const y of [3.63, 4.58]) {
  const line = new T.CatmullRomCurve3(
    Array.from({ length: 101 }, (_, i) => railPoint(i / 100, y)),
  );
  put(
    scene,
    new T.TubeGeometry(line, 160, y > 4 ? 0.042 : 0.023, 10, false),
    brass,
    0,
    0,
    0,
  );
}
const panes = [];
for (let i = 0; i <= 160; i++) {
  const a = railPoint(i / 160, 3.64),
    b = railPoint(i / 160, 4.57);
  if (i % 10 === 0) box(scene, brass, a.x, 4.105, a.z, 0.034, 0.94, 0.034);
  if (i) {
    const c = railPoint((i - 1) / 160, 3.64),
      d = railPoint((i - 1) / 160, 4.57);
    panes.push(c, a, b, c, b, d);
  }
}
glass.side = T.DoubleSide;
const glazing = new T.BufferGeometry().setFromPoints(panes);
glazing.computeVertexNormals();
put(scene, glazing, glass, 0, 0, 0);
// Bake shelf occlusion, strip-light falloff and gilt tooling into reusable spines.
const books = [];
for (const color of [
  "#573024",
  "#91644a",
  "#444338",
  "#90452c",
  "#c09761",
  "#48504b",
  "#723922",
  "#46322c",
]) {
  const map = texture(64, 256, (ctx, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    for (const y of [18, 24, 190, 227]) {
      ctx.fillStyle = "#d7a15a";
      ctx.fillRect(3, y, 58, 2);
    }
    for (let y = 56; y < 105; y += 8) ctx.fillRect(12, y, 40 * random(), 2);
    const shade = ctx.createLinearGradient(0, 0, w, 0);
    for (const [x, c] of [
      [0, "#130902dc"],
      [0.19, "#ffe9bd30"],
      [0.6, "#15050300"],
      [1, "#100400bd"],
    ])
      shade.addColorStop(x, c);
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
  });
  const glow = texture(4, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#ffd184");
    g.addColorStop(0.24, "#a1440e");
    g.addColorStop(1, "#090200");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  books.push(finish(0xffffff, { map, emissive: 0xffcc89, emissiveMap: glow }));
}
for (let i = -5; i <= 5; i++) {
  const bay = frame(i * step, radius);
  box(bay, dark, 0, 3.5, -0.2, 1.65, 7, 0.16);
  box(bay, walnut, -0.8, 3.5, 0.16, 0.115, 7, 0.65);
  box(bay, walnut, 0, 0.5, 0.26, 1.58, 0.98, 0.88);
  box(bay, cream, 0, 1, 0.28, 1.6, 0.065, 0.97);
  for (const x of [-0.38, 0.38])
    box(bay, walnut, x, 0.51, 0.72, 0.72, 0.83, 0.06, 0.025);
  for (const base of [1.06, 3.66]) {
    if (base < 2 && Math.abs(i) <= 1) {
      box(bay, walnut, 0, 2, 0.04, 1.61, 2.2, 0.28);
      continue;
    }
    for (let row = 0; row < (base < 2 ? 4 : 6); row++) {
      const y = base + 0.535 * row;
      box(bay, walnut, 0, y, 0.13, 1.53, 0.052, 0.54);
      if (row === (base < 2 ? 3 : 5))
        box(bay, lamp, 0, y + 0.489, 0.33, 1.46, 0.013, 0.035);
      let x = -0.73;
      while (x < 0.65) {
        const w = 0.064 + random() * 0.069,
          h = 0.34 + random() * 0.118;
        box(
          bay,
          books[Math.floor(random() * books.length)],
          x + w / 2,
          y + 0.025 + h / 2,
          0.15 + random() * 0.034,
          w - 0.003,
          h,
          0.34,
        );
        x += w;
      }
    }
  }
}
function readingLamp(group, y) {
  box(group, brass, 0, y + 0.32, 0, 0.034, 0.64, 0.034);
  ball(group, brass, 0, y + 0.04, 0, 0.17, 0.045, 0.17);
  const shade = put(
    group,
    new T.SphereGeometry(0.25, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    lamp,
    0,
    y + 0.64,
    0,
  );
  shade.userData.round = true;
  light(group, 0, y + 0.4, 0.08, 2.8, 2.25);
}
for (const side of [-1, 1]) {
  const g = frame(0.37 * side, 10.92);
  box(g, walnut, 0, 3.9, 0, 0.66, 0.56, 0.58);
  readingLamp(g, 4.18);
  const plant = frame(0, 8);
  plant.position.x = side * 6.88;
  const leaves = [finish(0x68822b), finish(0x40591a), finish(0x9ba637)];
  for (let j = 0; j < 86; j++) {
    const t = random(),
      spread = 0.56 * (1 - t) + 0.07;
    const leaf = ball(
      plant,
      leaves[j % 3],
      (random() - 0.5) * spread * 2,
      4.69 - t * 1.95,
      random() * spread,
      0.105,
      0.2,
      0.06,
    );
    leaf.rotation.z = (random() - 0.5) * 1.7;
    leaf.rotation.x = random();
  }
}
for (const angle of [-0.49, -0.22, 0.1, 0.28, 0.48]) {
  const g = frame(angle, 11.4);
  box(g, sage, 0, 4.18, -0.23, 0.88, 0.91, 0.24, 0.09);
  box(g, sage, 0, 4, 0, 0.9, 0.21, 0.65, 0.09);
}
readingLamp(frame(0.085, 12.2), 1.04);
const globe = frame(-0.11, 12.15);
ball(globe, lamp, 0, 1.55, 0, 0.37, 0.37, 0.37).userData.round = true;
ball(globe, brass, 0, 1.12, 0, 0.32, 0.08, 0.32);
light(globe, 0, 1.54, 0.45, 4, 2);
for (let i = 0; i < 4; i++) {
  const ring = put(
    scene,
    new T.TorusGeometry(0.52, 0.018, 8, 64),
    brass,
    0,
    1.85,
    0.91,
  );
  ring.userData.round = true;
  ring.rotation.set(i * 0.65, i * 0.91, 0);
}
box(scene, brass, 0, 1.44, 0.91, 0.06, 0.85, 0.06);
box(scene, walnut, 0, 0.56, 0.91, 1, 1.12, 0.75, 0.06);
// The upper cap closes the well above the luminous brass channel.
put(
  scene,
  new T.CylinderGeometry(aperture + 0.04, aperture + 0.04, 0.065, 112),
  walnut,
  ringX,
  7.18,
  ringZ,
);
const lining = new T.CylinderGeometry(
  aperture - 0.03,
  aperture - 0.03,
  0.28,
  128,
  1,
  true,
);
lining.scale(-1, 1, 1);
const liner = brass.clone();
liner.side = T.DoubleSide;
put(scene, lining, liner, ringX, 6.99, ringZ);
for (const [r, y, tube, material] of [
  [2.79, 6.765, 0.047, brass],
  [2.68, 6.79, 0.049, lamp],
  [2.58, 6.83, 0.052, brass],
]) {
  const ring = put(
    scene,
    new T.TorusGeometry(r, tube, 10, 128),
    material,
    ringX,
    y,
    ringZ,
  );
  ring.rotation.x = Math.PI / 2;
}
for (let i = 0; i < 12; i++) {
  const angle = (i * Math.PI) / 6;
  box(
    scene,
    brass,
    ringX + 2.58 * Math.sin(angle),
    7,
    ringZ - 2.58 * Math.cos(angle),
    0.032,
    0.32,
    0.032,
  );
}
for (const side of [-1, 1]) {
  const g = frame(side * 0.32, 11.6);
  box(g, sage, 0, 0.65, 0.1, 1.55, 0.8, 0.22, 0.09);
  box(g, sage, 0, 0.43, 0.4, 1.55, 0.24, 0.68, 0.09);
  for (const x of [-0.69, 0.69]) {
    box(g, walnut, x, 0.17, 0.6, 0.08, 0.34, 0.08);
    box(g, sage, x, 0.65, 0.4, 0.19, 0.45, 0.7, 0.07);
  }
  box(g, cream, 0.26, 0.76, 0.35, 0.43, 0.38, 0.14, 0.065).rotation.z = -0.13;
}
// Full-height posts sit on the divisions between book bays.
for (const bay of [-4.5, -2.5, 1.5, 4.5]) {
  const post = frame(bay * step, 12.08);
  box(post, walnut, 0, 3.41, 0, 0.34, 6.82, 0.38, 0.035);
  for (const y of [0.13, 3.07, 3.71, 6.69]) {
    box(post, walnut, 0, y, 0, 0.45, 0.22, 0.46, 0.024);
    box(post, brass, 0, y + 0.083, 0, 0.46, 0.023, 0.47);
  }
}
// Batch static opaque surfaces by finish.
scene.updateMatrixWorld();
const batches = new Map();
scene.traverse((obj) => {
  if (!obj.isMesh || obj.material.transparent) return;
  const geo = obj.geometry.index
    ? obj.geometry.toNonIndexed()
    : obj.geometry.clone();
  geo.applyMatrix4(obj.matrixWorld);
  if (obj.userData.round)
    geo.userData.pivot = obj.getWorldPosition(new T.Vector3());
  if (!batches.has(obj.material)) batches.set(obj.material, []);
  batches.get(obj.material).push(geo);
  obj.visible = false;
});
const surfaces = [];
for (const [mat, parts] of batches)
  surfaces.push(put(scene, mergeGeometries(parts), mat, 0, 0, 0));
const timber = surfaces.find((obj) => obj.material === walnut);
window.gallerySource = () => ({
  surfaces: surfaces.map(({ geometry, material }) => ({
    wood: material === walnut,
    bulb: material === lamp,
    color: material.color.toArray(),
    vertices: Array.from(
      geometry.attributes.position.array,
      (n) => +n.toFixed(6),
    ),
  })),
  lights: scene
    .getObjectsByProperty("isPointLight", true)
    .map((light) => [
      ...light.getWorldPosition(new T.Vector3()).toArray(),
      light.intensity,
    ]),
});
const bake = window.galleryBake;
if (bake) {
  const uv = new Float32Array(
    Uint8Array.from(atob(bake.coords), (c) => c.charCodeAt(0)).buffer,
  );
  if (uv.length !== timber.geometry.attributes.position.count * 2)
    throw Error("Rebuild gallery bake");
  timber.geometry.setAttribute("uv1", new T.BufferAttribute(uv, 2));
  const manager = new T.LoadingManager();
  window.bakeReady = new Promise((resolve, reject) => {
    manager.onLoad = () => {
      render();
      resolve();
    };
    manager.onError = () => reject(new Error("Failed to load bake"));
  });
  const loader = new T.TextureLoader(manager);
  const lightMap = loader.load(bake.light, render);
  lightMap.channel = 1;
  lightMap.colorSpace = T.SRGBColorSpace;
  const veneer = loader.load(bake.grain, render);
  veneer.wrapS = veneer.wrapT = T.RepeatWrapping;
  veneer.colorSpace = T.SRGBColorSpace;
  veneer.anisotropy = 8;
  walnut.map = walnut.bumpMap = veneer;
  // Reduce low-frequency banding on the long extruded fascia.
  walnut.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      "diffuseColor.rgb *= mix(vec3(.55,.40,.30), texture2D(map,vMapUv).rgb,.32);",
    );
  };
  walnut.lightMap = lightMap;
  walnut.lightMapIntensity = 2.3;
  walnut.color.set(0xa45f39);
  walnut.roughness = 0.54;
  walnut.bumpScale = 0.0006;
  key.intensity = 0.68;
  brass.color.set(0xffc566);
}
function render() {
  renderer.render(scene, camera);
}
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  render();
}
controls.addEventListener("change", render);
window.onresize = resize;
function adjust() {
  fill.intensity = Number(document.querySelector("#fill").value);
  for (const mat of books)
    mat.emissiveIntensity = Number(document.querySelector("#spill").value);
  render();
}
document.oninput = adjust;
document.querySelector("button").onclick = () => controls.reset();
resize();
adjust();

// Carry the second UV set through glTF's emissive texture slot.
window.exportGallery = async () => {
  const asset = new T.Group();
  for (const part of scene.children) {
    if (!part.visible || !part.isMesh) continue;
    const material = part.material.clone();
    if (part === timber) {
      material.name = "Baked walnut";
      material.emissiveMap = walnut.lightMap;
      material.emissive.set(0xffffff);
    }
    // Preserve circular silhouettes when the tower compresses the floor plan.
    const pieces = batches.get(part.material);
    let geometry = part.geometry;
    if (pieces?.some((piece) => piece.userData.pivot)) {
      geometry = mergeGeometries(
        pieces.map((piece) => {
          const pivot = piece.userData.pivot;
          if (!pivot) return piece;
          const { x, y, z } = pivot;
          return piece
            .clone()
            .translate(-x, -y, -z)
            .scale(1.8, 1, 1.8)
            .translate(x, y, z);
        }),
      );
    }
    asset.add(new T.Mesh(mergeVertices(geometry), material));
  }
  const buffer = await new GLTFExporter().parseAsync(asset, { binary: true });
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.readAsDataURL(new Blob([buffer]));
  });
};
