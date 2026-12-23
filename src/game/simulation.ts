import { findPath, key, type Point } from "../navigation";
import type {
  Activity,
  Appearance,
  Rank,
  Worker,
  WorkerClass,
} from "../../server/domain";
export const roomWidth = 12,
  roomHeight = 12;
export const workstationWidth = 4;
export const workstationTiles = [
  { x: 1, y: 3 },
  { x: 1, y: 8 },
  { x: 7, y: 8 },
  { x: 7, y: 3 },
];
export const workstationFootprint = ({ x, y }: Point): Point[] =>
  Array.from({ length: workstationWidth }, (_, column) => [
    { x: x + column, y },
    { x: x + column, y: y + 1 },
  ]).flat();
export const furnishings: Array<{ type: string; x: number; y: number }> = [
  { type: "whiteboard", x: 3, y: 0 },
  { type: "whiteboard", x: 7, y: 0 },
  { type: "bookcase", x: 0, y: 0 },
  { type: "coffee", x: 0, y: 4 },
  { type: "plant", x: 0, y: 2 },
  { type: "server", x: 11, y: 0 },
  { type: "server", x: 11, y: 2 },
  { type: "filing", x: 9, y: 0 },
  { type: "plant", x: 5, y: 0 },
  { type: "bookcase", x: 0, y: 6 },
];
export type OfficeWorker = Pick<
  Worker,
  "id" | "name" | "projectId" | "status" | "type"
> &
  Partial<
    Pick<
      Worker,
      | "provider"
      | "instanceId"
      | "sessionId"
      | "externalAgentId"
      | "parentId"
      | "task"
      | "since"
      | "firstObservedAt"
      | "lastObservedAt"
      | "sourceStatus"
      | "provenance"
      | "confidence"
      | "model"
      | "reasoning"
      | "sessionTitle"
      | "role"
      | "sessionUrl"
      | "progress"
    >
  > & {
    groupId?: string | null;
    appearance?: Appearance;
    modelFamily?: string | null;
    workerClass?: WorkerClass;
    rank?: Rank;
    modelClassification?: string;
    hidden?: boolean;
    departed?: boolean;
    attention?: { kind: "question" | "approval"; message: string | null; tool: string | null } | null;
    completion?: { message: string | null; unread: boolean; current?: boolean } | null;
  };

export type WorkerSignal = Pick<OfficeWorker, "status" | "provider" | "attention" | "completion">;
export type DisplayWorkerState = "Working" | "Planning" | "Stopped" | "Awaiting action";

export function displayWorkerState(worker: WorkerSignal): DisplayWorkerState {
  switch (worker.status) {
    case "waiting for human input":
    case "blocked":
      return "Awaiting action";
    case "planning":
      return "Planning";
    case "analysing":
    case "implementing":
    case "reading":
    case "researching":
    case "executing tools":
    case "testing":
    case "reviewing":
    case "collaborating":
    case "delegating":
    case "waiting for another agent":
      return "Working";
    default:
      return "Stopped";
  }
}

export function workerNotice(worker: WorkerSignal): "attention" | "completed" | null {
  if (displayWorkerState(worker) === "Awaiting action") return "attention";
  if ((worker.completion?.unread && worker.completion.current !== false) || (worker.provider === "demo" && !worker.completion && worker.status === "completed")) return "completed";
  return null;
}

type WorkerPresence = Pick<OfficeWorker, "status" | "departed" | "completion">;

export function wasWorkFinished({ status, departed, completion }: WorkerPresence) {
  return departed || status === "completed" ||
    Boolean(completion && completion.current !== false &&
      (status === "idle" || status === "inactive" || status === "interrupted" || status === "failed"));
}

export function shouldExitOffice(worker: WorkerPresence) {
  return wasWorkFinished(worker) && !(worker.completion?.unread && worker.completion.current !== false);
}

