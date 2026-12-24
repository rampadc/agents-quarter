import { createHash } from "node:crypto";
import { posix } from "node:path";
import { z } from "zod";

export const id = z.string().trim().min(1).max(180);
export const statuses = [
  "unknown",
  "idle",
  "analysing",
  "planning",
  "implementing",
  "reading",
  "researching",
  "executing tools",
  "testing",
  "reviewing",
  "collaborating",
  "delegating",
  "waiting for another agent",
  "waiting for human input",
  "blocked",
  "completed",
  "failed",
  "interrupted",
  "disconnected",
  "inactive",
] as const;
export const status = z.enum(statuses);
export type Activity = z.infer<typeof status>;
export const attentionStatuses = new Set<Activity>([
  "waiting for human input",
  "blocked",
  "failed",
  "disconnected",
]);
export const settledStatuses = new Set<Activity>([
  "completed",
  "inactive",
  "idle",
  "failed",
  "interrupted",
]);

export const workerClass = z.enum([
  "unknown",
  "principal",
  "specialist",
  "associate",
  "grunt",
]);
export const rank = z.enum([
  "unknown",
  "trainee",
  "recruit",
  "trained",
  "veteran",
  "elite",
]);
export const provenance = z.enum([
  "observed",
  "reported",
  "inferred",
  "unknown",
]);
export const visibility = z.enum(["visible", "hidden", "excluded"]);
const label = z.string().trim().min(1).max(120);
const path = z
  .string()
  .min(1)
  .max(4096)
  .regex(/^[^\u0000-\u001f\u007f]+$/);
