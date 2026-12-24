export type Point = [number, number];
export const size = 0.64;
export const entrance: Point = [163, 561];
export function actor(
  x: number,
  y: number,
  pose: string,
  flip: boolean,
  status: string,
  bend = 0,
) {
  return { x, y, pose, flip, status, bend };
}
const ramp = (n: number) => Math.max(0, Math.min(1, n));
const mix = (a: number, b: number, f: number) => a + (b - a) * ramp(f);
export const desk = [606, 831] as const;
// The back edge of the chair is 22 px behind the seat. The reaching hand
// stays on it for the entire pull, before the worker steps around the side.
export function deskCycle(time: number) {
  const t = time % 33;
  const pull =
    ramp((t - 3) / 1.2) -
    ramp((t - 6.4) / 0.8) +
    ramp((t - 14) / 0.85) -
    ramp((t - 18) / 1.15);
  const chair: Point = [desk[0] + pull * 55, desk[1] + pull * 22];
  const [x, y] = chair;
  const at = (a: ReturnType<typeof actor>) => ({ chair, worker: a });
  const approach = (n: number) =>
    at(
      actor(
        mix(766, 664, n * n),
        mix(716, 831, n),
        "walk",
        t < 10,
        t < 10 ? "Walking to desk" : "Leaving desk",
      ),
    );
  const around = (n: number) =>
    at(
      actor(
        mix(719, 647, n),
        853 + Math.sin(Math.PI * n) * 33,
        "walk",
        t < 10,
        "Moving around chair",
      ),
    );
  if (t < 3) return approach(t / 3);
  if (t < 4.2 || (t >= 18 && t < 19.15))
    return at(
      actor(
        x + 58,
        y,
        "pull",
        true,
        t < 10 ? "Pulling chair" : "Tucking chair in",
      ),
    );
  if (t < 5.5) return around((t - 4.2) / 1.3);
  if (t < 6.4 || (t >= 14.85 && t < 15.75)) {
    const f = t < 10 ? (t - 5.5) / 0.9 : (15.75 - t) / 0.9;
    return at(
      actor(
        x - 14 * (1 - f),
        y,
        "lower",
        true,
        t < 10 ? "Sitting down" : "Standing up",
        f,
      ),
    );
  }
  if (t < 14.85)
    return at(
      actor(
        x,
        y,
        t < 7.2 || t >= 14 ? "lower" : "type",
        true,
        t < 7.2 ? "Rolling in" : t >= 14 ? "Rolling back" : "Running tests",
        1,
      ),
    );
  if (t < 18) return around(1 - (t - 15.75) / 2.25);
  if (t < 22.15) return approach(1 - (t - 19.15) / 3);
  // On finishing, head up the aisle to the coffee counter until more work arrives.
  const progress = ramp((t - 22.15) / 4) - ramp((t - 29) / 4);
  const crossing = progress < 1;
  return at(
    actor(
      mix(766, 853, progress / 0.2) - 327 * ramp((progress - 0.52) / 0.48),
      mix(716, 459, (progress - 0.16) / 0.36) -
        68 * ramp((progress - 0.52) / 0.48),
      crossing ? "walk" : "idle",
      t < 29 === progress > 0.2,
      crossing ? "Coffee break" : "Awaiting work",
    ),
  );
}
export function activities(
  deskTime: number,
  visitors: ReturnType<typeof actor>[],
) {
  const { worker, chair } = deskCycle(deskTime);
  const team = [
    actor(239, 535, "carry", true, "Available"),
    worker,
    ...visitors.slice(0, 3),
    actor(914, 832, "type", false, "Reviewing changes"),
    actor(1068, 598, "type", true, "Researching"),
    ...visitors.slice(3),
  ];
  return { team, chair };
}
export const roles = [
  "Visitor",
  "Orchestrator",
  "Engineer",
  "Engineer",
  "Design coordinator",
  "Design subagent",
  "Reviewer",
  "Researcher",
];
export function details(task: string) {
  return [
    "You control where you walk.",
    "Your assistant follows along as you visit the team. This is a visualisation only.",
    "Testing the latest changes against the project fixtures.",
    task,
    "Presenting the interface proposal at the whiteboard.",
    "Checking the design against the integration plan.",
    "Reviewing the last change and checking its test coverage.",
    "Comparing the API reference with the latest implementation.",
  ];
}
export const quarters = [
  ["Overview", 768, 990],
  ["Coffee", 345, 415],
  ["Lounge", 665, 286],
  ["Meeting", 1024, 321],
  ["Hot desks", 501, 543],
  ["Cubicles", 1190, 509],
  ["Desks", 763, 753],
  ["Studio", 1410, 837],
  ["West", 60, 867],
  ["South", 768, 1440],
] as const;
