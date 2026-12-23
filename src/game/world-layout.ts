import type { EventRecord, Group, Preferences, Project } from "../../server/domain";
import { key, type OfficeLayout, type Point } from "../navigation";
import {
  furnishings,
  roomHeight,
  roomWidth,
  shouldExitOffice,
  workstationFootprint,
  workstationTiles,
  workstationWidth,
  type OfficeWorker,
} from "./simulation";

const seatsPerWorkstation = 4;
const workstationRoomWidth = ({ x }: Point) => x + workstationWidth + 1;
export type SeatFacing = "front" | "back";
export const roomWidths = [6, 8, 9, 10, 11, roomWidth] as const;
export const roomCapacity = workstationTiles.length * seatsPerWorkstation;
export const fixedFurnishings = furnishings;
export const planningTiles = fixedFurnishings
  .filter(({ type }) => type === "whiteboard")
  .flatMap(({ x, y }) => [
    { x: x - 1, y: y + 1 },
    { x: x + 1, y: y + 1 },
  ]);
const desks = workstationTiles.flatMap(({ x, y }, index) => {
  const islandOrigin = { x: x + workstationWidth / 2, y: y + 1 };
  const minWidth = workstationRoomWidth({ x, y });
  return Array.from({ length: seatsPerWorkstation }, (_, seat) => {
    const near = seat % 2 === 1;
    const column = x + 2 * Math.floor(seat / 2);
    const facing: SeatFacing = near ? "back" : "front";
    const seatTile = { x: column, y: near ? y + 2 : y - 1 };
    return {
      id: `workstation-${index + 1}-${seat + 1}`,
      x: column,
      y: near ? y + 1 : y,
      seat: seatTile,
      islandOrigin,
      minWidth,
      chairAnchor: { x: column + 1, y: seatTile.y + 0.5 },
      equipmentAnchor: { x: column + 1, y: y + (near ? 1.5 : 0.5) },
      facing,
    };
  });
});

export function roomNavigation(width: number): OfficeLayout {
  const workstations = workstationTiles.filter((tile) => workstationRoomWidth(tile) <= width);
  return {
    width,
    height: roomHeight,
    entrance: { x: 0, y: 9 },
    desks: desks.filter(({ minWidth }) => minWidth <= width),
    blocked: new Set([
      ...fixedFurnishings.filter(({ x }) => x < width).map(key),
      ...workstations.flatMap(workstationFootprint).map(key),
    ]),
  };
}
export const roomLayout = roomNavigation(roomWidth);

/** The room as someone on foot meets it. Only furniture that is drawn is in the way. */
export function walkingMap(width: number, islands: readonly Point[], chairs: readonly Point[]) {
  return {
    width,
    height: roomHeight,
    blocked: new Set([
      ...fixedFurnishings.filter(({ x }) => x < width),
      ...islands.flatMap(({ x, y }) => workstationFootprint({ x: x - workstationWidth / 2, y: y - 1 })),
      ...chairs,
    ].map(key)),
  };
}

type RoomGroup = Pick<
  Group,
  "id" | "name" | "kind" | "parentId" | "order" | "theme"
>;
type RoomProject = Pick<
  Project,
  "id" | "name" | "groupId" | "visibility" | "ignored"
>;
export type OfficeState = {
  mode?: Preferences["mode"];
  preferences?: Partial<
    Pick<
      Preferences,
      "mode" | "soloGroupId" | "soloProjectId" | "privacyMode" | "ambient"
    >
  >;
  groups: readonly RoomGroup[];
  projects: readonly RoomProject[];
  workers: readonly OfficeWorker[];
  events?: readonly RoomEvent[];
};
type RoomEvent = Pick<EventRecord, "id" | "type" | "workerId" | "provenance"> & {
  counterpartyWorkerId?: string;
  occurredAt?: string;
};
export type ScopedWorker = OfficeWorker & { projectName: string | null; teamId: string };

export function roomWidthFor(indices: Iterable<number>, route: Iterable<Point> = []) {
  let required: number = roomWidths[0];
  for (const index of indices) required = Math.max(required, desks[index].minWidth);
  for (const { x } of route) required = Math.max(required, Math.ceil(x) + 1);
  return roomWidths.find((width) => width >= required) ?? roomWidth;
}

