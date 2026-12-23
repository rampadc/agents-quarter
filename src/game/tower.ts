import type { OfficeState, OfficeWorker } from "./client";
import { buildOrganisationTree, isProjectVisible } from "./organisation";
import { displayWorkerState, shouldExitOffice, workerNotice } from "./simulation";

export type Bay = {
  worker: OfficeWorker;
  state: ReturnType<typeof displayWorkerState>;
  notice: ReturnType<typeof workerNotice>;
  /** The source stopped reporting. This says nothing about whether work finished. */
  stale: boolean;
};
export type Storey = {
  id: string;
  name: string;
  groupId: string;
  level: number;
  bays: Bay[];
  active: number;
  awaiting: number;
  finished: number;
  stale: number;
  lastObservedAt: string | null;
};
export type Building = { id: string | null; name: string; storeys: Storey[] };

type TowerState = Pick<OfficeState, "groups" | "projects" | "workers"> & {
  preferences: Pick<OfficeState["preferences"], "privacyMode">;
};

function openBay(worker: OfficeWorker): Bay {
  return {
    worker,
    state: displayWorkerState(worker),
    notice: workerNotice(worker),
    stale: worker.status === "disconnected",
  };
}

/** The permitted floors, top storey first. The elevator and the tower both read this. */
export function buildTower(state: TowerState): Building[] {
  const present = new Map<string, OfficeWorker[]>();
  for (const worker of state.workers) {
    if (!worker.projectId || worker.hidden || shouldExitOffice(worker)) continue;
    const floor = present.get(worker.projectId);
    if (floor) floor.push(worker);
    else present.set(worker.projectId, [worker]);
  }
  return buildOrganisationTree(state.groups, state.projects)
    .map((office) => {
      const floors = office.projects.flatMap((project) =>
        project.groupId && isProjectVisible(project)
          ? [{ id: project.id, name: project.name, groupId: project.groupId }]
          : [],
      );
      return {
        id: office.id,
        name: office.name,
        storeys: floors.map((floor, index) => {
          const bays = (present.get(floor.id) ?? []).map(openBay);
          const count = (test: (bay: Bay) => boolean) => bays.filter(test).length;
          return {
            ...floor,
            name: state.preferences.privacyMode ? `Private project ${index + 1}` : floor.name,
            level: floors.length - index,
            bays,
            active: count((bay) => bay.state === "Working" || bay.state === "Planning"),
            awaiting: count((bay) => bay.notice === "attention"),
            finished: count((bay) => bay.notice === "completed"),
            stale: count((bay) => bay.stale),
            lastObservedAt: bays.reduce<string | null>(
              (latest, { worker }) =>
                !latest || worker.lastObservedAt > latest ? worker.lastObservedAt : latest,
              null,
            ),
          };
        }),
      };
    })
    .filter((building) => building.storeys.length);
}

export function findStoreys(building: Building | undefined, query: string) {
  const wanted = query.trim().toLocaleLowerCase();
  if (!building || !wanted) return building?.storeys ?? [];
  return building.storeys.filter(
    (storey) =>
      String(storey.level) === wanted ||
      storey.name.toLocaleLowerCase().includes(wanted) ||
      storey.bays.some(({ worker }) => worker.name.toLocaleLowerCase().includes(wanted)),
  );
}

/** Everyone waiting on a person, longest wait first. */
export function whoNeedsMe(buildings: Building[]) {
  return buildings
    .flatMap((building) =>
      building.storeys.flatMap((storey) =>
        storey.bays
          .filter((bay) => bay.notice === "attention")
          .map((bay) => ({ building, storey, bay })),
      ),
    )
    .sort((a, b) => a.bay.worker.since.localeCompare(b.bay.worker.since));
}

/** The slice of a long list worth rendering, with a margin so scrolling never shows a gap. */
export function visibleRows(total: number, scrollTop: number, height: number, rowHeight: number, margin = 4) {
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - margin);
  return { start, end: Math.min(total, Math.ceil((scrollTop + height) / rowHeight) + margin) };
}
