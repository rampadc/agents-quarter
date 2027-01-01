import { icon } from "./tower/icons";
import { topFloor } from "./tower/commons";
import * as T from "three";
import { projects } from "./tower/building";
import "./maru.css";
const pi = Math.PI,
  pitch = 4.45;
const walnut = "#5c4940";
const yOf = (f: number) => (f - 1) * pitch;
function randomSequence() {
  let n = 1979;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}
function skyline(day = false) {
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = 1280;
  const g = c.getContext("2d")!,
    random = randomSequence();
  const sky = g.createLinearGradient(0, 0, 0, 1280);
  sky.addColorStop(0, day ? "#639cd0" : "#112338");
  sky.addColorStop(0.37, day ? "#badfed" : "#54717c");
  sky.addColorStop(0.52, day ? "#ffe8c4" : "#c19076");
  sky.addColorStop(1, day ? "#91b4c0" : "#1c3542");
  g.fillStyle = sky;
  g.fillRect(0, 0, 2048, 1280);
  const moon = g.createRadialGradient(432, 319, 27, 432, 319, 187);
  moon.addColorStop(0, day ? "#fffbdfb5" : "#ffe4a74c");
  moon.addColorStop(1, "#ffeab500");
  g.fillStyle = moon;
  g.fillRect(210, 80, 440, 480);
  g.fillStyle = day ? "#fff9dc" : "#ffe8bc";
  g.beginPath();
  g.arc(432, 319, 51, 0, 2 * pi);
  g.fill();
  for (let j = 0; j < 3; j++) {
    g.fillStyle = (
      day
        ? ["#afc4c9", "#8fadb6", "#78979c"]
        : ["#596775", "#405365", "#2a4658"]
    )[j];
    g.beginPath();
    g.moveTo(0, 1280);
    for (let x = 0; x <= 2048; x += 5)
      g.lineTo(
        x,
        570 +
          j * 64 +
          Math.sin(x * 0.009 + j) * 52 +
          Math.sin(x * 0.025 + j) * 17 +
          Math.sin(x * 0.004 + j) * 62 +
          random() * 5,
      );
    g.lineTo(2048, 1280);
    g.fill();
  }
  for (let j = 0; j < 5; j++) {
    for (let x = -20; x < 2048;) {
      const w = 18 + random() * (46 + j * 16),
        top = 720 + j * 125 - random() * (150 + j * 48);
      g.fillStyle = (
        day
          ? ["#9db6c2", "#829fae", "#76919f", "#637f91", "#526e81"]
          : ["#455567", "#334959", "#243c4d", "#172f3e", "#112836"]
      )[j];
      g.fillRect(x, top, w, 1280 - top);
      if (random() < 0.62) g.fillRect(x + w * 0.23, top - 12, w * 0.56, 13);
      for (let i = x + 6; i < x + w - 6; i += 7 + j * 2)
        for (let y = top + 9; y < 1250; y += 11 + j * 3) {
          if (random() < 0.72) continue;
          g.fillStyle =
            random() > 0.51 ? (day ? "#f5faff" : "#ffd695") : "#acd3d7";
          g.globalAlpha = 0.12 + random() * 0.52;
          g.fillRect(i, y, 3 + j * 0.6, 4 + j * 0.75);
          g.globalAlpha = 1;
        }
      x += w + random() * 7;
    }
  }
  for (let i = 0; i < 170000; i++) {
    g.fillStyle = random() < 0.5 ? "#ffd79f0d" : "#040d1a1c";
    g.fillRect(random() * 2048, random() * 1280, random() * 4, 2);
  }
  const fade = g.createLinearGradient(0, 0, 0, 1280);
  fade.addColorStop(0, day ? "#ffffff09" : "#06192b14");
  fade.addColorStop(0.4, "#06192b0c");
  fade.addColorStop(1, day ? "#4568784d" : "#051421cc");
  g.fillStyle = fade;
  g.fillRect(0, 0, 2048, 1280);
  return c;
}
// One continuous reflection on each elevation, clipped to unlit curtain-wall panes.
function reflections(side: number, live: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 1536;
  const c = canvas.getContext("2d")!,
    random = randomSequence();
  const bright = side === 0 || side === 3;
  const grad = c.createLinearGradient(0, 0, 0, 1536);
  for (const [j, color] of (bright
    ? ["#57839e", "#8aaebc", live ? "#94acb8" : "#e1bf9d", "#40627a", "#1c3d54"]
    : ["#2a506b", "#537589", "#72909d", "#26465c", "#0c253c"]
  ).entries())
    grad.addColorStop([0, 0.29, 0.43, 0.55, 1][j], color);
  c.fillStyle = grad;
  c.fillRect(0, 0, 512, 1536);
  c.fillStyle = bright ? "#476277" : "#2b4859";
  c.beginPath();
  c.moveTo(0, 1536);
  for (let j = 0; j < 513; j += 4)
    c.lineTo(
      j,
      721 +
        48 * Math.sin(j / 94 + side) +
        18 * Math.sin(j / 36) +
        random() * 10,
    );
  c.lineTo(512, 1536);
  c.fill();
  for (let j = 0; j < 2; j++)
    for (let x = -24; x < 512;) {
      const w = 28 + random() * 78,
        y = 824 + 260 * j + random() * 310;
      c.fillStyle = j ? "#142d45" : bright ? "#35566c" : "#1c3d54";
      c.fillRect(x, y, w, 1536 - y);
      c.fillRect(x + 6, y - 15, w * 0.7, 20);
      for (let k = x + 8; k < x + w - 5; k += 10)
        for (let m = y + 12; m < 1536; m += 16)
          if (random() > 0.56) {
            c.fillStyle = random() > 0.75 ? "#ffd68980" : "#b6d5e657";
            c.fillRect(k, m, 4, 7);
          }
      x += w + random() * 18;
    }
  c.fillStyle = "#daeff328";
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(345, 0);
  c.lineTo(0, 760);
  c.fill();
  for (let k = 0; k < 16; k++) {
    c.fillStyle = k % 3 === 0 ? "#091e3936" : "#adc6dd14";
    c.fillRect(k * 32, 0, 32, 1536);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return new T.MeshBasicMaterial({ map, side: T.DoubleSide });
}
function lettering() {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 96;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#173046";
  c.fillRect(0, 0, 768, 96);
  c.fillStyle = "#eef8ff";
  c.font = "500 54px system-ui";
  c.textAlign = "center";
  c.fillText("A G E N T S   T O W E R", 384, 68);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return new T.MeshBasicMaterial({ map });
}

function exterior(material: (color: string) => T.Material, live: boolean) {
  const city = new T.Scene(),
    random = randomSequence();
  const skyLight = new T.HemisphereLight(0xfff3e4, 0x9ab3ca, 1.44);
  city.add(skyLight);
  const lastLight = new T.DirectionalLight(0xffce9c, 2.04);
  lastLight.position.set(-5, 7, 2);
  city.add(lastLight);
  const cube = new T.BoxGeometry(),
    ball = new T.IcosahedronGeometry(0.5, 1),
    post = new T.CylinderGeometry(0.5, 0.5, 1, 12);
  const lights = new Map<number, T.InstancedMesh>();
  const windows = new T.MeshBasicMaterial();
  const glow = new T.MeshBasicMaterial(),
    obj = new T.Object3D();
  const glassFaces = [0, 1, 2, 3].map((side) => reflections(side, live)),
    nameplate = lettering();
  const levels = Array.from({ length: 21 }, (_, i) => {
    const floor = new T.Group();
    city.add(floor);
    floor.position.y = i * pitch;
    const f = i + 1,
      project = projects.find((p) => p.floor === f),
      terrace = !!project;
    const groups = new Map<
      T.BufferGeometry | T.MeshBasicMaterial,
      { m: T.Matrix4; c: T.Color }[]
    >();
    let angle = 0;
    function part(
      color: string,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      geo: T.BufferGeometry | T.MeshBasicMaterial = cube,
      tilt = 0,
    ) {
      const co = Math.cos(angle),
        si = Math.sin(angle);
      obj.position.set(x * co + z * si, y, z * co - x * si);
      obj.rotation.set(0, angle, tilt, "YXZ");
      obj.scale.set(w, h, d);
      obj.updateMatrix();
      if (!groups.has(geo)) groups.set(geo, []);
      groups.get(geo)!.push({ m: obj.matrix.clone(), c: new T.Color(color) });
    }
    function tree(x: number, y: number, z: number, h: number) {
      part(
        walnut,
        x,
        y + h * 0.33,
        z,
        0.075 * h,
        h * 0.66,
        0.079 * h,
        post,
        0.09,
      );
      for (let j = 0; j < 7; j++) {
        const r = h * (0.24 - j * 0.025);
        part(
          ["#426254", "#68834e", "#97a357", "#526e48"][j % 4],
          x + r * Math.sin(j * 2.4),
          y + h * (0.47 + j * 0.076),
          z + r * Math.cos(j * 2.4),
          h * 0.5,
          h * 0.275,
          h * 0.47,
          ball,
        );
      }
    }
    function band(color: string, y: number, w: number, h: number) {
      part(color, 0, y, 0, w, h, w);
    }
    if (f === 21) {
      // Recessed mechanical penthouse framed by a floating aluminium parapet.
      band("#728998", 0, 32, 0.45);
      band("#90a5ab", 0.26, 31.55, 0.18);
      band("#516c7e", 1.47, 16.4, 2.37);
      band("#b1c2ca", 2.72, 16.5, 0.2);
      for (let j = -1; j <= 1; j++)
        for (const k of [-1, 1]) {
          part("#394d5a", j * 4.6, 2.92, k * 4.48, 3.67, 0.25, 4);
          part("#70838a", j * 4.6, 3.09, k * 4.48, 3.14, 0.11, 3.14, post);
        }
      for (let s = 0; s < 4; s++) {
        angle = (s * pi) / 2;
        part("#172d40", 0, 1.46, 15.68, 31.7, 2.68, 0.32);
        part("#9ab0bf", 0, 3.34, 15.63, 32, 0.24, 0.73);
        part("#effaff", 0, 3.13, 15.85, 31.94, 0.102, 0.36, glow);
        for (let j = -19; j <= 19; j++)
          part("#99afbf", j * 0.811, 1.66, 15.99, 0.116, 3.22, 0.49);
        part("#304d54", 0, 0.51, 11.78, 23.3, 0.33, 4);
        for (let k = -2; k <= 2; k++)
          tree(k * 4.55, 0.62, 12.2, 1.75 + random() * 1.75);
      }
      angle = 0;
      for (const x of [-15.7, 15.7])
        for (const z of [-15.7, 15.7])
          part("#ff7855", x, 3.56, z, 0.24, 0.21, 0.24, glow);
    } else {
      const radius = terrace ? 12.89 : f === 1 ? 12 : 15.66;
      band("#172d40", 2.16, radius * 2 - 0.08, 4.31);
      band("#344e62", 0.034, 32, 0.29);
      if (f === 1) {
        band("#293d4e", -1.17, 46, 1.42);
        band("#b0b9bf", -0.44, 45.91, 0.22);
        band("#888f94", -0.24, 45.5, 0.21);
      } else if (terrace) {
        band("#b4c5cd", 0.137, 32.52, 0.26);
        band("#71858e", 0.28, 32.22, 0.047);
      }
      for (let side = 0; side < 4; side++) {
        angle = (side * pi) / 2;
        const light = side === 0 || side === 3;
        const glassPts: number[] = [],
          uv: number[] = [],
          indices: number[] = [];
        for (let j = 0; j < 16; j++) {
          const width = radius / 8,
            x = (j - 7.5) * width;
          // Live floors keep the reflective glass underneath one switchable
          // batch of illuminated panes, silhouettes and ceiling lights.
          const bright = !live && (terrace || f === 1 || random() < 0.084);
          if (live && f > 1) {
            const warm = ["#f1cda0", "#ffd99f", "#dda574", "#ebbd8b"];
            part(
              warm[(j + side + f) % 4],
              x,
              2.22,
              radius + 0.056,
              width - 0.04,
              4.104,
              0.012,
              windows,
            );
            part(
              "#816750",
              x,
              0.78,
              radius + 0.11,
              width - 0.05,
              1.04,
              0.04,
              windows,
            );
            if (j % 3 === 1)
              part(
                "#455058",
                x,
                1.45,
                radius + 0.15,
                width * 0.51,
                0.69,
                0.09,
                windows,
              );
            part(
              "#fff2c7",
              x,
              3.68,
              radius + 0.17,
              width * 0.71,
              0.086,
              0.12,
              windows,
            );
          }
          if (bright) {
            const c =
              terrace || f === 1
                ? ["#f1cda0", "#ffd99f", "#dda574"][j % 3]
                : random() < 0.6
                  ? "#cca987"
                  : "#a6c6cf";
            part(c, x, 2.22, radius, width - 0.022, 4.104, 0.09, glow);
          } else {
            const start = glassPts.length / 3;
            for (const [u, v] of [
              [0, 0],
              [1, 0],
              [0, 1],
              [1, 1],
            ]) {
              glassPts.push(
                x + (u - 0.5) * width,
                0.081 + 4.32 * v,
                radius + 0.048,
              );
              const offset = 0.009 * Math.sin(j * 2 + side);
              uv.push((j + u) / 16, (i + v) / 20 + offset);
            }
            indices.push(
              start,
              start + 1,
              start + 2,
              start + 1,
              start + 3,
              start + 2,
            );
          }
          part(
            "#2b4759",
            x - width * 0.5,
            2.18,
            radius + 0.068,
            0.058,
            4.45,
            0.097,
          );
          if (bright) {
            part(
              terrace ? "#946f52" : "#526478",
              x,
              0.71,
              radius + 0.06,
              width - 0.05,
              0.97,
              0.077,
            );
            if (j % 3 === 1)
              part("#455058", x, 1.45, radius + 0.15, width * 0.51, 0.69, 0.09);
            part(
              "#fff2c7",
              x,
              3.68,
              radius + 0.17,
              width * 0.71,
              0.086,
              0.12,
              glow,
            );
          } else {
            part(
              light ? "#4b6a7f" : "#2b485e",
              x,
              0.294,
              radius + 0.074,
              width - 0.05,
              0.286,
              0.081,
              glow,
            );
            if ((j + f) % 7 < 2)
              part(
                "#7895a8",
                x,
                3.6,
                radius + 0.1,
                width * 0.74,
                0.064,
                0.096,
                glow,
              );
          }
        }
        if (indices.length) {
          const geometry = new T.BufferGeometry();
          geometry.setAttribute(
            "position",
            new T.Float32BufferAttribute(glassPts, 3),
          );
          geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
          geometry.setIndex(indices);
          const reflection = new T.Mesh(geometry, glassFaces[side]);
          reflection.rotation.y = angle;
          floor.add(reflection);
        }
        part("#293f52", 0, 4.27, radius + 0.121, radius * 2, 0.22, 0.16);
        part("#839caa", 0, 4.412, radius + 0.124, radius * 2, 0.06, 0.18);
        for (const x of [-15.85, -9.844, 9.844, 15.85]) {
          part("#51667a", x, 2.22, 15.81, 0.35, 4.45, 0.36);
          part("#c2d1da", x, 2.225, 16.06, 0.227, 4.45, 0.19);
        }
        if (terrace) {
          part(
            live ? "#607786" : "#fce6bf",
            0,
            0.068,
            16.306,
            32.42,
            0.095,
            0.066,
            glow,
          );
          part("#93b0bc", 0, 1.456, 16.047, 32, 0.062, 0.111);
          for (let j = -10; j <= 10; j++)
            part("#547789", j * 1.547, 0.89, 16.04, 0.055, 1.14, 0.077);
          for (const x of [-12.8, -5.9, 6.6, 12.6]) {
            part("#344a53", x, 0.622, 14.74, 4.99, 0.586, 1.39);
            tree(x, 0.91, 14.67, 2.62);
            tree(x + 1.32, 0.91, 14.68, 1.62);
            tree(x - 1.4, 0.91, 14.68, 1.31);
          }
        } else if (f > 1) {
          for (let j = -7; j <= 7; j++) {
            const x = j * 1.957;
            const depth =
              0.26 +
              0.43 * (0.5 + 0.5 * Math.cos(j * 0.71 + i * 0.33 + side * pi));
            part("#9cb1bf", x, 2.222, 15.77 + depth * 0.5, 0.127, 4.445, depth);
            part(
              light ? "#e8f1f5" : "#a3becf",
              x,
              2.223,
              15.78 + depth,
              0.077,
              4.445,
              0.043,
              glow,
            );
          }
        } else {
          const sign = new T.Mesh(new T.PlaneGeometry(8.1, 1.012), nameplate);
          sign.position
            .set(0, 3.82, 19.91)
            .applyAxisAngle(new T.Vector3(0, 1, 0), angle);
          sign.rotation.y = angle;
          floor.add(sign);
          part("#304657", 0, 3.86, 16, 15.8, 0.52, 7.72);
          for (let k = -3; k <= 3; k++) {
            part(
              live ? "#283f51" : "#ffd198",
              k * 1.48,
              1.98,
              14.1,
              1.39,
              3.56,
              0.08,
              glow,
            );
            part("#6e899b", k * 1.48, 1.66, 14.23, 1.36, 2.36, 0.06);
            part("#daf1ef", k * 1.48 - 0.65, 1.63, 14.28, 0.041, 2.48, 0.04);
          }

          part("#e2eff1", 0, 3.661, 16, 15.72, 0.077, 7.64);
          part(
            live ? "#627888" : "#fff0cd",
            0,
            3.59,
            19.68,
            15.59,
            0.087,
            0.087,
            glow,
          );
          for (const s of [-1, 1]) {
            part("#bbc4c5", s * 6.67, 1.83, 18, 0.4, 3.64, 0.4, post);
            part("#485d67", s * 13, 0.267, 18, 9, 0.6, 4.3);
            tree(s * 11.9, 0.57, 18, 5.47);
            tree(s * 15.76, 0.57, 18, 3.26);
            for (let j = 0; j < 3; j++)
              part("#eae7d2", s * (7.7 + j * 3), 0.37, 21, 0.18, 1, 0.18, glow);
          }
          for (let j = 0; j < 5; j++)
            part(
              "#abb6bd",
              0,
              0.19 - j * 0.091,
              17 + j * 0.972,
              12,
              0.28,
              1.17,
            );
        }
      }
    }
    for (const [shape, items] of groups) {
      const m = new T.InstancedMesh(
        shape instanceof T.MeshBasicMaterial ? cube : shape,
        shape instanceof T.MeshBasicMaterial ? shape : material("#ffffff"),
        items.length,
      );
      items.forEach(({ m: matrix, c }, j) => {
        m.setMatrixAt(j, matrix);
        m.setColorAt(j, c);
      });
      if (shape === windows) {
        m.visible = false;
        lights.set(f, m);
      }
      floor.add(m);
    }
    return floor;
  });
  return {
    city,
    levels,
    lights,
    illuminate(day: boolean) {
      skyLight.intensity = day ? 2.15 : 1.44;
      lastLight.color.setHex(day ? 0xfff4dc : 0xffce9c);
      lastLight.intensity = day ? 2.8 : 2.04;
      for (const face of glassFaces) face.color.setScalar(day ? 1.46 : 1);
    },
  };
}
export function maru(
  renderer: T.WebGLRenderer,
  material: (c: string) => T.Material,
  enter: (floor: number) => void,

  finish: () => void,
  ready: () => void,
  tenants?: (
    i: number,
  ) => { name: string; task: string; lit?: boolean } | undefined,
) {
  const root = document.createElement("section");
  root.id = "maru";
  const { city, levels, lights, illuminate } = exterior(material, !!tenants);
  const bg = skyline(),
    tex = new T.CanvasTexture(bg);
  tex.colorSpace = T.SRGBColorSpace;
  city.background = tex;
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.05, 450);
  const canvas = renderer.domElement;
  const stage = canvas.parentElement!;
  root.innerHTML =
    '<div class="signature"><small>CITY CENTRE</small><h1>Office Tower</h1></div><div class="directory"></div><div class="views"><button title="Rotate left">↶</button><button>Plaza</button><button class="on">Tower</button><button>Roof</button><button title="Rotate right">↷</button></div>';
  if (tenants) {
    root.querySelector("h1")!.textContent = "Agents Quarter";
    root.querySelector(".views")!.remove();
  }
  stage.append(root);
  const back = document.createElement("button");
  back.textContent = "‹ Tower";
  document.querySelector("footer")!.prepend(back);
  let outside = true;
  let active = true,
    angle = 0.675,
    zoom = 1,
    focus = 47,
    selected = 12,
    busy = false,
    action = 0;
  const listings = tenants
    ? Array.from({ length: topFloor }, (_, i) => ({
        ...projects[i % 3],
        floor: topFloor - i,
      }))
    : projects;
  const directory = root.querySelector<HTMLElement>(".directory")!;
  const search = document.createElement("input");
  const panel = document.createElement("div");
  const none = document.createElement("p");
  none.textContent = "No matching projects";
  if (tenants) {
    directory.classList.add("live");
    const projectsButton = document.createElement("button");
    projectsButton.className = "projects-toggle";
    projectsButton.textContent = "Projects";
    projectsButton.setAttribute("aria-expanded", "false");
    projectsButton.onclick = () => {
      const open = directory.classList.toggle("expanded");
      projectsButton.setAttribute("aria-expanded", String(open));
    };
    directory.before(projectsButton);
    panel.addEventListener("click", () => {
      directory.classList.remove("expanded");
      projectsButton.setAttribute("aria-expanded", "false");
    });
    search.type = "search";
    search.placeholder = "Find a project";
    search.setAttribute("aria-label", "Find a project");
    directory.append(search, panel, none);
    search.oninput = () => updateDirectory();
  }
  const cards = listings.map((p) => {
    const b = document.createElement("button");
    b.innerHTML =
      "<i>" +
      String(p.floor).padStart(2, "0") +
      "F</i><div>" +
      p.name +
      "<em>" +
      p.task +
      "</em></div><strong>›</strong>";
    b.style.setProperty("--tag", p.color);
    b.onclick = () => open(p.floor);
    if (tenants) {
      const marker = document.createElement("div");
      marker.className = "floorMarker";
      marker.textContent = p.floor + "F";
      marker.hidden = true;
      root.append(marker);
      b.onmouseenter = () => {
        if (!busy) {
          marker.style.top = b.style.top;
          marker.hidden = false;
        }
      };
      b.onmouseleave = () => {
        marker.hidden = true;
      };
      panel.append(b);
    } else directory.append(b);
    return b;
  });
  const controls = root.querySelectorAll<HTMLButtonElement>(".views button");
  const ease = (t: number) => t * t * (3 - 2 * t);
  function animate(ms: number, callback: (u: number) => void, done = () => {}) {
    const id = ++action,
      start = performance.now();
    function next(now: number) {
      if (id !== action) return;
      const t = matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 1
        : T.MathUtils.clamp((now - start) / ms, 0, 1);
      callback(ease(t));
      draw();
      if (t < 1) requestAnimationFrame(next);
      else done();
    }
    requestAnimationFrame(next);
  }
  function syncLights() {
    let changed = false;
    for (const [floor, mesh] of lights) {
      const lit = tenants?.(topFloor - floor)?.lit === true;
      if (mesh.visible !== lit) {
        mesh.visible = lit;
        changed = true;
      }
    }
    return changed;
  }
  function draw() {
    if (!active || busy) return;
    const w = canvas.width,
      h = canvas.height,
      ratio = w / h;
    const tilt = 0.335 - (focus < 35 ? 0.065 * (zoom - 1) : 0),
      y = focus,
      extent = Math.max(58, 36 / ratio) / zoom,
      a = angle;
    camera.position.set(
      180 * Math.cos(tilt) * Math.sin(a),
      y + 180 * Math.sin(tilt),
      180 * Math.cos(tilt) * Math.cos(a),
    );
    camera.lookAt(0, y, 0);
    camera.top = extent;
    camera.bottom = -extent;
    camera.left = -extent * ratio;
    camera.right = extent * ratio;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    tex.repeat.set(Math.min(1, ratio / 1.6), Math.min(1, 1.6 / ratio));
    tex.offset.set((1 - tex.repeat.x) * 0.5, (1 - tex.repeat.y) * 0.5);
    renderer.setViewport(0, 0, w, h);
    renderer.setScissorTest(false);
    syncLights();
    renderer.render(city, camera);
    dirty = true;
    if (zoom === 1 && !busy) {
      clearTimeout(cacheTimer);
      cacheTimer = setTimeout(() => {
        if (active && !busy && zoom === 1) capture();
      }, 100);
    }

    updateDirectory();
  }
  function updateDirectory() {
    const w = canvas.width,
      h = canvas.height;
    const cardX = w * 0.5 + Math.min(w * 0.27, h * 0.316 * zoom);
    cards.forEach((b, i) => {
      const position = new T.Vector3(0, yOf(listings[i].floor) + 2, 0).project(
        camera,
      );
      b.style.top = (0.5 - position.y / 2) * 100 + "%";
      b.style.left = (cardX / w) * 100 + "%";
      const tenant = tenants?.(i);
      if (tenant) {
        b.querySelector("div")!.firstChild!.textContent = tenant.name;
        b.querySelector("em")!.textContent = tenant.task;
      }
      if (tenants && !tenant) {
        b.querySelector("div")!.firstChild!.textContent = "";
        b.querySelector("em")!.textContent = "";
      }
      b.hidden =
        zoom > 1.15 ||
        busy ||
        (!!tenants &&
          (!tenant ||
            !tenant.name
              .toLowerCase()
              .includes(search.value.trim().toLowerCase())));
    });
    if (tenants) {
      directory.hidden =
        zoom > 1.15 || busy || !cards.some((_, i) => tenants(i));
      none.hidden = cards.some((b) => !b.hidden);
    }
  }
  function setSky(value: boolean) {
    active = value;
    document.body.classList.toggle("sky", value);
    root.hidden = !value;
  }
  // Cache the settled elevation once, before the click. Split it along the
  // projected terrace edge so the compositor can move each half independently.
  const cover = document.createElement("div");
  cover.hidden = true;
  cover.className = "cutaway";
  const panels = [0, 1].map(() => {
    const pane = document.createElement("canvas");
    cover.append(pane);
    return pane;
  });
  stage.append(cover);
  let dirty = true,
    cacheTimer: ReturnType<typeof setTimeout>;
  function capture() {
    if (!dirty) return;
    for (const pane of panels) {
      pane.width = canvas.width;
      pane.height = canvas.height;
      pane.getContext("2d")!.drawImage(canvas, 0, 0);
    }
    dirty = false;
  }
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let animateTravel = !reducedMotion.matches;
  let override = false;
  const motionButton = document.createElement("button");
  motionButton.className = "motion-toggle";
  function showMotion() {
    motionButton.replaceChildren(icon(animateTravel ? "motion" : "still"));
    motionButton.title = animateTravel ? "Disable tower animation" : "Enable tower animation";
    motionButton.setAttribute("aria-label", motionButton.title);
    motionButton.setAttribute("aria-pressed", String(animateTravel));
  }
  try {
    const saved = localStorage.getItem("tower.animateTravel");
    if (saved === "true" || saved === "false") {
      override = true;
      animateTravel = saved === "true";
    }
  } catch { /* Follow the device until the visitor chooses. */ }
  showMotion();
  reducedMotion.addEventListener("change", () => {
    if (!override) {
      animateTravel = !reducedMotion.matches;
      showMotion();
    }
  });
  motionButton.onclick = () => {
    override = true;
    animateTravel = !animateTravel;
    showMotion();
    try { localStorage.setItem("tower.animateTravel", String(animateTravel)); }
    catch { /* Keep the session preference. */ }
  };
  async function travel(inward: boolean) {
    // Refresh the skyline behind the cutaway, then restore the office frame
    // that shrinks away in front of it during the return animation.
    const refreshed = !inward && (dirty || syncLights());
    if (refreshed) {
      setSky(true);
      draw();
      capture();
      finish();
    }
    busy = true;
    ++action;
    root.classList.add("moving");
    root
      .querySelectorAll<HTMLElement>(".floorMarker")
      .forEach((el) => (el.hidden = true));
    if (inward) capture();
    const mid = new T.Vector3(0, yOf(selected) + 2, 0).project(camera);
    const center = 50 - mid.y * 50;
    const corners = [
      [-16, -16],
      [-16, 16],
      [16, -16],
      [16, 16],
    ].map(([x, z]) => new T.Vector3(x, yOf(selected) + 2, z).project(camera));
    const near = corners.sort((a, b) => a.z - b.z)[0];
    const edge = [
      corners.reduce((a, b) => (a.x < b.x ? a : b)),
      near,
      corners.reduce((a, b) => (a.x > b.x ? a : b)),
    ].map((p) => [(1 + p.x) * 50, (1 - p.y) * 50]);
    const line = edge.map(([x, y]) => x + "% " + y + "%").join(",");
    const reduced = !animateTravel;
    cover.hidden = refreshed;
    if (!inward) setSky(true);
    const options: KeyframeAnimationOptions = {
      duration: reduced ? 1 : (inward ? 1200 : 1000) *
        (matchMedia("(pointer: coarse)").matches ? 1.35 : 1),
      fill: "both",
      direction: inward ? "normal" : "reverse",
      easing: "cubic-bezier(.46,.02,.24,1)",
    };
    const nextFrame = () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    if (inward) {
      // Hold the intact skyline until the first office frame is ready on the GPU.
      panels.forEach((p) => (p.style.clipPath = ""));
      cover.dataset.loading = "Opening " + selected + "F";
      await nextFrame();
      await nextFrame();
      enter(selected);
      finish();
    }
    if (inward || refreshed) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (fence) {
        gl.flush();
        while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED)
          await nextFrame();
        gl.deleteSync(fence);
      }
      delete cover.dataset.loading;
      await nextFrame();
    }
    cover.hidden = false;
    outside = !inward;
    const moves = panels.map((panel, i) => {
      panel.style.clipPath =
        "polygon(0 " +
        (i ? "100%" : "0%") +
        ",0 " +
        edge[0][1] +
        "%," +
        line +
        ",100% " +
        edge[2][1] +
        "%,100% " +
        (i ? "100%" : "0%") +
        ")";
      panel.style.transformOrigin = "50% " + center + "%";
      const dir = i ? 1 : -1;
      return panel.animate(
        [
          { transform: "translateY(0%) scale(1)", opacity: 1 },
          {
            offset: 0.32,
            transform:
              "translateY(" +
              ((50 - center) * 0.71 + dir * 2) +
              "%) scale(1.19)",
            opacity: 1,
          },
          {
            offset: 0.78,
            transform:
              "translateY(" + (50 - center + dir * 41) + "%) scale(1.6)",
            opacity: 0.9,
          },
          {
            transform:
              "translateY(" + (50 - center + dir * 73) + "%) scale(1.83)",
            opacity: 0,
          },
        ],
        options,
      );
    });
    moves.push(
      canvas.animate(
        [
          { transform: "scale(.37)", opacity: 0 },
          { offset: 0.26, transform: "scale(.48)", opacity: 0 },
          { offset: 0.72, transform: "scale(.9)", opacity: 1 },
          { transform: "scale(1)", opacity: 1 },
        ],
        options,
      ),
    );
    await Promise.all(moves.map((m) => m.finished));
    busy = false;
    if (inward) setSky(false);
    else draw();
    for (const m of moves) m.cancel();
    cover.hidden = true;
    root.classList.remove("moving");
    if (inward) ready();
    else document.body.classList.remove("shared-floor");
  }
  function open(f: number) {
    if (busy || (tenants && !tenants(listings.findIndex((p) => p.floor === f))))
      return;
    selected = f;
    levels.forEach((g) => g.scale.setScalar(1));
    void travel(true);
  }
  function returnHome() {
    if (!active && !busy) void travel(false);
  }
  back.onclick = returnHome;
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.querySelector("dialog[open]"))
      returnHome();
  });
  controls.forEach(
    (b, i) =>
      (b.onclick = () => {
        if (busy) return;
        const from = angle,
          z = zoom,
          y = focus;
        if (i === 0 || i === 4) {
          animate(590, (u) => (angle = from + (((i ? 1 : -1) * pi) / 2) * u));
        } else {
          controls.forEach((button, j) =>
            button.classList.toggle("on", i === j),
          );
          if (tenants && i === 1) {
            controls.forEach((b, j) => b.classList.toggle("on", j === 2));
            zoom = 1;
            focus = 47;
            draw();
            open(1);
            return;
          }
          animate(760, (t) => {
            zoom = z + ([0, 2.68, 1, 2.91][i] - z) * t;
            focus = y + ([0, 8, 47, 85.5][i] - y) * t;
          });
        }
      }),
  );
  canvas.addEventListener("click", (e) => {
    if (!active || busy || zoom > 1.15) return;
    const r = canvas.getBoundingClientRect();
    const pointer = new T.Vector2(
      (2 * (e.clientX - r.left)) / r.width - 1,
      1 - (2 * (e.clientY - r.top)) / r.height,
    );
    const ray = new T.Raycaster();
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects(levels, true)[0];
    if (!hit) return;
    const f = levels.indexOf(hit.object.parent as T.Group) + 1;
    const nearest = listings.find(
      (p) => Math.abs(p.floor - f) <= (tenants ? 0 : 1),
    );
    if (nearest) open(nearest.floor);
  });
  setSky(true);
  return {
    draw,
    get outside() {
      return outside;
    },
    setDay(day: boolean) {
      tex.image = day ? skyline(true) : bg;
      tex.needsUpdate = true;
      illuminate(day);
      dirty = true;
    },
    motionButton,
    returnHome,
    async visit(floor: number) {
      if (busy) return;
      if (!active) await travel(false);
      zoom = 1;
      focus = 47;
      draw();
      selected = floor;
      await travel(true);
    },
    changeZoom(factor: number) {
      if (!active || busy) return;
      ++action;
      zoom = T.MathUtils.clamp(zoom * factor, 0.7, 3.5);
      if (zoom <= 1) focus = 47;
      draw();
    },
    updateDirectory() {
      if (syncLights()) draw();
      else updateDirectory();
    },
    get busy() {
      return busy;
    },
    get active() {
      return active;
    },
  };
}