export function resolveRoom(state: OfficeState, scopeId: string | null) {
  const groups = [...state.groups].sort(
    (a, b) => a.order - b.order || a.name.localeCompare(b.name),
  );
  const byId = new Map(groups.map((group) => [group.id, group]));
  const projects = new Map(
    state.projects
      .filter(
        ({ groupId, visibility, ignored }) =>
          groupId && visibility === "visible" && !ignored,
      )
      .map((project) => [project.id, project]),
  );
  const workers = state.workers.flatMap((worker) => {
    const project = worker.projectId
      ? projects.get(worker.projectId)
      : undefined;
    if (worker.hidden || !project?.groupId) return [];
    if (
      state.preferences?.soloProjectId &&
      project.id !== state.preferences.soloProjectId
    )
      return [];
    return [{ ...worker, groupId: project.groupId, projectName: project.name }];
  });

  function belongsTo(
    childId: string,
    ancestorId: string,
    stopAtWorkspace: boolean,
  ) {
    const visited = new Set<string>();
    for (
      let group = byId.get(childId);
      group && !visited.has(group.id);
      group = byId.get(group.parentId ?? "")
    ) {
      if (group.id === ancestorId) return true;
      if (
        group.kind === "organization" ||
        (stopAtWorkspace &&
          group.kind === "workspace" &&
          byId.get(ancestorId)?.kind !== "organization")
      )
        return false;
      visited.add(group.id);
    }
    return false;
  }

  const workspaces = groups.filter((group) => group.kind === "workspace");
  const chosenId = scopeId ?? state.preferences?.soloGroupId ?? null;
  const chosen = chosenId ? byId.get(chosenId) : undefined;
  const group = chosenId
    ? chosen
    : (workspaces.find((workspace) =>
        workers.some(
          (worker) =>
            !shouldExitOffice(worker) && belongsTo(worker.groupId, workspace.id, true),
        ),
      ) ??
      workspaces.find((workspace) =>
        workers.some((worker) => belongsTo(worker.groupId, workspace.id, true)),
      ) ??
      workspaces[0]);
  const solo = state.preferences?.soloGroupId;
  const scoped = group
    ? workers.filter(
        (worker) =>
          belongsTo(worker.groupId, group.id, true) &&
          (!solo || belongsTo(worker.groupId, solo, false)),
      )
    : [];
  scoped.sort(
    (a, b) =>
      (a.firstObservedAt ?? "").localeCompare(b.firstObservedAt ?? "") ||
      a.id.localeCompare(b.id),
  );
  const associated = group
    ? state.projects.filter((p) => p.groupId === group.id)
    : [];
  const privateFloor =
    group?.kind === "floor" &&
    (state.preferences?.privacyMode ||
      (associated.length > 0 &&
        associated.every((p) => p.visibility !== "visible" || p.ignored)));
  const scopedById = new Map(scoped.map((worker) => [worker.id, worker]));
  const knownIds = new Set(state.workers.map(({ id }) => id));
  function teamOf(worker: (typeof scoped)[number]) {
    let lead = worker;
    const seen = new Set([worker.id]);
    while (lead.parentId) {
      const parent = scopedById.get(lead.parentId);
      if (!parent) return knownIds.has(lead.parentId) ? lead.id : lead.parentId;
      if (seen.has(parent.id)) return [...seen].sort()[0];
      seen.add(parent.id);
      lead = parent;
    }
    return lead.id;
  }
  const teamOrder = new Map<string, number>();
  const seatedWorkers = scoped.map((worker) => {
    const teamId = teamOf(worker);
    if (!teamOrder.has(teamId)) teamOrder.set(teamId, teamOrder.size);
    return { ...worker, teamId };
  });
  seatedWorkers.sort((a, b) =>
    teamOrder.get(a.teamId)! - teamOrder.get(b.teamId)! ||
    Number(b.id === b.teamId) - Number(a.id === a.teamId),
  );
  return {
    id: group?.id ?? null,
    name: privateFloor
      ? "Private floor"
      : (group?.name ?? chosen?.name ?? "Office"),
    theme: group?.theme ?? "office",
    workers: seatedWorkers,
  };
}

export function observedConversations(
  before: OfficeState["events"],
  after: OfficeState["events"],
  visible: ReadonlyMap<string, ScopedWorker>,
) {
  if (!before || !after) return [];
  const previous = new Set(before.map(({ id }) => id));
  return after.flatMap((event) => {
    if (previous.has(event.id) || !event.workerId ||
        (event.provenance !== "observed" && event.provenance !== "reported")) return [];
    const worker = visible.get(event.workerId);
    if (!worker) return [];
    const otherId = event.type === "subagent.started" || event.type === "subagent.completed"
      ? worker.parentId
      : event.type === "agent.message" || event.type === "agent.delegated"
        ? event.counterpartyWorkerId
        : null;
    return otherId && otherId !== worker.id && visible.has(otherId)
      ? [[worker.id, otherId] as const]
      : [];
  });
}

