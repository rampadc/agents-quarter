import { Matrix4, Vector3, MathUtils } from "three";
import { chairFrames } from "./shift";

// Hold the standing pose for the handoff, then the seated pose for the lid.
// The same path runs backwards on departure, including interrupted arrivals.
export function chairPose(q: number) {
  return q <= 48 ? q : Math.min(72, Math.max(48, q - 14));
}

export type LaptopPose = ReturnType<typeof laptopPose>;
export function laptopPose(q: number, frame: number, person: Matrix4) {
  const ease = (a: number, b: number) => MathUtils.smoothstep(q, a, b);
  const transfer = ease(48, 62);
  const lift = Math.sin(Math.PI * transfer);
  const swing = frame < 0 ? Math.sin(((-frame - 1) * Math.PI) / 4) : 0;
  // On a sofa the closed laptop rotates down onto the thighs.
  const lap =
    q === 0 && frame >= 48 && frame <= 61
      ? MathUtils.smoothstep(frame, 48, 61)
      : 0;
  const tilt = (-Math.PI / 2) * (1 - ease(49, 59)) * (1 - lap);
  const center = new Vector3(
    -0.086 * (1 - lap),
    1.175 + 0.035 * Math.abs(swing) - 0.49 * lap,
    -0.241 + 0.012 * swing - 0.043 * lap,
  );
  // Origin is the centre of the keyboard base. Walking stays body-relative.
  const base = new Matrix4().makeRotationX(tilt).setPosition(center);
  if (q >= 48) {
    center.applyMatrix4(person).lerp(new Vector3(0, 0.887, 0.31), transfer);
    center.y += 0.094 * lift;
    base.setPosition(center).premultiply(person.clone().invert());
  }
  const hinge = new Vector3(0, 0.048, -0.175);
  const lid = new Matrix4()
    .makeRotationX((Math.PI / 2) * (1 - ease(90, 101)))
    .setPosition(hinge);
  const release = ease(62, 68);
  const reach = ease(78, 89) - ease(101, chairFrames);
  const rim = new Vector3(0.12, 0.368, 0.024)
    .applyMatrix4(lid)
    .applyMatrix4(base);
  const brace = new Vector3(-0.22, 0.068, 0.15).applyMatrix4(base);
  function grip(side: number) {
    const palm = new Vector3(side * 0.287, 0.042, 0.065);
    if (side < 0) palm.lerp(new Vector3(-0.084, 0.1, -0.153), 1 - ease(43, 53));
    if (lap) palm.lerp(new Vector3(side * 0.17, 0.09, 0.055), lap);
    palm.applyMatrix4(base);
    const hold = (side < 0 ? 1 : ease(41, 48)) * (1 - release);
    return {
      target: reach ? (side > 0 ? rim : brace) : palm,
      weight: hold + reach,
      pitch: reach ? (side > 0 ? -0.4 * ease(90, 101) : 0) : -tilt * 0.86,
    };
  }
  return {
    base,
    lid,
    grip,
    lean: 0.17 * ease(50, 62) * (1 - ease(62, 70)) + 0.16 * reach,
  };
}
