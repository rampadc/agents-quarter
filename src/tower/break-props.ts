import { Color, Matrix4, Vector3, type InstancedMesh } from "three";
import { breakPose } from "./break-pose";

// The same local anchors drive the wrists and the paper props. One dynamic
// batch holds the coloured pieces for all break areas.
export function drawBreakProps(
  mesh: InstancedMesh,
  root: Matrix4,
  frame: number,
) {
  const pose = breakPose(frame);
  const matrix = new Matrix4();
  const colour = new Color();
  function piece(
    parent: Matrix4,
    paint: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tilt = 0,
  ) {
    matrix
      .makeRotationX(tilt)
      .scale(new Vector3(w, h, d))
      .setPosition(x, y, z)
      .premultiply(parent);
    mesh.setMatrixAt(mesh.count, matrix);
    mesh.setColorAt(mesh.count++, colour.set(paint));
  }
  if (pose.reading) {
    const spine = new Matrix4()
      .makeRotationX(-0.72)
      .setPosition(pose.book)
      .premultiply(root);
    for (const side of [-1, 1]) {
      const half = spine
        .clone()
        .multiply(new Matrix4().makeRotationY(-side * 0.27));
      piece(half, "#995035", side * 0.125, 0, 0, 0.25, 0.32, 0.025);
      piece(half, "#ffe9bb", side * 0.121, 0, 0.026, 0.232, 0.288, 0.036);
      for (let line = 0; line < 4; line++)
        piece(
          half,
          "#987757",
          side * 0.12,
          0.08 - line * 0.045,
          0.045,
          0.155,
          0.009,
          0.003,
        );
    }
    // Swing a single leaf around the binding.
    const leaf = spine.multiply(
      new Matrix4().makeRotationY(-0.27 - pose.page * (Math.PI - 0.54)),
    );
    piece(
      leaf,
      "#fff1cf",
      0.115,
      0,
      0.048 * Math.cos(Math.PI * pose.page),
      0.229,
      0.285,
      0.006,
    );
  } else if (pose.watering) {
    const jug = new Matrix4()
      .makeRotationX(-0.59 * pose.pour)
      .setPosition(pose.can)
      .premultiply(root);
    piece(jug, "#518e83", 0, 0, 0, 0.2, 0.19, 0.23);
    piece(jug, "#82b5a5", 0, 0.093, 0, 0.218, 0.025, 0.25);
    piece(jug, "#d6a760", 0, 0.17, 0.04, 0.035, 0.03, 0.18);
    for (const end of [-1, 1])
      piece(jug, "#d6a760", 0, 0.13, 0.04 + end * 0.075, 0.028, 0.1, 0.028);
    piece(jug, "#518e83", 0, 0.055, -0.245, 0.052, 0.055, 0.31, 0.42);
    piece(jug, "#ebbd77", 0, 0.12, -0.39, 0.079, 0.061, 0.056, 0.42);
    const tip = new Vector3(0, 0.12, -0.41).applyMatrix4(jug);
    if (pose.pour > 0.82)
      for (let i = 0; i < 5; i++) {
        const t = ((pose.time + 2 * i) % 10) / 10;
        piece(
          new Matrix4().setPosition(tip),
          "#a3d9ed",
          t * 0.09,
          -0.06 * t - 0.63 * t * t,
          0,
          0.024,
          0.053,
          0.024,
        );
      }
  } else if (pose.seated && pose.sit === 13 && pose.browse > 0) {
    const device = new Matrix4()
      .makeRotationX(-1.43 + pose.browse * 0.95)
      .setPosition(pose.phone)
      .premultiply(root);
    piece(device, "#283347", 0, 0, 0, 0.14, 0.235, 0.025);
    piece(device, "#bad7ce", 0, 0, 0.014, 0.125, 0.2, 0.006);
    piece(device, "#ddaa61", 0.032, 0.078, -0.016, 0.033, 0.033, 0.01);
    for (let i = 0; i < 3; i++)
      piece(
        device,
        "#456271",
        0,
        ((i * 0.05 + pose.time * 0.003) % 0.15) - 0.075,
        0.018,
        0.082,
        0.013,
        0.003,
      );
  }
}
