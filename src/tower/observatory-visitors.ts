import * as T from "three";
import { sofa } from "./observatory-room";
import { avatarModel, type Look } from "./wardrobe";

export type VisitorRig = {
  person: T.Group;
  pose: (frame: number, march?: number) => void;
  looks: Look[];
  assistant: { visible: boolean };
};

export function observatoryVisitors(scene: T.Scene, rig: VisitorRig) {
  const models = [-sofa.seatX, sofa.seatX].map((offset, index) => {
    const model = avatarModel(rig.person);
    model.group.position.set(sofa.x + offset, sofa.cushion - .489, sofa.z + sofa.seatZ);
    model.group.rotation.y = index ? -.32 : -.14;
    model.group.traverse(part => {
      if (part instanceof T.Mesh) part.castShadow = true;
    });
    scene.add(model.group);
    return model;
  });

  function update() {
    rig.pose(61);
    models.forEach(({ group, apply }, index) => {
      group.visible = index === 0 || rig.assistant.visible;
      if (group.visible) apply(rig.looks[index], 1);
    });
  }
  update();
  return {
    update,
    dispose() {
      models.forEach(model => model.dispose());
    },
  };
}