export type AvatarId = "mara" | "pip";
export const workerPoses = ["idle", "walk", "type", "plan", "pack", "carry"] as const;
export const seatedWorkerPoses = ["idle", "type", "pack", "carry"] as const;
export type WorkerPose = (typeof workerPoses)[number];
export type PreviewWorker = {
  id: string;
  name: string;
  role: string;
  task: string;
  avatarId: AvatarId;
  portraitKey: string;
  status?: Activity;
  metadata?: OfficeWorker & { projectName: string | null };
  pose: WorkerPose;
  position: Point;
  path: Point[];
  phase: number;
  elapsed: number;
};
const destinations: Record<
  string,
  Array<{ at: Point; pose: "idle" | "type" | "plan"; task: string; duration: number }>
> = {
  mara: [
    {
      at: { x: 3, y: 2 },
      pose: "type",
      task: "Building the event adapter",
      duration: 12,
    },
    {
      at: { x: 4, y: 1 },
      pose: "plan",
      task: "Sketching a plan at the board",
      duration: 7,
    },
    {
      at: { x: 3, y: 2 },
      pose: "type",
      task: "Putting the plan into code",
      duration: 12,
    },
  ],
  pip: [
    {
      at: { x: 7, y: 2 },
      pose: "type",
      task: "Running the test suite",
      duration: 17,
    },
    {
      at: { x: 0, y: 5 },
      pose: "idle",
      task: "Taking a coffee break",
      duration: 6,
    },
    {
      at: { x: 7, y: 2 },
      pose: "type",
      task: "Checking the test results",
      duration: 13,
    },
  ],
};
export function createWorkers(): PreviewWorker[] {
  return [
    {
      id: "mara",
      name: "Mara Chen",
      role: "Software engineer",
      avatarId: "mara",
      portraitKey: "worker-mara-idle-0",
      position: { ...destinations.mara[0].at },
      pose: "type",
      task: destinations.mara[0].task,
      path: [],
      phase: 0,
      elapsed: 0,
    },
    {
      id: "pip",
      name: "Pip Wallace",
      role: "Test engineer",
      avatarId: "pip",
      portraitKey: "worker-pip-idle-0",
      position: { ...destinations.pip[0].at },
      pose: "type",
      task: destinations.pip[0].task,
      path: [],
      phase: 0,
      elapsed: 0,
    },
  ];
}
export const obstacles = new Set(
  [...furnishings, ...workstationTiles.flatMap(workstationFootprint)].map(key),
);
export function stepWorkers(workers: PreviewWorker[], dt: number) {
  for (const w of workers) {
    if (w.path.length) {
      let budget = dt * 1.7;
      while (budget > 0 && w.path.length) {
        const next = w.path[0],
          dx = next.x - w.position.x,
          dy = next.y - w.position.y,
          dist = Math.hypot(dx, dy);
        if (dist <= budget) {
          w.position = { ...next };
          w.path.shift();
          budget -= dist;
        } else {
          w.position.x += (dx / dist) * budget;
          w.position.y += (dy / dist) * budget;
          budget = 0;
        }
      }
      w.pose = w.path.length ? "walk" : destinations[w.id][w.phase].pose;
      if (!w.path.length) w.elapsed = 0;
    } else {
      w.elapsed += dt;
      const schedule = destinations[w.id];
      if (w.elapsed >= schedule[w.phase].duration) {
        const next = (w.phase + 1) % schedule.length;
        const blocked = new Set(obstacles);
        for (const other of workers)
          if (other.id !== w.id && !other.path.length)
            blocked.add(key(other.position));
        const path = findPath(
          w.position,
          schedule[next].at,
          roomWidth,
          roomHeight,
          blocked,
        );
        if (path.length || key(w.position) === key(schedule[next].at)) {
          w.phase = next;
          w.path = path;
          w.task = schedule[next].task;
          w.pose = path.length ? "walk" : schedule[next].pose;
          w.elapsed = 0;
        }
      }
    }
  }
}
