import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export function disposeSceneObjects(...roots: T.Object3D[]) {
  const resources = new Set<T.Material | T.Texture | T.BufferGeometry>();
  for (const root of roots) root.traverse(object => {
    if (object instanceof T.InstancedMesh) object.dispose();
    if (object instanceof T.Mesh || object instanceof T.Line || object instanceof T.Sprite) {
      if (!(object instanceof T.Sprite)) resources.add(object.geometry);
      const material = object.material;
      if (material.map) resources.add(material.map);
      if (material.lightMap) resources.add(material.lightMap);
      if (material.emissiveMap) resources.add(material.emissiveMap);
      if (material.bumpMap) resources.add(material.bumpMap);
      if (material.normalMap) resources.add(material.normalMap);
      resources.add(material);
    }
  });
  resources.forEach(resource => resource.dispose());
}

export function furnitureLoader(room: T.Group, manager: T.LoadingManager) {
  const loader = new GLTFLoader(manager);
  return function furnish(name: string, place: (model: T.Group) => void, fallback?: () => void) {
    loader.load(`/workstation/${name}.glb`, ({ scene: model }) => {
      if (!room.parent) {
        disposeSceneObjects(model);
        return;
      }
      model.traverse(part => {
        if (part instanceof T.Mesh) part.castShadow = part.receiveShadow = true;
      });
      place(model);
    }, undefined, () => {
      if (!room.parent) return;
      fallback?.();
    });
  };
}

export const galleryPlacement = { radius: 10.45, center: -96, degreesPerMeter: 7.45, depthScale: .64 };

export function wrapGallery(geometry: T.BufferGeometry) {
  const position = geometry.getAttribute("position");
  const indices = geometry.getIndex();
  // The studio asset includes its own display base and roof. The tower supplies both.
  const keep: number[] = [];
  for (let i = 0; i < (indices?.count ?? position.count); i += 3) {
    const a = indices?.getX(i) ?? i;
    const b = indices?.getX(i + 1) ?? i + 1;
    const c = indices?.getX(i + 2) ?? i + 2;
    const low = Math.min(position.getY(a), position.getY(b), position.getY(c));
    const high = Math.max(position.getY(a), position.getY(b), position.getY(c));
    if (high >= .001 && low <= 6.68) keep.push(a, b, c);
  }
  geometry.setIndex(keep);
  const { radius, center, degreesPerMeter, depthScale } = galleryPlacement;
  for (let i = 0; i < position.count; i++) {
    const angle = T.MathUtils.degToRad(center + position.getX(i) * degreesPerMeter);
    const r = radius - position.getZ(i) * depthScale;
    position.setXYZ(i, r * Math.sin(angle), position.getY(i) * .99, -r * Math.cos(angle));
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

export const library = { x: -7.7, z: -3.65, angle: .85, width: 4.4, galleryFloor: 3.45 };

export const foreground = { x: 2.59, z: 6.45, width: 2.36, depth: 1.42, angle: .12 };

export function sofaPillows(couch: T.Group, furnish: ReturnType<typeof furnitureLoader>) {
  function tint(model: T.Group, color: number) {
    model.traverse(part => {
      if (!(part instanceof T.Mesh)) return;
      const fabric = part.material;
      fabric.color.set(color);
      if (fabric.map) {
        fabric.bumpMap = fabric.map;
        fabric.bumpScale = .005;
        fabric.map = null;
      }
    });
  }
  furnish("square-throw-pillow", model => {
    model.scale.setScalar(1.35);
    model.position.set(-1.31,.5,-.15);
    model.rotation.set(-.17,-.36,-.23);
    tint(model, 0xb94d29);
    couch.add(model);
  });
  furnish("round-bolster-pillow", model => {
    // Turn the bolster on end and shorten it into a round cushion.
    model.scale.set(.65,2.55,2.55);
    model.position.set(-1.53,.49,-.18);
    model.rotation.y = 1.38;
    tint(model, 0xffe6c5);
    couch.add(model);
  });
}

export function coffeeTable(model: T.Group) {
  model.rotation.y = Math.PI;
  model.scale.set(foreground.width / 1.212, 1.82, foreground.depth / .632);
  model.traverse(part => {
    if (!(part instanceof T.Mesh)) return;
    const material = part.material;
    if (material.name === "Book_A") material.color.set(0x667964);
    if (material.name === "Book_C") material.color.set(0x334d42);
    if (material.name === "Ceramic_Sage") {
      material.color.set(0x91b6a6);
      // Slide the vase toward the books to leave room for the lamp base.
      part.position.x = .14;
      part.position.z = -.05;
    }
  });
  return model;
}

// The third lower bay is reserved for the armillary display.
export function bookcases(shelf: T.Group, model: T.Group) {
  model.traverse(part => {
    if (!(part instanceof T.Mesh)) return;
    const cases = new T.InstancedMesh(part.geometry, part.material, 7);
    cases.castShadow = cases.receiveShadow = true;
    const transform = new T.Matrix4();
    for (let i = 0; i < cases.count; i++) {
      const bay = i < 2 ? i : i + 1;
      const column = bay % 4;
      transform.makeScale(1.13, bay < 4 ? 1.4 : 1.55, 1.35);
      transform.setPosition((column - 1.5) * 1.1, bay < 4 ? .12 : library.galleryFloor, 0);
      cases.setMatrixAt(i, transform);
      if (part.material.name.startsWith("Book_")) {
        cases.setColorAt(i, new T.Color().setHSL((i * .23) % 1, .3, .77));
      }
    }
    shelf.add(cases);
  });
}
