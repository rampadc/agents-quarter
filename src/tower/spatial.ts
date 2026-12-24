import type { AudibleWorker } from "../game/office-audio";

// Orthographic zoom changes the listener height. The office camera looks
// diagonally down the X/Z axes, so screen right runs along X minus Z.
export function spatialMix(
  workers: readonly AudibleWorker[],
  x: number,
  z: number,
  extent: number,
  halfWidth: number,
  speakers?: ReadonlySet<string>,
) {
  const reach = Math.min(26, Math.max(3, extent * 1.75));
  const height = Math.max(0.8, extent * 0.39);
  const mix: AudibleWorker[] = [];
  for (const w of workers) {
    const talking = !!w.talking || !!speakers?.has(w.id);
    if (!talking && !w.writing && w.pose !== "walk" && w.pose !== "type")
      continue;
    const dx = w.position.x - x,
      dz = w.position.y - z;
    const distance = Math.hypot(dx, dz);
    if (distance >= reach) continue;
    // At room zoom, keep conversations within the immediate workspace.
    const local = distance < Math.max(2.8, extent * 1.35);
    if (!local && w.pose !== "walk" && w.pose !== "type") continue;
    const pan = ((dx - dz) * Math.SQRT1_2) / Math.max(1, halfWidth);
    const level =
      (1 - (distance / reach) ** 2) ** 2 /
      (1 + (distance * distance + height * height) / 16);
    mix.push({
      ...w,
      talking: local && talking,
      writing: local && w.writing,
      level,
      pan: Math.max(-0.85, Math.min(0.85, pan)),
    });
  }
  return mix;
}
