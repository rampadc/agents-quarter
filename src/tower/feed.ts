import type { TowerWorker } from "./shift";
import type { OfficeState } from "../game/client";
import { buildOrganisationTree, isProjectVisible } from "../game/organisation";
import { shouldExitOffice, workerNotice } from "../game/simulation";

export type Tenant = {
  id: string;
  name: string;
  task: string;
  workers: TowerWorker[];
  private: boolean;
  lit?: boolean;
};
export function tenants(state: OfficeState, now = Date.now()): Tenant[] {
  const { soloGroupId, soloProjectId } = state.preferences;
  const parents = new Map(state.groups.map((g) => [g.id, g.parentId]));
  function inScope(group: string | null) {
    if (!soloGroupId) return true;
    const seen = new Set<string>();
    while (group && !seen.has(group)) {
      if (group === soloGroupId) return true;
      seen.add(group);
      group = parents.get(group) ?? null;
    }
    return false;
  }
  const visible = buildOrganisationTree(state.groups, state.projects)
    .flatMap((office) => office.projects)
    .filter(
      (project) =>
        isProjectVisible(project) &&
        inScope(project.groupId) &&
        (!soloProjectId || project.id === soloProjectId),
    );
  const byId = new Map<string, TowerWorker[]>();
  for (const w of state.workers) {
    if (w.hidden) continue;
    // Reading a main thread can mark it departed immediately. Use the turn
    // timestamp instead, so reading, revisiting or reloading cannot extend a break.
    const betweenTurns =
      (w.provider === "codex" || w.provider === "claude-code") &&
      w.type !== "subagent" &&
      !w.parentId &&
      (w.status === "completed" ||
        (w.status === "idle" && w.completion?.current === true)) &&
      now - Date.parse(w.since) <
        (state.preferences.departureMinutes ?? 30) * 60_000;
    if (!betweenTurns && shouldExitOffice(w)) continue;
    const key = w.projectId ?? "";
    if (!byId.has(key)) byId.set(key, []);
    byId.get(key)!.push(betweenTurns ? { ...w, betweenTurns } : w);
  }
  const groups = visible.map((p) => ({ id: p.id, name: p.name }));
  if (!soloGroupId && !soloProjectId && byId.has(""))
    groups.push({ id: "", name: "Inbox" });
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
      lit: workers.length > 0,
      task,
    };
  });
}
