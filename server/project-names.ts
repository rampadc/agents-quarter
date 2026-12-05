import {
  type Group,
  type Project,
  cleanText,
  groupSchema,
  projectSchema,
  stableId,
  normalizePath,
} from "./domain";
import type { Store } from "./store";
export type CodexProject = { id?: string; path: string; label: string };
const AUTO_GROUPS = "codex-name-groups";
export function parseProjectName(label: string) {
  const value = cleanText(label).trim();
  const match = value.match(/^(.+?)\s+--\s+(.+)$/u);
  return {
    org: (match?.[1]?.trim() || "Default").slice(0, 120),
    name: (match?.[2]?.trim() || value || "Untitled project").slice(0, 120),
    convention: Boolean(match),
  };
}
export function syncCodexProjectNames(store: Store, catalog: CodexProject[]) {
  return store.db.transaction(() => syncInside(store, catalog))();
}
function syncInside(store: Store, catalog: CodexProject[]) {
  const buckets = new Map<string, CodexProject[]>();
  for (const entry of catalog) {
    const rawKey = entry.id || "path-" + stableId(normalizePath(entry.path));
    const key =
      rawKey.length <= 180 ? rawKey : stableId("codex-source", rawKey);
    const bucket = buckets.get(key) || [];
    bucket.push(entry);
    buckets.set(key, bucket);
  }
  const managed = new Set(store.get<string[]>("settings", AUTO_GROUPS) || []),
    tombstones = new Set(
      store.get<string[]>("settings", "codex-name-tombstones") || [],
    );
  let updated = 0,
    created = 0;
  const saveGroup = (value: Parameters<typeof groupSchema.parse>[0]) => {
    const desired = groupSchema.parse(value),
      existing = store.get<Group>("groups", desired.id);
    if (!existing) {
      store.saveGroup(desired);
      managed.add(desired.id);
    } else if (
      managed.has(desired.id) &&
      JSON.stringify({
        ...existing,
        name: desired.name,
        parentId: desired.parentId,
        ...(desired.kind === "floor" ? { order: desired.order } : {}),
      }) !== JSON.stringify(existing)
    )
      store.saveGroup({
        ...existing,
        name: desired.name,
        parentId: desired.parentId,
        ...(desired.kind === "floor" ? { order: desired.order } : {}),
      });
    return existing?.id || desired.id;
  };
  const currentIds = new Set(buckets.keys());
  const alreadyBound = new Set(
    store.list<Project>("projects").map((p) => p.codexProjectId),
  );
  const ordered = [...buckets].sort(
    ([a], [b]) => Number(alreadyBound.has(b)) - Number(alreadyBound.has(a)),
  );
  for (const [sourceId, entries] of ordered) {
    if (tombstones.has(sourceId)) continue;
    const allRoots = [...new Set(entries.map((e) => normalizePath(e.path)))];
    const roots = allRoots.slice(0, 1000);
    const label = entries[0].label.slice(0, 240),
      parsed = parseProjectName(label);
    const projects = store.list<Project>("projects");
    let project =
      projects.find((p) => p.codexProjectId === sourceId) ||
      projects.find(
        (p) =>
          (!p.codexProjectId ||
            p.codexProjectId === sourceId ||
            !currentIds.has(p.codexProjectId)) &&
          [...p.paths, ...p.repositoryRoots].some((path) =>
            roots.includes(normalizePath(path)),
          ),
      );
    if (project?.visibility === "excluded") {
      if (allRoots.length > 1000)
        throw new Error(
          "Excluded project exceeds the supported root-policy limit; collection is paused.",
        );
      // New roots of a known excluded project extend its routing policy before any spooling/ingestion.
      const next = {
        ...project,
        codexProjectId: sourceId,
        paths: [...new Set([...project.paths, ...roots])],
        repositoryRoots: [...new Set([...project.repositoryRoots, ...roots])],
      };
      if (JSON.stringify(project) !== JSON.stringify(next)) {
        store.saveProject(projectSchema.parse(next));
        updated++;
      }
      continue;
    }
    const isNew = !project;
    const follows =
      !project ||
      project.grouping === "codex-name" ||
      (!project.grouping && project.discovered);
    if (!project)
      project = projectSchema.parse({
        id: stableId("codex-project", sourceId),
        name: parsed.name,
        paths: roots,
        repositoryRoots: roots,
        grouping: "codex-name",
        discovered: true,
      });
    let next: Project = {
      ...project,
      codexProjectId: sourceId,
      codexName: label,
      grouping: follows ? "codex-name" : project.grouping || "manual",
    };
    if (follows) {
      const knownOrg = store
        .list<Group>("groups")
        .find(
          (g) =>
            g.kind === "organization" &&
            g.name.toLowerCase() === parsed.org.toLowerCase(),
        );
      const orgId = saveGroup({
        id: knownOrg?.id || "codex-org-" + stableId(parsed.org.toLowerCase()),
        kind: "organization",
        name: knownOrg?.name || parsed.org,
        order: 0,
      });
      const officeId = saveGroup({
        id: "codex-office-" + stableId(orgId),
        kind: "workspace",
        name: (knownOrg?.name || parsed.org).slice(0, 113) + " Office",
        parentId: orgId,
        order: 0,
      });
      const floorId = saveGroup({
        id: "codex-floor-" + stableId(project.id),
        kind: "floor",
        name: parsed.name,
        parentId: officeId,
        order: project.order,
        theme: store.get<Group>("groups", officeId)?.theme || "office",
      });
      next = {
        ...next,
        name: parsed.name,
        groupId: floorId,
        paths: roots,
        repositoryRoots: roots,
      };
    }
    if (JSON.stringify(project) !== JSON.stringify(next)) {
      store.saveProject(projectSchema.parse(next));
      updated++;
      if (isNew) created++;
    }
    if (follows)
      for (const candidate of projects)
        if (
          candidate.id !== next.id &&
          (!candidate.codexProjectId ||
            candidate.codexProjectId === sourceId) &&
          [...candidate.paths, ...candidate.repositoryRoots].some((path) =>
            roots.includes(normalizePath(path)),
          )
        ) {
          if (store.mergeDiscoveredProject(candidate.id, next.id)) updated++;
        }
  }
  // Only remove empty generated containers; manually arranged groups and historical projects survive.
  let progress = true;
  while (progress) {
    progress = false;
    for (const id of managed) {
      if (!store.get<Group>("groups", id)) {
        managed.delete(id);
        continue;
      }
      if (
        store.list<Group>("groups").some((g) => g.parentId === id) ||
        store.list<Project>("projects").some((p) => p.groupId === id)
      )
        continue;
      store.deleteGroup(id);
      managed.delete(id);
      progress = true;
    }
  }
  const oldGroups = store.get<string[]>("settings", AUTO_GROUPS) || [];
  if (JSON.stringify(oldGroups) !== JSON.stringify([...managed]))
    store.put("settings", AUTO_GROUPS, [...managed]);
  return { projects: buckets.size, updated, created };
}
