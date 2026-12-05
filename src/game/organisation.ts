import type { Group, Project } from "../../server/domain";

export type OfficeBranch = {
  id: string | null;
  name: string;
  groupIds: Set<string>;
  projects: Project[];
};

export function buildOrganisationTree(
  groups: readonly Group[],
  projects: readonly Project[],
): OfficeBranch[] {
  const groupsById = new Map(groups.map((group) => [group.id, group]));
  const offices = new Map<string | null, OfficeBranch>();
  const officeByGroupId = new Map<string, OfficeBranch>();

  function findOffice(groupId: string | null) {
    let workspace: Group | undefined;
    const seen = new Set<string>();
    for (let id = groupId; id && !seen.has(id);) {
      const group = groupsById.get(id);
      if (!group) break;
      if (group.kind === "organization") return group;
      if (group.kind === "workspace") workspace = group;
      seen.add(id);
      id = group.parentId;
    }
    return workspace;
  }

  function branch(group?: Group) {
    const id = group?.id ?? null;
    let office = offices.get(id);
    if (!office) {
      office = {
        id,
        name: group?.name ?? "Unassigned",
        groupIds: new Set(),
        projects: [],
      };
      offices.set(id, office);
    }
    return office;
  }

  for (const group of groups) {
    const office = findOffice(group.id);
    if (!office) continue;
    const entry = branch(office);
    officeByGroupId.set(group.id, entry);
    entry.groupIds.add(group.id);
  }
  for (const project of projects) {
    const office = project.groupId
      ? officeByGroupId.get(project.groupId)
      : undefined;
    (office ?? branch()).projects.push(project);
  }

  return [...offices.values()];
}

export function isProjectVisible(
  project: Pick<Project, "visibility" | "ignored">,
) {
  return project.visibility === "visible" && !project.ignored;
}
