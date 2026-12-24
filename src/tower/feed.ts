import { resting, working } from "./shift";
import type { OfficeState, OfficeWorker } from "../game/client";
import { isProjectVisible } from "../game/organisation";
import { shouldExitOffice, workerNotice } from "../game/simulation";

export type Tenant = {
  id: string;
  name: string;
  task: string;
  workers: OfficeWorker[];
  private: boolean;
  lit?: boolean;
};
export function tenants(state: OfficeState): Tenant[] {
  const visible = state.projects.filter(isProjectVisible);
  const byId = new Map<string, OfficeWorker[]>();
  for (const w of state.workers) {
    if (w.hidden || shouldExitOffice(w)) continue;
    const key = w.projectId ?? "";
    if (!byId.has(key)) byId.set(key, []);
    byId.get(key)!.push(w);
  }
  const groups = visible.map((p) => ({ id: p.id, name: p.name }));
  if (byId.has("")) groups.push({ id: "", name: "Inbox" });
  return groups.map(({ id, name }, i) => {
    const workers = byId.get(id) ?? [];
    workers.sort(
      (a, b) =>
        (a.parentId ?? a.id).localeCompare(b.parentId ?? b.id) ||
        Number(!!a.parentId) - Number(!!b.parentId) ||
        a.id.localeCompare(b.id),
    );
    const waiting = workers.filter(
      (w) => workerNotice(w) === "attention",
    ).length;
    const done = workers.filter((w) => workerNotice(w) === "completed").length;
    const privacy = state.preferences.privacyMode;
    const task = [
      workers.length + " agent" + (workers.length === 1 ? "" : "s"),
      waiting ? waiting + (waiting === 1 ? " needs input" : " need input") : "",
      done ? done + " finished" : "",
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      id,
      name: privacy ? "Project " + (i + 1) : name,
      workers,
      private: privacy,
      lit: workers.some((w) => working(w) && !resting(w)),
      task,
    };
  });
}
