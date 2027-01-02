import * as T from "three";
import type { OfficeWorker } from "../game/client";
export const choices = {
  gender: ["Neutral", "Man", "Woman"],
  outfit: [
    "Suit",
    "Long coat",
    "Turtleneck",
    "Dress",
    "Blazer",
    "Cardigan",
    "Knit vest",
    "Boxy shirt",
  ],
  hair: ["Crop", "Waves", "Bob", "Bun", "Ponytail", "Long"],
  fabric: ["Navy", "Persimmon", "Pine", "Plum", "Oat", "Ink", "Slate", "Rose"],
  shade: ["Black", "Espresso", "Chestnut", "Honey", "Silver"],
  skin: ["Porcelain", "Peach", "Sand", "Amber", "Copper", "Umber"],
};
export type Look = Record<keyof typeof choices, number>;
const swatches = (s: string) => s.split(" ").map((c) => new T.Color("#" + c));
const fabric = swatches(
    "303b50 a56140 566656 624552 c9b79d 353436 748796 b78b85",
  ),
  hair = swatches("241e27 402c29 754132 b67b44 999195"),
  skin = swatches("ffdbbf ffc694 ecb482 cf905f a4694c 724539");
export function workerLook(w: OfficeWorker): Look {
  const n =
    w.appearance?.seed ??
    Array.from(w.id).reduce((v, c) => (v * 31 + c.charCodeAt(0)) >>> 0, 0);
  const gender = n % 2 ? 1 : 2;
  return {
    gender,
    // The server already uses seed % 5 for skin. Mix separate bits for clothing.
    outfit: (Math.imul(n, 2654435761) >>> 12) % choices.outfit.length,
    hair: (gender === 1 ? [0, 1, 0, 1, 3] : [2, 3, 4, 5, 1])[
      Math.floor(n / 2) % 5
    ],
    fabric: (w.appearance?.clothing ?? n) % 8,
    shade: (w.appearance?.hair ?? n) % 5,
    skin: (w.appearance?.skin ?? n) % 6,
  };
}
export function loadVisitors(): Look[] {
  const defaults = [
    { gender: 0, outfit: 1, hair: 1, fabric: 1, shade: 0, skin: 1 },
    { gender: 0, outfit: 5, hair: 0, fabric: 2, shade: 1, skin: 2 },
  ];
  try {
    const saved = JSON.parse(localStorage.getItem("tower.visitors") ?? "null");
    for (const [i, look] of defaults.entries())
      for (const k of Object.keys(choices) as (keyof Look)[]) {
        const v = saved?.[i]?.[k];
        if (Number.isInteger(v) && choices[k][v]) look[k] = v;
      }
  } catch {}
  return defaults;
}
const shades: Record<string, number> = {
  "82916a": 1,
  "94a279": 1.1,
  a1ab76: 1.35,
  "67754e": 0.68,
  "727d50": 0.87,
  adb481: 1.24,
  a2a878: 1.16,
  "65724e": 0.7,
};
const locks: Record<string, number> = {
  "382629": 1,
  "402c2b": 1.1,
  "482f2d": 1.24,
  "69433a": 1.8,
  "412c29": 1,
  "68463b": 1.7,
};
// Copy each pose relative to the rig so the two visitors can turn independently.
export function avatarModel(person: T.Group) {
  const group = new T.Group();
  const parts: {
    source: T.Mesh;
    model: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
    style: ReturnType<typeof styling>;
  }[] = [];
  person.traverse(source => {
    if (!(source instanceof T.Mesh)) return;
    const model = new T.Mesh(source.geometry, source.material.clone());
    model.matrixAutoUpdate = false;
    group.add(model);
    parts.push({ source, model, style: styling(source) });
  });
  const inverse = new T.Matrix4();
  return {
    group,
    apply(look: Look, sit = 0) {
      person.updateWorldMatrix(true, true);
      inverse.copy(person.matrixWorld).invert();
      for (const { source, model, style } of parts) {
        const color = style(look, sit, model.matrix.multiplyMatrices(inverse, source.matrixWorld));
        model.visible = !!color;
        if (color) model.material.color.copy(color);
        model.matrixWorldNeedsUpdate = true;
      }
    },
    dispose() {
      group.removeFromParent();
      for (const { model } of parts) model.material.dispose();
    },
  };
}

export function styling(mesh: T.Mesh) {
  const original = (mesh.material as T.MeshStandardMaterial).color;
  const hex = original.getHexString(),
    tag = mesh.userData.style;
  const color = new T.Color();
  return (look: Look, sit: number, m: T.Matrix4, attention = false) => {
    const { gender, hair: h, outfit: o } = look;
    if (tag === "knit" && o !== 5 && o !== 6) return null;
    if (tag === "cardigan" && o !== 5) return null;
    if (tag === "shirt" && o < 5) return null;
    if (tag === "shirtfront" && o !== 7) return null;
    if (tag === "trousers") {
      m.scale(new T.Vector3(o === 3 ? 1 : 1.22, 1, o === 3 ? 1 : 1.32));
      return o === 0
        ? color.copy(fabric[look.fabric]).multiplyScalar(0.76)
        : color.set(
            look.fabric === 5 || look.fabric === 2 ? "#ac9d88" : "#393940",
          );
    }
    if (tag === "sleeve") {
      m.scale(new T.Vector3(1.14, 1, 1.14));
      if (o === 6) return color.set("#f3eee3");
    }
    if (o === 6 && hex === "82916a" && !tag) return color.set("#f3eee3");
    const tailored = o === 0 || o === 1 || o === 4;
    if (
      (tag === "tail" && h !== 4) ||
      (tag === "fringe" && h < 2) ||
      (tag === "lapel" && !tailored) ||
      (tag === "earring" && gender !== 2) ||
      (tag === "tie" && o !== 0) ||
      (tag === "neck" && o !== 2) ||
      (tag === "belt" && o !== 3) ||
      (tag === "hem" && o !== 3) ||
      (tag === "coat" && o !== 1) ||
      (tag === "jaw" && gender !== 1) ||
      (tag === "shoulder" && gender !== 1) ||
      (tag?.startsWith("hair") && tag !== "hair" + h)
    )
      return null;
    if (tag === "hem" || tag === "coat") {
      const length = o === 1 ? 0.63 : 0.47;
      const a = sit * 1.5;
      const origin = mesh.position;
      const shape = new T.Matrix4()
        .makeRotationX(a)
        .scale(new T.Vector3(1, length * (1 - 0.31 * sit), 1 - 0.32 * sit));
      m.multiply(
        new T.Matrix4().makeTranslation(-origin.x, -origin.y, -origin.z),
      )
        .multiply(shape)
        .multiply(
          new T.Matrix4().makeTranslation(origin.x, origin.y, origin.z),
        );
    }
    if (tag === "torso")
      m.scale(new T.Vector3(gender === 1 ? 1.11 : 1.04, 1, 1.01));
    if (hex === "543835")
      return color.set(o === 7 || o === 5 ? "#ebe2d3" : "#302a29");
    if (shades[hex])
      return color
        .copy(attention ? color.set("#d69236") : fabric[look.fabric])
        .multiplyScalar(shades[hex]);
    if (locks[hex])
      return color.copy(hair[look.shade]).multiplyScalar(locks[hex]);
    if (
      hex === "ffca98" ||
      hex === "ffbd89" ||
      hex === "d98967" ||
      hex === "ee9a73"
    )
      return color
        .copy(skin[look.skin])
        .multiplyScalar(hex === "ffca98" ? 1 : hex === "ffbd89" ? 0.95 : 0.72);
    return original;
  };
}
