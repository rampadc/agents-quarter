import { MathUtils, Vector3 } from "three";

// Frame families are cached separately from chair work and board gestures.
export const teaFrame = 300,
  sofaFrame = 400;
export function breakPose(frame: number) {
  const seated = frame >= sofaFrame;
  const time = seated ? frame - sofaFrame : frame - teaFrame;
  const sit = seated ? Math.min(13, time) : 0;
  const sip = seated
    ? 0
    : MathUtils.smoothstep(time, 9, 19) - MathUtils.smoothstep(time, 26, 37);
  const cup = new Vector3(
    0.26 - 0.2 * sip,
    1.13 + 0.4 * sip,
    -0.38 + 0.105 * sip,
  );
  return {
    seated,
    sit,
    sip,
    cup,
    turn: Math.sin((time * Math.PI) / 24) * 0.32,
  };
}
