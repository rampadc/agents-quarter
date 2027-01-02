import * as T from "three";

export const scope = { x: 6.12, z: -1.95 };
export const stool = { x: 7.12, z: -1.08 };

export function telescopeRug(model: T.Group) {
  model.scale.set(2.25,1,2.25);
  model.traverse(part => {
    if (!(part instanceof T.Mesh)) return;
    part.material.color.set(part.material.name === "Shag" ? 0x999381 : 0xb59b79);
  });
  return model;
}

export function telescopeHead(model: T.Group) {
  const brass = new T.MeshStandardMaterial({ color: 0xe8ad58, metalness: .68, roughness: .28 });
  const enamel = new T.MeshStandardMaterial({ color: 0xffe5ae, roughness: .42 });
  const head = new T.Group();
  head.add(model);
  model.scale.setScalar(2.08);
  model.traverse(part => {
    if (!(part instanceof T.Mesh)) return;
    const material = part.material;
    if (["Chrome","Steel","Aluminium","Paint_Black","Paint_White"].includes(material.name)) {
      material.color.copy(brass.color);
      material.metalness = brass.metalness;
      material.roughness = brass.roughness;
    }
    if (material.name === "Tube_White") material.color.copy(enamel.color);
  });

  // Align the finder with the refractor's optical axis. Its brackets run
  // down the local -Z axis into the main tube.
  const finder = new T.Group();
  finder.position.set(.38,2.84,.19);
  finder.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(.16,.34,-.93).normalize());
  head.add(finder);
  const barrel = new T.Mesh(new T.CylinderGeometry(.065,.065,.86,24), enamel);
  finder.add(barrel);
  for (const y of [-.39,-.14,.33]) {
    const collar = new T.Mesh(new T.CylinderGeometry(.085,.085,.1,24), brass);
    collar.position.y = y;
    finder.add(collar);
  }
  for (const y of [-.14,.33]) {
    const bracket = new T.Mesh(new T.BoxGeometry(.065,.09,.25), brass);
    bracket.position.set(0,y,-.16);
    finder.add(bracket);
  }
  const eyepiece = new T.Mesh(new T.CylinderGeometry(.047,.047,.12,24),
    new T.MeshStandardMaterial({ color: 0x352528 }));
  eyepiece.position.y = -.48;
  finder.add(eyepiece);
  finder.traverse(part => { part.castShadow = true; });
  return head;
}