export class RoomSeats {
  private readonly assignments = new Map<string, number>();
  private readonly stations = new Map<number, { teamId: string; members: (string | undefined)[] }>();

  get count() {
    return this.assignments.size;
  }

  get pageCount() {
    let last = 0;
    for (const station of this.stations.keys()) last = Math.max(last, station);
    return Math.floor(last / workstationTiles.length) + 1;
  }

  get(id: string) {
    const slot = this.assignments.get(id);
    if (slot === undefined) return;
    return {
      page: Math.floor(slot / roomCapacity),
      index: slot % roomCapacity,
      workstation: Math.floor(slot / seatsPerWorkstation) % workstationTiles.length,
      seat: slot % seatsPerWorkstation,
      desk: desks[slot % roomCapacity],
    };
  }

  reserve(id: string, teamId = id) {
    const assigned = this.assignments.get(id);
    if (assigned !== undefined && this.stations.get(Math.floor(assigned / seatsPerWorkstation))?.teamId === teamId)
      return this.get(id)!;
    this.release(id);
    const teamStations = this.teamStations(teamId);
    const primary = teamStations[0];
    if (id === teamId && primary !== undefined) {
      const displaced = this.stations.get(primary)!.members[0];
      this.assign(id, primary, 0);
      if (displaced !== undefined) {
        this.assignments.delete(displaced);
        this.reserve(displaced, teamId);
      }
      return this.get(id)!;
    }
    let index = teamStations.find((station) => this.stations.get(station)!.members.includes(undefined));
    if (index === undefined) {
      index = this.freeStationNear(primary);
      this.stations.set(index, { teamId, members: Array<string | undefined>(seatsPerWorkstation).fill(undefined) });
    }
    this.assign(id, index, this.freeSeat(index, id !== teamId && index === (primary ?? index)));
    return this.get(id)!;
  }

  release(id: string) {
    const teamId = this.unassign(id);
    if (teamId !== undefined) this.consolidate(teamId);
  }

  reconcile(remaining: ReadonlySet<string>) {
    const changedTeams = new Set<string>();
    for (const id of this.assignments.keys()) {
      if (remaining.has(id)) continue;
      const teamId = this.unassign(id);
      if (teamId !== undefined) changedTeams.add(teamId);
    }
    for (const teamId of changedTeams) this.consolidate(teamId);
  }

  private teamStations(teamId: string) {
    return [...this.stations].filter(([, station]) => station.teamId === teamId).map(([index]) => index);
  }

  private freeStationNear(primary?: number) {
    let index = 0;
    if (primary !== undefined) {
      const start = primary - primary % workstationTiles.length;
      const end = start + workstationTiles.length;
      for (let distance = 1; distance < workstationTiles.length; distance++) {
        const next = primary + distance;
        const previous = primary - distance;
        if (next < end && !this.stations.has(next)) return next;
        if (previous >= start && !this.stations.has(previous)) return previous;
      }
      index = end;
    }
    while (this.stations.has(index)) index++;
    return index;
  }

  private freeSeat(index: number, preferSubagentSeat: boolean) {
    const members = this.stations.get(index)!.members;
    const subagentSeat = preferSubagentSeat ? members.indexOf(undefined, 1) : -1;
    return subagentSeat === -1 ? members.indexOf(undefined) : subagentSeat;
  }

  private assign(id: string, index: number, seat: number) {
    this.stations.get(index)!.members[seat] = id;
    this.assignments.set(id, index * seatsPerWorkstation + seat);
  }

  private unassign(id: string) {
    const slot = this.assignments.get(id);
    if (slot === undefined) return;
    this.assignments.delete(id);
    const index = Math.floor(slot / seatsPerWorkstation);
    const station = this.stations.get(index)!;
    station.members[slot % seatsPerWorkstation] = undefined;
    if (!station.members.some(Boolean)) this.stations.delete(index);
    return station.teamId;
  }

  private consolidate(teamId: string) {
    const [primary, ...overflow] = this.teamStations(teamId);
    if (!overflow.length) return;
    const members = this.stations.get(primary)!.members;
    const overflowMembers = overflow.flatMap((index) => this.stations.get(index)!.members)
      .filter((member) => member !== undefined);
    if (members.filter((member) => member === undefined).length < overflowMembers.length) return;
    for (const id of overflowMembers) {
      this.unassign(id);
      this.assign(id, primary, this.freeSeat(primary, id !== teamId));
    }
  }
}
