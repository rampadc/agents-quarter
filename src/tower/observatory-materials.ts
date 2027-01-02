import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export function painted(size: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  draw(canvas.getContext("2d")!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

export function roomMaterials() {
  const walnut = 0x78402b, wood = 0xb66f40, gold = 0xe8ad58;
  const sage = 0x74826a, dark = 0x352528;
  const lamp = new T.MeshBasicMaterial({ color: 0xffd98e });
  const materials = new Map<number, T.Material>();
  const geometries = new Map<string, T.BufferGeometry>();
  let seed = 621;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const weave = painted(256, ctx => {
    ctx.fillStyle = "#e8e2db";
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 2) {
      for (let x = 0; x < 256; x += 2) {
        ctx.fillStyle = random() > .45 ? "#ffffff91" : "#31283348";
        ctx.fillRect(x + y % 4 / 2, y, 1, 2);
      }
    }
  });
  const timber = painted(512, ctx => {
    ctx.fillStyle = "#f7e0cc";
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 750; i++) {
      const x = random() * 512;
      ctx.lineWidth = .6 + random() * 3;
      ctx.strokeStyle = i % 3 ? "#6833221b" : "#fffbeca8";
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + 8, 130, x - 12, 360, x, 512);
      ctx.stroke();
    }
  });
  weave.wrapS = weave.wrapT = T.RepeatWrapping;
  weave.repeat.set(3, 2);
  function mesh(parent: T.Group, geometry: T.BufferGeometry, color: number | T.Material, x: number, y: number, z: number) {
    let material = typeof color === "number" ? materials.get(color) : color;
    if (!material && typeof color === "number") {
      const metal = color === gold;
      const fabric = color === sage || color === 0x98a48b || color === 0xb45736 || color === 0x807a69;
      const grain = color === walnut || color === wood;
      const map = fabric ? weave : grain ? timber : null;
      material = new T.MeshStandardMaterial({
        color, map, bumpMap: map, bumpScale: fabric ? .003 : .006,
        metalness: metal ? .68 : 0,
        roughness: metal ? .24 : fabric ? .96 : grain ? .48 : .67,
      });
      materials.set(color, material);
    }
    const result = new T.Mesh(geometry, material);
    result.position.set(x, y, z);
    result.castShadow = result.receiveShadow = material instanceof T.MeshStandardMaterial;
    parent.add(result);
    return result;
  }
  function box(parent: T.Group, x: number, y: number, z: number, w: number, h: number, d: number, color: number | T.Material, bevel = 0) {
    const key = [w, h, d, bevel].join("/");
    let geometry = geometries.get(key);
    if (!geometry) {
      geometry = bevel ? new RoundedBoxGeometry(w, h, d, 2, bevel) : new T.BoxGeometry(w, h, d);
      geometries.set(key, geometry);
    }
    return mesh(parent, geometry, color, x, y, z);
  }
  function cylinder(parent: T.Group, y: number, r: number, h: number, material: number | T.Material) {
    return mesh(parent, new T.CylinderGeometry(r, r, h, r > 1 ? 96 : 32), material, 0, y, 0);
  }
  function ring(parent: T.Group, y: number, r: number, t: number, material: number | T.Material) {
    const model = mesh(parent, new T.TorusGeometry(r, t, 8, 128), material, 0, y, 0);
    model.rotation.x = -Math.PI / 2;
    return model;
  }
  return { walnut, wood, gold, sage, dark, lamp, timber, random, mesh, box, cylinder, ring };
}
