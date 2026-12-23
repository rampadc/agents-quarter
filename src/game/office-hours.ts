import { displayWorkerState, type WorkerSignal } from "./simulation";

export const lights = {
  clock: { label: "Follow the clock", hour: null },
  day: { label: "Preview day, 10:00", hour: 10 },
  dusk: { label: "Preview dusk, 18:30", hour: 18.5 },
  night: { label: "Preview night, 02:13", hour: 2 + 13 / 60 },
} as const;
export type Light = keyof typeof lights;
export type Phase = "day" | "dusk" | "night";
export const isLight = (value: unknown): value is Light => typeof value === "string" && Object.hasOwn(lights, value);

export const hourAt = (light: Light, now: Date) => lights[light].hour ?? now.getHours() + now.getMinutes() / 60;
export function phaseAt(hour: number): Phase {
  if (hour >= 7 && hour < 17) return "day";
  return hour >= 5.5 && hour < 19.5 ? "dusk" : "night";
}

/** A lamp is on only while someone is known to be working or waiting there. Silence is not work. */
export function lampLit(worker: WorkerSignal, connected: boolean) {
  const state = displayWorkerState(worker);
  return connected && worker.status !== "disconnected" && (state === "Working" || state === "Planning" || Boolean(worker.attention));
}

/** Older exchanges are history being loaded, so nobody acts them out. */
export function isLive({ occurredAt }: { occurredAt: string }, now: number) {
  const age = now - Date.parse(occurredAt);
  return age > -5_000 && age < 50_000;
}

const together = 2;
/** Seconds. Longer than an exchange stays live, so hiding and showing a worker cannot play the same one twice. */
const restBetween = 60;
export type Gesture = { ids: readonly [string, string]; until: number };
/** Picks which live exchanges are acted out. A pair rests between them, few happen at once, and nobody who needs you is distracted. */
export function chooseGestures(
  pairs: ReadonlyArray<readonly [string, string]>,
  { playing, rested, busy, elapsed, now, lasts }: {
    playing: readonly Gesture[]; rested: ReadonlyMap<string, number>; busy: (id: string) => boolean; elapsed: number; now: number; lasts: number;
  },
): Gesture[] {
  const chosen: Gesture[] = [];
  const active = playing.filter(({ until }) => until > elapsed);
  for (const ids of pairs) {
    const acting = new Set([...active, ...chosen].flatMap((gesture) => gesture.ids));
    if (active.length + chosen.length >= together || ids.some((id) => busy(id) || acting.has(id))) continue;
    if (now - (rested.get(pairKey(ids)) ?? -Infinity) < restBetween) continue;
    chosen.push({ ids, until: elapsed + lasts });
  }
  return chosen;
}
/** When a source was last heard from. The day is given unless it is today. */
export function lastSeen(instant: string, now: Date) {
  const at = new Date(instant);
  const time = at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return `last seen ${at.toDateString() === now.toDateString() ? "" : `${at.toLocaleDateString([], { day: "numeric", month: "short" })}, `}${time}`;
}
export const pairKey = (ids: readonly [string, string]) => [...ids].sort().join(":");