const color = z.string().regex(/^#[\da-f]{6}$/i);
export const groupSchema = z.object({
  id,
  name: label,
  kind: z.enum([
    "organization",
    "workspace",
    "building",
    "floor",
    "department",
    "room",
  ]),
  parentId: id.nullable().default(null),
  color: color.default("#747b9c"),
  icon: label.default("office"),
  order: z.number().int().default(0),
  theme: z.enum(["office", "workshop"]).default("office"),
});
export const projectSchema = z.object({
  id,
  name: label,
  groupId: id.nullable().default(null),
  visibility: visibility.default("visible"),
  color: color.default("#8f7e64"),
  icon: label.default("folder"),
  paths: z.array(path).max(1000).default([]),
  repositoryRoots: z.array(path).max(1000).default([]),
  rules: z
    .array(
      z.object({
        pattern: path,
        field: z.enum(["cwd", "repositoryRoot"]).default("cwd"),
      }),
    )
    .max(100)
    .default([]),
  order: z.number().int().default(0),
  ignored: z.boolean().default(false),
  discovered: z.boolean().default(false),
  codexProjectId: id.optional(),
  codexName: z.string().max(240).optional(),
  grouping: z.enum(["manual", "codex-name"]).optional(),
});
export const preferencesSchema = z.object({
  mode: z.enum(["real", "demo"]).default("real"),
  privacyMode: z.boolean().default(false),
  ambient: z.boolean().default(true),
  hideCompleted: z.boolean().default(false),
  hideInactive: z.boolean().default(false),
  attentionOnly: z.boolean().default(false),
  soloProjectId: id.nullable().default(null),
  soloGroupId: id.nullable().default(null),
  retentionDays: z.number().int().min(1).max(365).default(30),
  departureMinutes: z.number().int().min(1).max(1440).default(30),
});
export const modelSchema = z.object({
  id,
  provider: label,
  match: z.enum(["exact", "family", "provider"]).default("exact"),
  pattern: z.string().max(120).default(""),
  family: z.string().max(120).default(""),
  workerClass: workerClass.default("unknown"),
  archetype: label.default("general-purpose"),
  palette: z.array(color).max(8).default([]),
  aliases: z.array(label).max(40).default([]),
  reasoningRanks: z.record(z.string(), rank).default({}),
  supportedReasoning: z.array(label).max(40).default([]),
  capabilityRating: z.number().min(0).max(100).nullable().default(null),
});
export const appearanceSchema = z.object({
  seed: z.number().int().min(0).max(0xffffffff),
  skin: z.number().int().min(0).max(7),
  hair: z.number().int().min(0).max(7),
  clothing: z.number().int().min(0).max(7),
  archetype: label,
  palette: z.array(color).max(8),
});
export const workerUpdateSchema = z.object({
  name: label.optional(),
  appearance: appearanceSchema.partial().optional(),
  hidden: z.boolean().optional(),
  projectId: id.nullable().optional(),
});
export const eventPayload = z.object({
  cwd: path.optional(),
  repositoryRoot: path.optional(),
  projectName: label.optional(),
  name: label.optional(),
  task: z.string().max(240).optional(),
  sessionTitle: label.nullable().optional(),
  sessionModel: label.nullable().optional(),
  sessionReasoning: label.nullable().optional(),
  codexReadReceipt: z.object({
    firstUnreadTurn: id.nullable(),
    lastPublishedTurn: id,
  }).optional(),
  planMode: z.boolean().optional(),
  requestKind: z.enum(["question", "approval"]).optional(),
  status: status.optional(),
  tool: label.optional(),
  model: label.optional(),
  reasoning: label.optional(),
  role: label.optional(),
  sessionUrl: z.string().max(2048).optional(),
  message: z.string().max(480).optional(),
  progress: z.number().min(0).max(100).optional(),
  employee: z.boolean().optional(),
  sourceStatus: label.optional(),
});
export const eventTypes = [
  "agent.discovered",
  "agent.started",
  "agent.resumed",
  "agent.stopped",
  "agent.inactive",
  "agent.status_changed",
  "agent.metadata_updated",
  "task.started",
  "task.completed",
  "task.failed",
  "task.interrupted",
  "tool.started",
  "tool.completed",
  "approval.requested",
  "approval.resolved",
  "agent.message",
  "agent.delegated",
  "subagent.started",
  "subagent.completed",
  "provider.disconnected",
  "provider.reconnected",
] as const;
export const eventSchema = z.object({
  id,
  version: z.literal(1),
  provider: label,
  instanceId: id,
  sessionId: id,
  agentId: id.optional(),
  parentAgentId: id.optional(),
  recipientAgentId: id.optional(),
  projectId: id.optional(),
  turnId: id.optional(),
  type: z.enum(eventTypes),
  occurredAt: z
    .string()
    .datetime({ offset: true })
    .refine((value) => Date.parse(value) <= Date.now() + 300_000, {
      message: "Occurrence time is too far in the future.",
    }),
  provenance,
  confidence: z.number().min(0).max(1).optional(),
  correlationId: id.optional(),
  payload: eventPayload.default({}),
});
export const routeSchema = z.object({
  provider: label,
  instanceId: id,
  sessionId: id,
  projectId: id.optional(),
  parentAgentId: id.optional(),
  cwd: path.optional(),
  repositoryRoot: path.optional(),
});

export type Group = z.infer<typeof groupSchema>;
export type Project = z.infer<typeof projectSchema>;
export type Preferences = z.infer<typeof preferencesSchema>;
export type Model = z.infer<typeof modelSchema>;
export type Appearance = z.infer<typeof appearanceSchema>;
export type WorkerUpdate = z.infer<typeof workerUpdateSchema>;
export type Event = z.infer<typeof eventSchema>;
export type RouteQuery = z.infer<typeof routeSchema>;
export type Rank = z.infer<typeof rank>;
export type WorkerClass = z.infer<typeof workerClass>;
export type EventRecord = Omit<Event, "recipientAgentId"> & {
  receivedAt: string;
  workerId: string | null;
  projectId?: string;
  counterpartyWorkerId?: string;
};
export type Clock = [string, number, string];
export type Worker = {
  id: string;
  provider: string;
  instanceId: string;
  sessionId: string;
  externalAgentId: string;
  name: string;
  type: "employee" | "contractor" | "subagent";
  projectId: string | null;
  parentId: string | null;
  status: Activity;
  task: string | null;
  sessionTitle?: string | null;
  sessionModel?: string | null;
  sessionReasoning?: string | null;
  codexReadReceipt?: Event["payload"]["codexReadReceipt"];
  planMode?: { turnId: string; enabled: boolean };
  attention?: {
    kind: "question" | "approval";
    message: string | null;
    tool: string | null;
    requestId?: string;
  } | null;
  completion?: { id: string; message: string | null; turnId: string | null; clock: Clock };
  readCompletionId?: string;
  turnId: string | null;
  retiredTurnId?: string;
  retiredTurnIds?: string[];
  since: string;
  firstObservedAt: string;
  lastObservedAt: string;
  sourceStatus: string | null;
  provenance: Event["provenance"];
  confidence: number;
  model: string | null;
  reasoning: string | null;
  role: string | null;
  sessionUrl: string | null;
  progress: number | null;
  current: Clock;
  metadata: Partial<
    Record<
      | "name"
      | "sessionTitle"
      | "sessionModel"
      | "sessionReasoning"
      | "codexReadReceipt"
      | "planMode"
      | "sourceStatus"
      | "work"
      | "model"
      | "reasoning"
      | "role"
      | "sessionUrl"
      | "progress"
      | "parentId",
      Clock
    >
  >;
  adjustments: WorkerUpdate;
};

export function stableId(...parts: string[]) {
  return createHash("sha256")
    .update(JSON.stringify(parts))
    .digest("hex")
    .slice(0, 24);
}

export function workerId(
  event: Pick<Event, "provider" | "instanceId" | "sessionId" | "agentId">,
) {
  return stableId(
    event.provider,
    event.instanceId,
    event.agentId ?? event.sessionId,
  );
}

export function isCodexThreadMetadata(event: Event) {
  return (
    event.provider === "codex" &&
    event.type === "agent.metadata_updated" &&
    event.payload.sessionTitle !== undefined
  );
}

export function appearanceFor(worker: Worker, model?: Model): Appearance {
  const seed = Number.parseInt(worker.id.slice(0, 8), 16);
  return {
    seed,
    skin: seed % 5,
    hair: (seed >>> 4) % 6,
    clothing: (seed >>> 8) % 6,
    archetype: model?.archetype ?? "general-purpose",
    palette: model?.palette ?? [],
    ...worker.adjustments.appearance,
  };
}

const defaultRanks: Record<string, Rank> = {
  minimal: "trainee",
  low: "recruit",
  medium: "trained",
  high: "veteran",
  "extra high": "elite",
  "extra-high": "elite",
  extra_high: "elite",
  xhigh: "elite",
};

export function classify(worker: Worker, models: Model[]) {
  const rules = models.filter((rule) => rule.provider === worker.provider);
  const model =
    rules.find(
      (rule) =>
        rule.match === "exact" &&
        worker.model !== null &&
        [rule.pattern, ...rule.aliases].includes(worker.model),
    ) ??
    rules
      .filter(
        (rule) =>
          rule.match === "family" && worker.model?.startsWith(rule.pattern),
      )
      .sort(
        (first, second) => second.pattern.length - first.pattern.length,
      )[0] ??
    rules.find((rule) => rule.match === "provider");
  const reasoning = worker.reasoning?.toLowerCase() ?? "";
  const configuredRank = (key: string) =>
    model && Object.hasOwn(model.reasoningRanks, key)
      ? model.reasoningRanks[key]
      : undefined;
  return {
    modelFamily: model?.family || null,
    workerClass: model?.workerClass ?? "unknown",
    rank:
      configuredRank(worker.reasoning ?? "") ??
      configuredRank(reasoning) ??
      (Object.hasOwn(defaultRanks, reasoning)
        ? defaultRanks[reasoning]
        : "unknown"),
    appearance: appearanceFor(worker, model),
    modelClassification: model ? model.match : "unknown",
  };
}

export function cleanText(value: string) {
  return value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(
      /(?:sk-(?:proj-)?[A-Za-z0-9_-]{10,}|(?:gh[pousr]_|github_pat_|xox[baprs]-)[\w-]{10,}|(?:AKIA|ASIA)[A-Z0-9]{16}|Bearer\s+[A-Za-z0-9._~+\/-]{8,}|(?:token|password|secret|api[_-]?key)\s*[:=]\s*[^\s,;]+)/gi,
      "[redacted]",
    )
    .trim();
}

export function sanitise(event: Event): Event {
  const payload = { ...event.payload };
  for (const field of [
    "name",
    "projectName",
    "task",
    "tool",
    "model",
    "reasoning",
    "role",
    "message",
    "sourceStatus",
  ] as const) {
    if (payload[field] !== undefined)
      payload[field] = cleanText(payload[field]);
  }
  for (const field of [
    "sessionTitle",
    "sessionModel",
    "sessionReasoning",
  ] as const) {
    if (typeof payload[field] === "string")
      payload[field] = cleanText(payload[field]) || null;
  }
  if (payload.sessionUrl) {
    try {
      const url = new URL(payload.sessionUrl);
      if (
        event.provider !== "codex" ||
        url.protocol !== "codex:" ||
        url.host !== "threads" ||
        !/^\/[0-9a-f-]{36}$/i.test(url.pathname) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      ) {
        delete payload.sessionUrl;
      }
    } catch {
      delete payload.sessionUrl;
    }
  }
  return {
    ...event,
    occurredAt: new Date(event.occurredAt).toISOString(),
    payload,
  };
}

export function normalizePath(value: string) {
  const path = posix.normalize(value.replaceAll("\\", "/")).replace(/\/$/, "") || "/";
  return process.platform === "win32" ? path.toLowerCase() : path;
}

function globMatches(pattern: string, value: string) {
  let matches = new Uint8Array(value.length + 1);
  matches[0] = 1;
  for (let index = 0; index < pattern.length; index++) {
    const next = new Uint8Array(value.length + 1);
    const character = pattern[index];
    if (character === "*") {
      const deep = pattern[index + 1] === "*";
      if (deep) index++;
      next[0] = matches[0];
      for (let offset = 1; offset <= value.length; offset++) {
        next[offset] =
          matches[offset] ||
          (next[offset - 1] && (deep || value[offset - 1] !== "/") ? 1 : 0);
      }
    } else {
      for (let offset = 0; offset < value.length; offset++) {
        if (
          matches[offset] &&
          (character === "?"
            ? value[offset] !== "/"
            : value[offset] === character)
        ) {
          next[offset + 1] = 1;
        }
      }
    }
    if (!next.includes(1)) return false;
    matches = next;
  }
  return Boolean(matches[value.length]);
}

export function pathPriority(project: Project, query: RouteQuery) {
  const workdir = query.cwd && normalizePath(query.cwd);
  const root = query.repositoryRoot && normalizePath(query.repositoryRoot);
  const inside = (value: string | undefined, configured: string) => {
    const path = normalizePath(configured);
    return (
      value === path || value?.startsWith(path === "/" ? path : path + "/")
    );
  };
  const direct = [
    ...project.paths.filter((configured) => inside(workdir, configured)),
    ...project.repositoryRoots.filter(
      (configured) => inside(root, configured) || inside(workdir, configured),
    ),
  ];
  if (direct.length)
    return (
      (project.discovered || project.grouping === "codex-name" ? 0 : 10_000) +
      Math.max(...direct.map((path) => path.length))
    );
  let score = -1;
  for (const rule of project.rules) {
    const value = rule.field === "cwd" ? workdir : root;
    if (value && globMatches(normalizePath(rule.pattern), value)) {
      score = Math.max(score, 5000 + rule.pattern.replace(/[?*]/g, "").length);
    }
  }
  return score;
}

export function roleFor(worker: Worker) {
  if (worker.role) return worker.role;
  const roles: Partial<Record<Activity, string>> = {
    planning: "architect",
    researching: "researcher",
    implementing: "software-engineer",
    testing: "tester",
    reviewing: "reviewer",
    delegating: "coordinator",
  };
  return (
    roles[worker.status] ??
    (worker.type === "employee" ? "coordinator" : "general-purpose")
  );
}
