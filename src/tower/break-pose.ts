import { MathUtils, Vector3 } from "three";
import type { BreakSpot } from "./visitors";

// Each gesture family occupies a separate range in the character pose cache.
export const teaFrame = 300,
  sofaFrame = 600;
const starts = { tea: teaFrame, library: 400, garden: 500, sofa: sofaFrame };
// A small reaction after a sip, page turn, pour or swipe, spaced across seats.
export function enjoyment(kind: BreakSpot["kind"], clock: number, seat: number) {
  const start = { tea: 26, library: 46, garden: 44, sofa: 40 }[kind];
  const cycle = kind === "tea" ? 192 : 216;
  const elapsed = (clock + seat * 17 + cycle - start) % cycle;
  return elapsed < 24 ? elapsed / 24 : undefined;
}
export function breakFrame(
  kind: BreakSpot["kind"],
  clock: number,
  seat: number,
  sit: number,
) {
  const offset = clock + seat * 17;
  if (kind === "sofa") return sofaFrame + sit + (sit === 13 ? offset % 72 : 0);
  return starts[kind] + (offset % (kind === "tea" ? 48 : 72));
}

export function breakPose(frame: number) {
  const seated = frame >= sofaFrame;
  const sit = seated ? Math.min(13, frame - sofaFrame) : 0;
  const time = (frame % 100) - sit;
  const ease = (a: number, b: number) => MathUtils.smoothstep(time, a, b);
  const wave = Math.sin((time * Math.PI) / 36);
  const pulse = (a: number, b: number, c: number, d: number) =>
    ease(a, b) - ease(c, d);
  const tea = frame < 400,
    reading = frame >= 400 && frame < 500;
  const watering = frame >= 500 && !seated;
  const sip = tea ? pulse(9, 19, 26, 37) : 0;
  const cup = new Vector3(
    0.26 - 0.2 * sip,
    1.13 + 0.4 * sip,
    -0.38 + 0.105 * sip,
  );
  const page = ease(33, 48);
  const pour = pulse(10, 23, 43, 57);
  const browse = pulse(2, 12, 51, 66);
  const swipe = pulse(15, 20, 21, 26) + pulse(32, 37, 38, 44);
  const phone = new Vector3(0.12, 0.79 + 0.32 * browse, -0.37 - 0.08 * browse);
  const book = new Vector3(0, 1.27 + 0.018 * wave, -0.47);
  const can = new Vector3(0.26, 1.02 + 0.12 * pour, -0.36 - 0.13 * pour);
  const right = reading
    ? book
        .clone()
        .add(
          new Vector3(
            0.22 - 0.37 * pulse(28, 48, 49, 60),
            -0.075 + 0.135 * pulse(28, 35, 48, 60),
            0.075 + 0.13 * Math.sin(Math.PI * page),
          ),
        )
    : watering
      ? can.clone().add(new Vector3(0, 0.1, 0.09))
      : seated
        ? phone.clone().add(new Vector3(0.065, -0.05 + 0.08 * swipe, 0.03))
        : cup.clone().add(new Vector3(0.068, -0.018, 0.01));
  return {
    seated,
    sit,
    sip,
    cup,
    reading,
    watering,
    page,
    pour,
    phone,
    book,
    can,
    right,
    time,
    browse,
    tilt: tea
      ? 0.055 - 0.14 * sip
      : reading
        ? 0.32 + 0.04 * wave
        : watering
          ? 0.16 + 0.19 * pour
          : 0.03 + 0.31 * browse,
    lean: watering ? 0.18 * pour : reading ? 0.07 : seated ? 0.055 * browse : 0,
    turn: tea
      ? Math.sin((time * Math.PI) / 24) * 0.32 * (1 - sip)
      : reading
        ? 0.16 * Math.sin((time * Math.PI) / 12)
        : watering
          ? -0.23
          : 0.43 * wave * (1 - browse) - 0.15 * browse,
  };
}
