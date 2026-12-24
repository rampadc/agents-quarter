import { actor, type Point } from "./activity";
import { approaches, benches, distance, seats, span } from "./plan";
import { Walker } from "./navigation";
export { benches, seats };
export const policies = ["Hot desk", "Design", "Engineering"] as const;
export type Policy = (typeof policies)[number];
export type Request = {
  id: number;
  team: Exclude<Policy, "Hot desk">;
  group?: string;
};
export type Plan = Map<number, number>;
export const defaults: Policy[] = benches.map((_, i) =>
  i === 1 ? "Engineering" : "Hot desk",
);
export const bay = (s: number) => Math.floor(s / span);

// Fill reserved places before general overflow. A group may release a solo
// guest's seat only after finding that guest another eligible place.
export function allocate(
  requests: Request[],
  policy: Policy[],
  previous: Plan,
): Plan {
  const plan: Plan = new Map(),
    taken = new Set<number>();
  const eligible = (r: Request, s: number) =>
    policy[bay(s)] === r.team || policy[bay(s)] === "Hot desk";
  const ids = seats.map((_, i) => i);
  const put = (id: number, s: number) => {
    plan.set(id, s);
    taken.add(s);
  };
  const active = new Map(requests.map((r) => [r.id, r]));
  for (const [id, s] of previous) {
    const r = active.get(id);
    if (r && eligible(r, s) && !taken.has(s)) put(id, s);
  }
  const groups = new Map<string, Request[]>();
  for (const r of requests) {
    const key = r.group ?? "solo-" + r.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }
  for (const team of [...groups.values()].sort((a, b) => b.length - a.length)) {
    if (team.length > 1 && team.some((r) => !plan.has(r.id))) {
      const candidates = benches
        .map((_, i) => i)
        .filter((i) => team.every((r) => eligible(r, i * span)));
      candidates.sort(
        (a, b) =>
          Number(policy[b] === team[0].team) -
          Number(policy[a] === team[0].team),
      );
      for (const b of candidates) {
        const local = ids.filter((s) => bay(s) === b);
        const movers = [...plan].filter(
          ([id, s]) =>
            bay(s) === b &&
            !active.get(id)?.group &&
            s % span < Math.min(span, team.length),
        );
        const replacements: Plan = new Map();
        for (const [id] of movers) {
          const r = active.get(id)!;
          const s = ids.find(
            (s) =>
              bay(s) !== b &&
              !taken.has(s) &&
              eligible(r, s) &&
              ![...replacements.values()].includes(s),
          );
          if (s !== undefined) replacements.set(id, s);
        }
        const needed = team.filter((r) => !plan.has(r.id));
        if (
          local.filter((s) => !taken.has(s)).length + replacements.size <
          Math.min(needed.length, span)
        )
          continue;
        for (const [id, s] of replacements) {
          taken.delete(plan.get(id)!);
          put(id, s);
        }
        for (const r of needed) {
          const slot = local.find((s) => !taken.has(s));
          if (slot === undefined) break;
          put(r.id, slot);
        }
        break;
      }
    }
    for (const r of team) {
      if (plan.has(r.id)) continue;
      const s = ids.find((s) => !taken.has(s) && eligible(r, s));
      if (s !== undefined) put(r.id, s);
    }
  }
  return plan;
}

const home: Point[] = [
  [356, 464],
  [980, 411],
  [1068, 419],
];
export const residents = benches.map((_, i) => 8 + i);
const members = [3, 4, 5, ...residents];
export class FloorSeats {
  plan: Plan = new Map();
  occupied: Plan = new Map();
  walkers = members.map(
    (_, k) =>
      new Walker(
        home[k] ?? approaches[(k - 3) * span + [5, 2, 4, 1, 3, 2][(k - 3) % 6]],
      ),
  );
  signature = "";
  lastTime = 0;
  policy: Policy[];
  constructor(
    policy: Policy[],
    public staffed = false,
  ) {
    this.policy = benches.map((_, i) => policy[i] ?? defaults[i]);
    if (staffed)
      residents.forEach((id, i) =>
        this.plan.set(id, i * span + [5, 2, 4, 1, 3, 2][i % 6]),
      );
  }
  update(time: number, obstacles: Point[] = []) {
    const phase = time % 56;
    const requests: Request[] = [];
    if (this.staffed)
      residents.forEach((id, i) =>
        requests.push({ id, team: i % 2 ? "Engineering" : "Design" }),
      );
    if (phase >= 5 && phase < 40) requests.push({ id: 3, team: "Engineering" });
    if (phase >= 16 && phase < 41)
      for (const id of [4, 5])
        requests.push({ id, team: "Design", group: "review" });
    const signature = JSON.stringify([requests, this.policy]);
    if (signature !== this.signature) {
      this.plan = allocate(requests, this.policy, this.plan);
      this.signature = signature;
    }
    const dt = Math.min(0.15, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    const count = this.staffed ? members.length : 3;
    const queued = members
      .slice(0, count)
      .filter((id) => requests.some((r) => r.id === id) && !this.plan.has(id));
    this.occupied.clear();
    return members.slice(0, count).map((id, k) => {
      const walker = this.walkers[k],
        seat = this.plan.get(id),
        wait = queued.indexOf(id);
      const dest: Point =
        seat !== undefined
          ? approaches[seat]
          : wait >= 0
            ? [
                410 + (wait % 4) * 54,
                435 - (wait % 4) * 24 + Math.floor(wait / 4) * 45,
              ]
            : home[k];
      if (distance(dest, walker.position) > 0.01) {
        const others = this.walkers
          .slice(0, count)
          .filter((w) => w !== walker)
          .map((w) => w.position)
          .concat(obstacles);
        const moved = walker.advance(dest, dt * 205, others);
        return actor(
          ...walker.position,
          moved ? "laptopWalk" : "carry",
          walker.flip,
          moved
            ? seat === undefined
              ? "Walking"
              : k
                ? "Joining team"
                : "Hot desking"
            : "Yielding",
        );
      }
      if (seat !== undefined) {
        this.occupied.set(id, seat);
        return actor(
          ...dest,
          seat % span >= 3 ? "rearType" : "type",
          seat % span >= 3 !== benches[Math.floor(seat / span)].rotated,
          k === 1 || k === 2 ? "Working together" : "Hot desking",
        );
      }
      if (wait >= 0) return actor(...dest, "carry", true, "Waiting for desk");
      if (!k) return actor(...dest, "carry", true, "Needs input");
      return actor(
        ...dest,
        k === 1 ? "discuss" : "listen",
        k === 2,
        "Design review",
      );
    });
  }
}
