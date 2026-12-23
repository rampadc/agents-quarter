import {
  chmodSync,
  lstatSync,
  mkdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import Database from "better-sqlite3";
import {
  type Event,
  type EventRecord,
  type Group,
  type Model,
  type Preferences,
  type Project,
  type RouteQuery,
  type Worker,
  type WorkerUpdate,
  attentionStatuses,
  classify,
  cleanText,
  groupSchema,
  isCodexThreadMetadata,
  modelSchema,
  normalizePath,
  pathPriority,
  preferencesSchema,
  projectSchema,
  roleFor,
  sanitise,
  settledStatuses,
  stableId,
  workerId,
} from "./domain";
import { exchangeTypes, pairExchanges, toExchange, type SharedHistory } from "./shared-history";
import { applyEvent, isLater } from "./transitions";

const schema = `
  CREATE TABLE settings (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE groups (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE projects (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE models (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE workers (id TEXT PRIMARY KEY, project_id TEXT, data TEXT NOT NULL);
  CREATE INDEX workers_project ON workers(project_id);
  CREATE TABLE routes (
    provider TEXT NOT NULL, instance_id TEXT NOT NULL, session_id TEXT NOT NULL,
    project_id TEXT NOT NULL, PRIMARY KEY (provider, instance_id, session_id)
  );
  CREATE INDEX routes_project ON routes(project_id);
  CREATE TABLE events (
    provider TEXT NOT NULL, instance_id TEXT NOT NULL, id TEXT NOT NULL,
    project_id TEXT, worker_id TEXT, occurred_at TEXT NOT NULL, data TEXT NOT NULL,
    PRIMARY KEY (provider, instance_id, id)
  );
  CREATE INDEX events_date ON events(occurred_at DESC);
  CREATE INDEX events_project ON events(project_id);
  CREATE TABLE presence (
    provider TEXT NOT NULL, instance_id TEXT NOT NULL, data TEXT NOT NULL,
    PRIMARY KEY (provider, instance_id)
  );
  CREATE TABLE assignments (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE messages (id TEXT PRIMARY KEY, data TEXT NOT NULL);
`;

type Table =
  | "groups"
  | "projects"
  | "workers"
  | "models"
  | "settings"
  | "assignments"
  | "messages";
type Presence = {
  provider: string;
  instanceId: string;
  lastSeenAt: string;
  status: "connected" | "disconnected";
};
type IngestResult = {
  status: "accepted" | "duplicate" | "excluded";
  workerId?: string;
  projectId?: string;
};
type DataRow = { data: string };

function lastCompletion(worker: Worker): Worker["completion"] {
  if (worker.completion) return worker.completion;
  if (worker.status === "completed" && worker.current[2]) {
    return { id: worker.current[2], message: null, turnId: worker.turnId, clock: worker.current };
  }
}

function nativeCompletionRead(worker: Worker, completion: NonNullable<Worker["completion"]>) {
  const receipt = worker.codexReadReceipt;
  if (completion.turnId && receipt?.lastPublishedTurn === completion.turnId) {
    return receipt.firstUnreadTurn === null;
  }
}

function privateWindowsDirectory(path: string) {
  // Windows chmod does not restrict access. Inspect the inherited NTFS ACL.
  if (!process.env.SystemRoot) return false;
  const powershell = join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const result = spawnSync(powershell, ["-NoProfile", "-NonInteractive", "-Command", `
    $ErrorActionPreference = 'Stop'
    $acl = [IO.Directory]::GetAccessControl($env:AGENT_QUARTER_ACL_PATH)
    $descriptor = [Security.AccessControl.RawSecurityDescriptor]::new($acl.GetSecurityDescriptorBinaryForm(), 0)
    if ($null -eq $descriptor.DiscretionaryAcl) { exit 1 }
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $trusted = @($user, 'S-1-5-18', 'S-1-5-32-544')
    if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $trusted) { exit 1 }
    foreach ($rule in $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
      if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin $trusted) { exit 1 }
    }
    exit 0
  `], { env: { ...process.env, AGENT_QUARTER_ACL_PATH: resolve(path) }, timeout: 5000, windowsHide: true });
  return result.status === 0;
}

export class ApiError extends Error {
  constructor(
    public statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

const historyPage = 100;
export type HistoryPage = { before?: string; since?: string; through?: string };
/** Changes worth telling someone about. Every tool call is not. */
const newsTypes: Event["type"][] = [
  "task.completed", "task.failed", "task.interrupted", "approval.requested", "agent.started", "agent.stopped",
  "agent.delegated", "agent.message", "subagent.started", "subagent.completed",
];
const newsLimit = 20;
const projectOf = ({ projectId, adjustments }: Worker) => (adjustments.projectId === undefined ? projectId : adjustments.projectId);
const isExchange = `json_extract(data, '$.type') IN (${exchangeTypes.map((type) => `'${type}'`).join(", ")})`;

export class Store {
  readonly db: Database.Database;
  private readonly exclusionsPath?: string;
  private readonly completionTrackingSince: string;

  constructor(filename = ":memory:", dataDirectory?: string) {
    if (dataDirectory) {
      mkdirSync(dataDirectory, { recursive: true, mode: 0o700 });
      const directory = lstatSync(dataDirectory);
      if (
        !directory.isDirectory() ||
        (process.platform === "win32"
          ? !privateWindowsDirectory(dataDirectory)
          : Boolean(directory.mode & 0o077) || (process.getuid && directory.uid !== process.getuid()))
      ) {
        throw new Error("Agents Quarter requires an owner-only data directory.");
      }
      this.exclusionsPath = join(dataDirectory, "exclusions.json");
    }
    this.db = new Database(filename);
    if (filename !== ":memory:") chmodSync(filename, 0o600);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("busy_timeout = 5000");
    this.db.pragma("secure_delete = ON");
    const migration = this.db.transaction(() => {
      const version = this.db.pragma("user_version", { simple: true });
      if (version === 0) {
        this.db.exec(schema);
      }
      if (version === 0 || version === 1) {
        this.db.exec(
          "CREATE INDEX events_worker_date ON events(worker_id, occurred_at DESC)",
        );
        this.db.pragma("user_version = 2");
      } else if (version !== 2) {
        throw new Error(
          "This database was created by a newer version of Agents Quarter.",
        );
      }
      // An earlier version can still open the database, so this needs no new version number.
      this.db.exec(`CREATE INDEX IF NOT EXISTS events_exchanges ON events(occurred_at DESC) WHERE ${isExchange}`);
    });
    migration.immediate();
    const completionTrackingSince = this.get<string>("settings", "completionTrackingSince");
    this.completionTrackingSince = completionTrackingSince ?? new Date().toISOString();
    if (!completionTrackingSince)
      this.put("settings", "completionTrackingSince", this.completionTrackingSince);
    this.writeExclusions();
  }

  close() {
    this.db.close();
  }

  list<T>(table: Table): T[] {
    return (
      this.db
        .prepare(`SELECT data FROM ${table} ORDER BY rowid`)
        .all() as DataRow[]
    ).map((row) => JSON.parse(row.data));
  }

  get<T>(table: Table, id: string): T | undefined {
    const row = this.db
      .prepare(`SELECT data FROM ${table} WHERE id = ?`)
      .get(id) as DataRow | undefined;
    return row && JSON.parse(row.data);
  }

  put(table: Exclude<Table, "workers">, id: string, value: unknown) {
    this.db
      .prepare(
        `INSERT INTO ${table} (id, data) VALUES (?, ?)
      ON CONFLICT (id) DO UPDATE SET data = excluded.data`,
      )
      .run(id, JSON.stringify(value));
  }

  remove(table: Table, id: string) {
    if (!this.db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id).changes) {
      throw new ApiError(404, "Record not found.");
    }
  }

  private putWorker(worker: Worker) {
    this.db
      .prepare(
        `INSERT INTO workers (id, project_id, data) VALUES (?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET project_id = excluded.project_id, data = excluded.data`,
      )
      .run(worker.id, worker.projectId, JSON.stringify(worker));
  }

  preferences() {
    return (
      this.get<Preferences>("settings", "preferences") ??
      preferencesSchema.parse({})
    );
  }

  setPreferences(changes: object) {
    const preferences = preferencesSchema.parse({
      ...this.preferences(),
      ...changes,
    });
    this.put("settings", "preferences", preferences);
    this.prune(preferences.retentionDays);
    return preferences;
  }

  saveGroup(group: Group) {
    if (group.parentId) {
      let parent = this.get<Group>("groups", group.parentId);
      if (!parent) throw new ApiError(400, "Parent group not found.");
      const visited = new Set([group.id]);
      while (parent) {
        if (visited.has(parent.id))
          throw new ApiError(400, "A group cannot contain itself.");
        visited.add(parent.id);
        parent = parent.parentId
          ? this.get<Group>("groups", parent.parentId)
          : undefined;
      }
    }
    this.put("groups", group.id, group);
    return group;
  }

  deleteGroup(id: string) {
    const group = this.get<Group>("groups", id);
    if (!group) throw new ApiError(404, "Group not found.");
    this.db.transaction(() => {
      for (const project of this.list<Project>("projects")) {
        if (project.groupId === id)
          this.put("projects", project.id, {
            ...project,
            groupId: group.parentId,
          });
      }
      for (const child of this.list<Group>("groups")) {
        if (child.parentId === id)
          this.put("groups", child.id, { ...child, parentId: group.parentId });
      }
      this.remove("groups", id);
      const preferences = this.preferences();
      if (preferences.soloGroupId === id)
        this.setPreferences({ soloGroupId: null });
    })();
  }

  saveProject(project: Project, purge = false) {
    if (project.groupId && project.discovered)
      project = { ...project, discovered: false };
    if (project.groupId && !this.get<Group>("groups", project.groupId))
      throw new ApiError(400, "Group not found.");
    if (purge && project.visibility !== "excluded")
      throw new ApiError(400, "Purge requires an excluded project.");
    this.db.transaction(() => {
      this.put("projects", project.id, project);
      if (purge) this.purgeProject(project.id);
    })();
    if (purge) this.db.pragma("wal_checkpoint(TRUNCATE)");
    this.writeExclusions();
    return project;
  }

  setProjectVisibility(ids: string[], visibility: "visible" | "hidden") {
    return this.db.transaction(() => {
      const projects = [...new Set(ids)].map((id) => {
        const project = this.get<Project>("projects", id);
        if (!project || project.ignored || project.visibility === "excluded")
          throw new ApiError(404, "A project is unavailable for visibility changes.");
        return { ...project, visibility };
      });
      for (const project of projects) this.put("projects", project.id, project);
      return projects;
    })();
  }

  deleteProject(id: string) {
    if (!this.get<Project>("projects", id))
      throw new ApiError(404, "Project not found.");
    const removedProject = this.get<Project>("projects", id);
    const inUse = this.db
      .prepare(
        `SELECT 1 FROM workers WHERE project_id = ?
      UNION SELECT 1 FROM events WHERE project_id = ? LIMIT 1`,
      )
      .get(id, id);
    if (inUse)
      throw new ApiError(
        409,
        "Exclude and purge collected telemetry before removing this project.",
      );
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM routes WHERE project_id = ?").run(id);
      this.remove("projects", id);
      if (removedProject?.codexProjectId) {
        const ignored =
          this.get<string[]>("settings", "codex-name-tombstones") || [];
        this.put("settings", "codex-name-tombstones", [
          ...new Set([...ignored, removedProject.codexProjectId]),
        ]);
      }
      if (this.preferences().soloProjectId === id)
        this.setPreferences({ soloProjectId: null });
    })();
    this.writeExclusions();
  }

  mergeDiscoveredProject(sourceId: string, targetId: string) {
    const source = this.get<Project>("projects", sourceId),
      target = this.get<Project>("projects", targetId);
    if (
      !source ||
      !target ||
      sourceId === targetId ||
      !source.discovered ||
      source.groupId ||
      source.visibility !== "visible" ||
      source.ignored ||
      source.grouping === "manual" ||
      this.list<Worker>("workers").some(
        (w) => w.adjustments.projectId === sourceId,
      )
    )
      return false;
    this.db.transaction(() => {
      this.db
        .prepare(
          "UPDATE workers SET project_id=?,data=json_set(data,'$.projectId',?) WHERE project_id=?",
        )
        .run(targetId, targetId, sourceId);
      this.db
        .prepare(
          "UPDATE events SET project_id=?,data=json_set(data,'$.projectId',?) WHERE project_id=?",
        )
        .run(targetId, targetId, sourceId);
      this.db
        .prepare("UPDATE routes SET project_id=? WHERE project_id=?")
        .run(targetId, sourceId);
      this.remove("projects", sourceId);
      if (this.preferences().soloProjectId === sourceId)
        this.setPreferences({ soloProjectId: targetId });
    })();
    return true;
  }

  private purgeProject(id: string) {
    const purgedWorkers = new Set(
      this.list<Worker>("workers")
        .filter(
          (worker) =>
            worker.projectId === id || worker.adjustments.projectId === id,
        )
        .map((worker) => worker.id),
    );
    this.db.prepare(`DELETE FROM events WHERE worker_id IN (SELECT value FROM json_each(?))
      OR json_extract(data, '$.counterpartyWorkerId') IN (SELECT value FROM json_each(?))`)
      .run(JSON.stringify([...purgedWorkers]), JSON.stringify([...purgedWorkers]));
    for (const worker of purgedWorkers) {
      this.db.prepare("DELETE FROM workers WHERE id = ?").run(worker);
    }
    for (const table of ["assignments", "messages"] as const) {
      const entries = this.list<{
        id: string;
        sender: string;
        recipient: string;
      }>(table);
      for (const entry of entries) {
        if (
          purgedWorkers.has(entry.sender) ||
          purgedWorkers.has(entry.recipient)
        )
          this.remove(table, entry.id);
      }
    }
    this.db.prepare("DELETE FROM events WHERE project_id = ?").run(id);
    this.cleanScanState(this.get("settings", "codexScanState"));
  }

  saveModel(model: Model) {
    if (
      model.match !== "provider" &&
      !model.pattern &&
      model.aliases.length === 0
    ) {
      throw new ApiError(400, "Enter a model identifier or pattern.");
    }
    if (model.match === "family" && !model.pattern)
      throw new ApiError(400, "Enter a model family prefix.");
    this.put("models", model.id, model);
    return model;
  }

  updateWorker(id: string, changes: WorkerUpdate) {
    const worker = this.get<Worker>("workers", id);
    if (!worker) throw new ApiError(404, "Worker not found.");
    const routed =
      worker.projectId && this.get<Project>("projects", worker.projectId);
    if (routed && routed.visibility === "excluded")
      throw new ApiError(404, "Worker not found.");
    const target = changes.projectId
      ? this.get<Project>("projects", changes.projectId)
      : undefined;
    if (changes.projectId && !target)
      throw new ApiError(400, "Project not found.");
    worker.adjustments = {
      ...worker.adjustments,
      ...changes,
      ...(changes.appearance
        ? {
            appearance: {
              ...worker.adjustments.appearance,
              ...changes.appearance,
            },
          }
        : {}),
    };
    this.putWorker(worker);
    if (target?.visibility === "excluded") {
      this.setRoute(worker, target.id);
      this.writeExclusions();
    }
    return this.publicWorker(
      worker,
      this.list<Model>("models"),
      this.list<Project>("projects"),
      this.preferences(),
    );
  }

  createEmployee(name: string, changes: WorkerUpdate) {
    if (changes.projectId) {
      const target = this.get<Project>("projects", changes.projectId);
      if (!target || target.visibility === "excluded")
        throw new ApiError(400, "Project unavailable.");
    }
    const sessionId = randomUUID();
    const event: Event = {
      id: randomUUID(),
      version: 1,
      provider: "local",
      instanceId: "local",
      sessionId,
      type: "agent.started",
      occurredAt: new Date().toISOString(),
      provenance: "reported",
      projectId: changes.projectId ?? undefined,
      payload: { name, employee: true },
    };
    this.insertEvents([event]);
    return this.updateWorker(workerId(event), changes);
  }

  resolve(
    query: RouteQuery,
    worker?: Worker,
    parent?: Worker,
    projects = this.list<Project>("projects"),
  ): Project | undefined {
    const previous = this.db
      .prepare(
        `SELECT project_id AS projectId FROM routes
      WHERE provider = ? AND instance_id = ? AND session_id = ?`,
      )
      .get(query.provider, query.instanceId, query.sessionId) as
      { projectId: string } | undefined;
    worker ??= this.get<Worker>("workers", workerId(query));
    if (!parent && query.parentAgentId) {
      parent = this.get<Worker>(
        "workers",
        stableId(query.provider, query.instanceId, query.parentAgentId),
      );
    }
    const manuallyAssigned = worker?.adjustments.projectId;
    const parentAssignment =
      parent?.adjustments.projectId === undefined
        ? parent?.projectId
        : parent.adjustments.projectId;
    const parentRoute = query.parentAgentId
      ? (this.db
          .prepare(
            `SELECT project_id AS projectId FROM routes
      WHERE provider = ? AND instance_id = ? AND session_id = ?`,
          )
          .get(query.provider, query.instanceId, query.parentAgentId) as
          { projectId: string } | undefined)
      : undefined;
    const configured = [
      manuallyAssigned,
      query.projectId,
      parentAssignment ?? parentRoute?.projectId,
      previous?.projectId,
    ].map((id) => projects.find((project) => project.id === id));
    const matches = projects
      .map((project) => ({ project, score: pathPriority(project, query) }))
      .filter((candidate) => candidate.score >= 0)
      .sort(
        (first, second) =>
          second.score - first.score ||
          first.project.order - second.project.order,
      );
    return (
      configured.find((project) => project?.visibility === "excluded") ??
      matches.find((candidate) => candidate.project.visibility === "excluded")
        ?.project ??
      configured[0] ??
      matches.find(
        ({ project }) => project.visibility === "hidden" || project.ignored,
      )?.project ??
      (configured[3] &&
      (configured[3].visibility === "hidden" || configured[3].ignored)
        ? configured[3]
        : undefined) ??
      (manuallyAssigned === null
        ? undefined
        : (configured[1] ?? configured[2])) ??
      matches[0]?.project ??
      configured[3]
    );
  }

  private setRoute(
    query: Pick<RouteQuery, "provider" | "instanceId" | "sessionId">,
    projectId: string,
  ) {
    this.db
      .prepare(
        `INSERT INTO routes (provider, instance_id, session_id, project_id)
      VALUES (?, ?, ?, ?) ON CONFLICT (provider, instance_id, session_id)
      DO UPDATE SET project_id = excluded.project_id`,
      )
      .run(query.provider, query.instanceId, query.sessionId, projectId);
  }

  private discoveredProject(event: Event) {
    const hint = event.payload.repositoryRoot ?? event.payload.cwd;
    if (!hint) return undefined;
    const path = normalizePath(hint);
    const name =
      event.payload.projectName ||
      path.split("/").filter(Boolean).at(-1) ||
      "Unassigned project";
    const id = stableId("project", path);
    const project = projectSchema.parse({
      id,
      name: name.slice(0, 120),
      repositoryRoots: [path],
      discovered: true,
    });
    this.put("projects", id, project);
    return project;
  }

  private updatePresence(event: Event) {
    const old = this.db
      .prepare(
        "SELECT data FROM presence WHERE provider = ? AND instance_id = ?",
      )
      .get(event.provider, event.instanceId) as DataRow | undefined;
    const previous: Presence | undefined = old && JSON.parse(old.data);
    if (
      previous &&
      (previous.lastSeenAt > event.occurredAt ||
        (previous.lastSeenAt === event.occurredAt &&
          previous.status === "disconnected" &&
          event.type !== "provider.reconnected"))
    )
      return;
    const { provider, instanceId } = event;
    const data: Presence = {
      provider,
      instanceId,
      lastSeenAt: event.occurredAt,
      status:
        event.type === "provider.disconnected" ? "disconnected" : "connected",
    };
    this.db
      .prepare(
        `INSERT INTO presence (provider, instance_id, data) VALUES (?, ?, ?)
      ON CONFLICT (provider, instance_id) DO UPDATE SET data = excluded.data`,
      )
      .run(provider, instanceId, JSON.stringify(data));
  }

  insertEvents(
    events: Event[],
    receivedAt = new Date().toISOString(),
  ): IngestResult[] {
    let exclusionChanged = false;
    const transaction = this.db.transaction(() => {
      const projects = this.list<Project>("projects");
      return events.map<IngestResult>((raw) => {
        const { recipientAgentId, ...event } = sanitise(raw);
        const id = workerId(event);
        const previous = this.get<Worker>("workers", id);
        const parentId = event.parentAgentId
          ? stableId(event.provider, event.instanceId, event.parentAgentId)
          : previous?.parentId;
        const parent = parentId
          ? this.get<Worker>("workers", parentId)
          : undefined;
        const query = {
          ...event,
          cwd: event.payload.cwd,
          repositoryRoot: event.payload.repositoryRoot,
        };
        let project = this.resolve(query, previous, parent, projects);
        if (project?.visibility === "excluded") {
          this.setRoute(query, project.id);
          exclusionChanged = true;
          return { status: "excluded", projectId: project.id };
        }
        const duplicate = this.db
          .prepare(
            "SELECT data FROM events WHERE provider = ? AND instance_id = ? AND id = ?",
          )
          .get(event.provider, event.instanceId, event.id) as DataRow | undefined;
        if (duplicate) {
          if (event.provider !== "codex" || !previous) return { status: "duplicate" };
          const saved = JSON.parse(duplicate.data) as EventRecord;
          if (saved.type !== event.type) return { status: "duplicate" };
          if (event.type === "task.completed" && !saved.payload.message && event.payload.message)
            saved.payload.message = event.payload.message;
          else if (event.type === "agent.metadata_updated" && saved.payload.planMode === undefined && event.payload.planMode !== undefined)
            saved.payload.planMode = event.payload.planMode;
          else return { status: "duplicate" };
          this.db.prepare("UPDATE events SET data = ? WHERE provider = ? AND instance_id = ? AND id = ?")
            .run(JSON.stringify(saved), event.provider, event.instanceId, event.id);
          this.putWorker(applyEvent(saved, previous, previous.projectId));
          return { status: "accepted", workerId: id, projectId: saved.projectId };
        }
        const presenceOnly = event.type.startsWith("provider.");
        if (!project && !presenceOnly) {
          project = this.discoveredProject(event);
          if (project) projects.push(project);
        }
        const delayed =
          previous &&
          (isCodexThreadMetadata(event) ||
            event.occurredAt < previous.lastObservedAt);
        if (project && !delayed) this.setRoute(query, project.id);
        if (
          presenceOnly ||
          (project?.visibility !== "hidden" && !isCodexThreadMetadata(event))
        )
          this.updatePresence(event);
        if (!presenceOnly) {
          this.putWorker(
            applyEvent(
              event,
              previous,
              (delayed ? previous.projectId : project?.id) ?? null,
            ),
          );
        }
        const coordination = event.type === "agent.message" || event.type === "agent.delegated";
        const recipient = coordination && recipientAgentId ? {
          provider: event.provider, instanceId: event.instanceId, sessionId: recipientAgentId,
        } : undefined;
        const counterpartyWorkerId = recipient && this.resolve(recipient, undefined, undefined, projects)?.visibility !== "excluded"
          ? stableId(recipient.provider, recipient.instanceId, recipient.sessionId) : undefined;
        const record: EventRecord = {
          ...event,
          projectId: project?.id,
          receivedAt,
          workerId: presenceOnly ? null : id,
          counterpartyWorkerId,
        };
        this.db
          .prepare(
            `INSERT INTO events (provider, instance_id, id, project_id, worker_id, occurred_at, data)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            event.provider,
            event.instanceId,
            event.id,
            project?.id ?? null,
            record.workerId,
            event.occurredAt,
            JSON.stringify(record),
          );
        return {
          status: "accepted",
          workerId: record.workerId ?? undefined,
          projectId: project?.id,
        };
      });
    });
    const results = transaction();
    if (exclusionChanged) this.writeExclusions();
    return results;
  }

  cleanScanState(input: unknown) {
    const state = input as
      | {
          version?: number;
          nextIndex?: number;
          files?: Record<string, { meta?: RouteQuery }>;
        }
      | undefined;
    if (state?.version !== 1 || !state.files) return;
    const files = Object.fromEntries(
      Object.entries(state.files).filter(([, file]) => {
        if (!file.meta?.sessionId) return false;
        return (
          this.resolve({ ...file.meta, provider: "codex", instanceId: "local" })
            ?.visibility !== "excluded"
        );
      }),
    );
    this.put("settings", "codexScanState", { ...state, files });
  }

  writeExclusions() {
    if (!this.exclusionsPath) return;
    const projects = this.list<Project>("projects").filter(
      (project) => project.visibility === "excluded",
    );
    const sessions = (
      this.db
        .prepare(
          `SELECT provider, instance_id AS instanceId, session_id AS sessionId, project_id AS projectId
      FROM routes`,
        )
        .all() as Array<RouteQuery & { projectId: string }>
    )
      .filter((session) =>
        projects.some((project) => project.id === session.projectId),
      )
      .map(({ provider, instanceId, sessionId }) => ({
        provider,
        instanceId,
        sessionId,
      }));
    const manifest = {
      version: 1,
      projects: projects.map(({ id, paths, repositoryRoots, rules }) => ({
        id,
        paths,
        repositoryRoots,
        rules,
      })),
      sessions,
    };
    const temporary = this.exclusionsPath + "." + randomUUID() + ".tmp";
    try {
      writeFileSync(temporary, JSON.stringify(manifest) + "\n", {
        mode: 0o600,
        flag: "wx",
      });
      renameSync(temporary, this.exclusionsPath);
    } catch (failure) {
      rmSync(temporary, { force: true });
      rmSync(this.exclusionsPath, { force: true });
      throw failure;
    }
  }

  prune(days = this.preferences().retentionDays, now = Date.now()) {
    const cutoff = new Date(now - days * 86_400_000).toISOString();
    this.db.prepare("DELETE FROM events WHERE occurred_at < ?").run(cutoff);
    this.db
      .prepare(
        `DELETE FROM events WHERE rowid IN (SELECT rowid FROM events
      ORDER BY occurred_at DESC LIMIT -1 OFFSET 50000)`,
      )
      .run();
  }

  presence() {
    return (
      this.db.prepare("SELECT data FROM presence").all() as DataRow[]
    ).map((row) => JSON.parse(row.data) as Presence);
  }

  private completionState(worker: Worker, projects: Project[]) {
    const latest = lastCompletion(worker);
    if (!latest) return;
    const current = (!latest.turnId || !worker.turnId || latest.turnId === worker.turnId)
      && (!worker.metadata.work || !isLater(worker.metadata.work, latest.clock))
      && (settledStatuses.has(worker.status) || worker.status === "unknown" || worker.status === "disconnected");
    const viewed = worker.readCompletionId === latest.id;
    if (worker.provider !== "codex") return { ...latest, current, viewed, unread: !viewed, nativeRead: undefined };

    let nativeRead = nativeCompletionRead(worker, latest);
    if (nativeRead === undefined && worker.parentId) {
      const seen = new Set([worker.id]);
      for (let parentId: string | null = worker.parentId; parentId && !seen.has(parentId);) {
        seen.add(parentId);
        const parent = this.visibleWorker(parentId, projects);
        if (!parent || parent.provider !== "codex" || parent.instanceId !== worker.instanceId) break;
        const parentCompletion = lastCompletion(parent);
        if (parentCompletion && parentCompletion.clock[0] >= latest.clock[0] && nativeCompletionRead(parent, parentCompletion) === true) {
          nativeRead = true;
          break;
        }
        parentId = parent.parentId;
      }
    }
    const unread = !(worker.type === "subagent" && viewed)
      && (nativeRead === undefined ? latest.clock[0] >= this.completionTrackingSince : !nativeRead);
    return { ...latest, current, viewed, unread, nativeRead };
  }

  private publicWorker(
    worker: Worker,
    models: Model[],
    projects: Project[],
    preferences: Preferences,
    now = Date.now(),
    latest = this.completionState(worker, projects),
  ) {
    const {
      current,
      metadata,
      adjustments,
      retiredTurnId,
      sessionModel,
      sessionReasoning,
      codexReadReceipt,
      planMode,
      attention,
      completion,
      readCompletionId,
      ...record
    } = worker;
    const projectId =
      adjustments.projectId === undefined
        ? worker.projectId
        : adjustments.projectId;
    const project = projects.find((entry) => entry.id === projectId);
    const sessionTitle = preferences.privacyMode
      ? null
      : (worker.sessionTitle ?? null);
    const fallback =
      worker.type === "subagent" ? "Codex subagent" : "Codex session";
    const sourceName =
      worker.provider !== "codex" || metadata.name
        ? worker.name
        : (sessionTitle ??
          (project && !preferences.privacyMode
            ? `${fallback} · ${project.name}`
            : fallback));
    const model = worker.model ?? sessionModel ?? null;
    const reasoning = worker.reasoning ?? sessionReasoning ?? null;
    const planning = planMode?.enabled && planMode.turnId === worker.turnId
      && worker.status !== "unknown" && !settledStatuses.has(worker.status) && !attentionStatuses.has(worker.status);
    const currentCompletion = latest?.current ? latest : undefined;
    const dismissedSubagent = worker.type === "subagent" && currentCompletion?.viewed;
    const departureElapsed = now - Date.parse(worker.since) >= preferences.departureMinutes * 60_000;
    const activeAttention = attention && ["waiting for human input", "blocked"].includes(worker.status) ? {
      kind: attention.kind,
      message: preferences.privacyMode ? null : attention.message,
      tool: preferences.privacyMode ? null : attention.tool,
    } : null;
    return {
      ...record,
      status: planning ? "planning" as const : worker.status,
      projectId,
      groupId: project?.groupId ?? null,
      name: adjustments.name ?? sourceName,
      task: preferences.privacyMode ? null : worker.task,
      sessionTitle,
      model,
      reasoning,
      attention: activeAttention,
      completion: latest ? {
        id: latest.id,
        message: preferences.privacyMode ? null : latest.message,
        current: latest.current,
        unread: latest.unread,
        viewed: latest.viewed,
      } : null,
      sessionUrl: preferences.privacyMode ? null : (worker.sessionUrl ?? (
        worker.provider === "codex" && worker.instanceId === "local"
        && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(worker.sessionId)
          ? `codex://threads/${worker.sessionId}` : null
      )),
      sourceStatus: preferences.privacyMode ? null : worker.sourceStatus,
      progress: preferences.privacyMode ? null : worker.progress,
      hidden: Boolean(adjustments.hidden),
      departed: worker.type !== "employee" && !(worker.provider === "codex" && currentCompletion?.unread) && (
        dismissedSubagent || currentCompletion?.nativeRead || worker.status === "inactive" ||
        (worker.status === "completed" && (worker.type === "subagent" || departureElapsed)) ||
        (["idle", "failed", "interrupted"].includes(worker.status) && departureElapsed)
      ),
      role: roleFor(worker),
      ...classify({ ...worker, model, reasoning }, models),
    };
  }

  private visibleWorker(id: string, projects: Project[]) {
    const worker = this.get<Worker>("workers", id);
    if (!worker || worker.adjustments.hidden) return;
    const privateProject = (projectId: string | null) => {
      const project = projects.find((entry) => entry.id === projectId);
      return projectId && (!project?.groupId || project.ignored || project.visibility !== "visible");
    };
    const projectId = projectOf(worker);
    if (privateProject(worker.projectId) || privateProject(projectId) || (!projectId && worker.type !== "employee")) return;
    return worker;
  }

  /**
   * One page of retained events, newest first. `before` is the last event of the page above.
   * `through` is the oldest event on screen. The page reaches back to it, or over everything still kept once it has expired.
   * `fresh` counts every retained event received after `since`, on any page.
   */
  workerHistory(id: string, preferences = this.preferences(), { before, since, through }: HistoryPage = {}) {
    const projects = this.list<Project>("projects");
    const worker = this.visibleWorker(id, projects);
    if (!worker) throw new ApiError(404, "Worker not found.");
    const privateProjects = projects
      .filter((project) => !project.groupId || project.ignored || project.visibility !== "visible")
      .map((project) => project.id);
    const from = before === undefined ? undefined
      : this.db.prepare("SELECT occurred_at AS at, rowid AS row FROM events WHERE worker_id = ? AND id = ?")
        .get(id, before) as { at: string; row: number } | undefined;
    if (before !== undefined && !from)
      throw new ApiError(410, "That part of the history is no longer kept. Reopen this worker to see what remains.");
    const reached = through === undefined ? 0 : (this.db.prepare(`SELECT count(*) AS total FROM events WHERE worker_id = ?
      AND (project_id IS NULL OR project_id NOT IN (SELECT value FROM json_each(?)))
      AND (occurred_at, rowid) >= (SELECT coalesce(max(occurred_at), ''), coalesce(max(rowid), 0) FROM events WHERE worker_id = ? AND id = ?)`)
      .get(id, JSON.stringify(privateProjects), id, through) as { total: number }).total;
    const length = Math.max(historyPage, reached);
    const rows = this.db.prepare(`SELECT data FROM events WHERE worker_id = ?
      AND (project_id IS NULL OR project_id NOT IN (SELECT value FROM json_each(?)))
      AND (? IS NULL OR (occurred_at, rowid) < (?, ?))
      ORDER BY occurred_at DESC, rowid DESC LIMIT ?`)
      .all(id, JSON.stringify(privateProjects), from?.at ?? null, from?.at ?? null, from?.row ?? null, length + 1) as DataRow[];
    const snapshot = this.publicWorker(worker, this.list<Model>("models"), projects, preferences);
    const visibility = new Map<string, boolean>();
    const isVisible = (id: string) => {
      if (!visibility.has(id)) visibility.set(id, Boolean(this.visibleWorker(id, projects)));
      return Boolean(visibility.get(id));
    };
    return {
      worker: { ...snapshot, parentId: worker.parentId && isVisible(worker.parentId) ? worker.parentId : null },
      events: rows.slice(0, length).map((row) => this.publicEvent(JSON.parse(row.data) as EventRecord, preferences, isVisible)),
      more: rows.length > length,
      fresh: since === undefined ? 0 : (this.db.prepare(`SELECT count(*) AS total FROM events WHERE worker_id = ?
        AND (project_id IS NULL OR project_id NOT IN (SELECT value FROM json_each(?)))
        AND json_extract(data, '$.receivedAt') > ?`).get(id, JSON.stringify(privateProjects), since) as { total: number }).total,
      together: before === undefined
        ? this.sharedHistory(id, projects, privateProjects, preferences).map<SharedHistory>(({ workers, ...pair }) =>
          ({ ...pair, worker: workers.find((other) => other.id !== id)! }))
        : [],
    };
  }

  /** Works out pairs from the kept events every time, so hiding, purging and retention need no clean-up here. */
  private sharedHistory(
    workerId: string | null,
    projects: Project[],
    privateProjects: string[],
    preferences: Preferences,
    within: string | null = null,
  ) {
    const models = this.list<Model>("models");
    const colleagues = new Map(this.list<Worker>("workers")
      .filter((worker) => this.visibleWorker(worker.id, projects))
      .map((worker) => [worker.id, worker]));
    const rows = this.db.prepare(`SELECT data FROM events INDEXED BY events_exchanges WHERE ${isExchange}
      AND (? IS NULL OR worker_id = ? OR json_extract(data, '$.counterpartyWorkerId') = ? OR json_extract(data, '$.type') = 'subagent.started' OR provider = 'dots')
      AND (project_id IS NULL OR project_id NOT IN (SELECT value FROM json_each(?)))
      AND (? IS NULL OR project_id = ?)
      ORDER BY occurred_at DESC, rowid DESC`)
      .all(workerId, workerId, workerId, JSON.stringify(privateProjects), within, within) as DataRow[];
    // Where the other worker was: their last event by then, or their first one after it.
    const whereabouts = this.db.prepare(`SELECT coalesce(
      (SELECT project_id FROM events WHERE worker_id = ? AND occurred_at <= ? ORDER BY occurred_at DESC LIMIT 1),
      (SELECT project_id FROM events WHERE worker_id = ? AND occurred_at > ? ORDER BY occurred_at LIMIT 1)) AS projectId`);
    const exchanges = rows.flatMap(({ data }) => {
      const event = this.publicEvent(JSON.parse(data) as EventRecord, preferences, (other) => colleagues.has(other));
      const parentId = event.parentAgentId ? stableId(event.provider, event.instanceId, event.parentAgentId) : null;
      const exchange = toExchange(event, parentId);
      if (!exchange || (workerId && exchange.from !== workerId && exchange.to !== workerId)) return [];
      const other = colleagues.get(exchange.from === event.workerId ? exchange.to : exchange.from);
      if (!other || !colleagues.has(event.workerId!)) return [];
      const at = event.occurredAt;
      const { projectId } = whereabouts.get(other.id, at, other.id, at) as { projectId: string | null };
      return event.projectId && event.projectId === (projectId ?? projectOf(other)) ? [exchange] : [];
    });
    const name = (id: string) => this.publicWorker(colleagues.get(id)!, models, projects, preferences).name;
    return pairExchanges(exchanges).map(({ ids, ...pair }) => ({
      ...pair,
      workers: ids.map((id) => ({ id, name: name(id) })),
    }));
  }

  /** The projects behind one floor, or behind every floor you can see. */
  private floorScope(projectId: string | null) {
    const projects = this.list<Project>("projects");
    const privateProjects = projects
      .filter((project) => !project.groupId || project.ignored || project.visibility !== "visible")
      .map((project) => project.id);
    if (projectId && (privateProjects.includes(projectId) || !projects.some((project) => project.id === projectId)))
      throw new ApiError(404, "That floor is not available.");
    return { projects, privateProjects };
  }

  /** Who worked together on one floor, or on every floor you can see. */
  workedTogether(projectId: string | null, preferences = this.preferences()) {
    const { projects, privateProjects } = this.floorScope(projectId);
    return this.sharedHistory(null, projects, privateProjects, preferences, projectId);
  }

  /** What changed since an instant, on one floor or on every floor you can see. */
  changedSince({ projectId, since }: { projectId: string | null; since: string | null }, preferences = this.preferences()) {
    const { projects, privateProjects } = this.floorScope(projectId);
    const models = this.list<Model>("models");
    const visible = new Map(this.list<Worker>("workers").flatMap((worker) => {
      return this.visibleWorker(worker.id, projects) ? [[worker.id, worker] as const] : [];
    }));
    const kept = `worker_id IN (SELECT value FROM json_each(?)) AND (? IS NULL OR project_id = ?)
      AND (project_id IS NULL OR project_id NOT IN (SELECT value FROM json_each(?)))`;
    const scope = [JSON.stringify([...visible.keys()]), projectId, projectId, JSON.stringify(privateProjects)];
    const news = `${kept} AND json_extract(data, '$.type') IN (SELECT value FROM json_each(?)) AND json_extract(data, '$.receivedAt') > ?`;
    const newsArguments = [...scope, JSON.stringify(newsTypes), since ?? ""];
    const rows = this.db.prepare(`SELECT data FROM events WHERE ${news} ORDER BY occurred_at DESC, rowid DESC LIMIT ${newsLimit}`)
      .all(...newsArguments) as DataRow[];
    const total = this.db.prepare(`SELECT count(*) AS total FROM events WHERE ${news}`).get(...newsArguments) as { total: number };
    const seen = this.db.prepare(`SELECT max(json_extract(data, '$.receivedAt')) AS at FROM events WHERE ${kept}`).get(...scope) as { at: string | null };
    return {
      total: total.total,
      items: rows.map(({ data }) => {
        const { id, type, occurredAt, payload, workerId } = this.publicEvent(JSON.parse(data) as EventRecord, preferences, () => false);
        const worker = this.publicWorker(visible.get(workerId!)!, models, projects, preferences);
        return { id, type, occurredAt, message: "message" in payload ? payload.message ?? null : null, worker: { id: worker.id, name: worker.name } };
      }),
      seenTo: seen.at,
    };
  }

  markWorkerRead(id: string, completionId?: string) {
    const projects = this.list<Project>("projects");
    const worker = this.visibleWorker(id, projects);
    if (!worker) throw new ApiError(404, "Worker not found.");
    const latest = this.completionState(worker, projects);
    const codexSubagent = worker.provider === "codex" && worker.type === "subagent";
    if (!latest || (completionId && completionId !== latest.id)
      || (codexSubagent && (!latest.current || completionId !== latest.id)))
      return { read: false, viewed: false };
    if (!latest.viewed) {
      worker.readCompletionId = latest.id;
      this.putWorker(worker);
    }
    return { read: worker.provider !== "codex" || codexSubagent || !latest.unread, viewed: true };
  }

  private publicEvent(event: EventRecord, preferences: Preferences, isVisible: (id: string) => boolean) {
    const { codexReadReceipt, ...payload } = event.payload;
    const coordinationTable = event.provider === "dots" && (event.type === "agent.message" ? "messages"
      : event.type === "agent.delegated" ? "assignments" : undefined);
    const counterparty = event.counterpartyWorkerId ?? (coordinationTable && event.correlationId
      ? this.get<{ sender: string; recipient: string }>(coordinationTable, event.correlationId)
      : undefined);
    const recipient = typeof counterparty === "string" ? counterparty
      : counterparty?.sender === event.workerId ? counterparty?.recipient : undefined;
    return {
      ...event,
      parentAgentId: event.parentAgentId && isVisible(stableId(event.provider, event.instanceId, event.parentAgentId))
        ? event.parentAgentId : undefined,
      counterpartyWorkerId: recipient && isVisible(recipient) ? recipient : undefined,
      payload: preferences.privacyMode
        ? { status: payload.status, role: payload.role, model: payload.model, reasoning: payload.reasoning }
        : payload,
    };
  }

  visibilityLastSeen() {
    const projects = new Set(
      this.list<Project>("projects")
        .filter(
          (project) =>
            project.groupId &&
            project.visibility === "visible" &&
            !project.ignored,
        )
        .map((project) => project.id),
    );
    const latest = new Map<string, string>();
    for (const worker of this.list<Worker>("workers")) {
      if (
        worker.adjustments.hidden ||
        (worker.projectId && !projects.has(worker.projectId))
      )
        continue;
      const projectId =
        worker.adjustments.projectId === undefined
          ? worker.projectId
          : worker.adjustments.projectId;
      if (projectId ? !projects.has(projectId) : worker.type !== "employee")
        continue;
      const last = latest.get(worker.provider);
      if (!last || worker.lastObservedAt > last)
        latest.set(worker.provider, worker.lastObservedAt);
    }
    return latest;
  }

  office(
    preferences = this.preferences(),
    now = Date.now(),
    includeHiddenWorkers = false,
  ) {
    const groups = this.list<Group>("groups").sort(
      (a, b) => a.order - b.order || a.name.localeCompare(b.name),
    );
    const projects = this.list<Project>("projects").sort(
      (a, b) => a.order - b.order || a.name.localeCompare(b.name),
    );
    const models = this.list<Model>("models");
    const presence = this.presence();
    const groupScope = new Set<string>();
    if (preferences.soloGroupId) {
      groupScope.add(preferences.soloGroupId);
      for (let size = -1; size !== groupScope.size;) {
        size = groupScope.size;
        for (const group of groups) {
          if (group.parentId && groupScope.has(group.parentId))
            groupScope.add(group.id);
        }
      }
    }
    const allowedSourceProjects = new Set<string>();
    const visibleProjects = new Set<string>();
    const scopeProjects = new Set<string>();
    const privateProjectIds = new Set<string>();
    for (const project of projects) {
      if (project.ignored || project.visibility !== "visible") {
        privateProjectIds.add(project.id);
        continue;
      }
      allowedSourceProjects.add(project.id);
      if (!project.groupId) {
        privateProjectIds.add(project.id);
        continue;
      }
      visibleProjects.add(project.id);
      if ((!preferences.soloProjectId || preferences.soloProjectId === project.id) &&
          (!groupScope.size || groupScope.has(project.groupId))) {
        scopeProjects.add(project.id);
      }
    }
    const workers = this.list<Worker>("workers")
      .filter((worker) => {
        const projectId =
          worker.adjustments.projectId === undefined
            ? worker.projectId
            : worker.adjustments.projectId;
        return (
          (includeHiddenWorkers || !worker.adjustments.hidden) &&
          (!worker.projectId || allowedSourceProjects.has(worker.projectId)) &&
          (projectId
            ? (includeHiddenWorkers ? visibleProjects : scopeProjects).has(projectId)
            : worker.type === "employee" && (includeHiddenWorkers ||
                (!preferences.soloProjectId && !preferences.soloGroupId)))
        );
      })
      .map((worker) => {
        const latest = this.completionState(worker, projects);
        const provider = presence.find(
          (entry) =>
            entry.provider === worker.provider &&
            entry.instanceId === worker.instanceId,
        );
        if (
          provider?.status === "disconnected" &&
          !["inactive", "completed"].includes(worker.status)
        ) {
          worker = {
            ...worker,
            status: "disconnected",
            since: provider.lastSeenAt,
            sourceStatus: "provider.disconnected",
            provenance: "observed",
            confidence: 1,
          };
        } else if (
          !settledStatuses.has(worker.status) &&
          !attentionStatuses.has(worker.status)
        ) {
          const expiry =
            Date.parse(worker.lastObservedAt) +
            preferences.departureMinutes * 60_000;
          if (now >= expiry) {
            worker = {
              ...worker,
              status: worker.type === "employee" ? "idle" : "inactive",
              since: new Date(expiry).toISOString(),
              provenance: "inferred",
              confidence: 0.6,
            };
          }
        }
        return this.publicWorker(worker, models, projects, preferences, now, latest);
      })
      .filter(
        (worker) =>
          includeHiddenWorkers ||
          ((!preferences.hideCompleted || worker.status !== "completed") &&
            (!preferences.hideInactive ||
              !["idle", "inactive", "unknown"].includes(worker.status)) &&
            (!preferences.attentionOnly ||
              attentionStatuses.has(worker.status))),
      );
    const visibleWorkers = new Set(workers.map((worker) => worker.id));
    const feed = this.db.prepare(`SELECT data FROM events
      WHERE worker_id IN (SELECT value FROM json_each(?))
        AND (project_id IS NULL OR project_id NOT IN (SELECT value FROM json_each(?)))
      ORDER BY occurred_at DESC, rowid DESC LIMIT 250`);
    const events = (
      feed.all(
        JSON.stringify([...visibleWorkers]),
        JSON.stringify([...privateProjectIds]),
      ) as DataRow[]
    )
      .map((row) => JSON.parse(row.data) as EventRecord)
      .map((event) => this.publicEvent(event, preferences, (id) => visibleWorkers.has(id)));
    return {
      groups,
      models,
      events,
      workers: workers.map((worker) => ({
        ...worker,
        parentId:
          worker.parentId && visibleWorkers.has(worker.parentId)
            ? worker.parentId
            : null,
      })),
      projects: preferences.privacyMode
        ? projects.map((project) => ({
            ...project,
            paths: [],
            repositoryRoots: [],
            rules: [],
          }))
        : projects,
    };
  }

  seed(groups: Group[], projects: Project[], models: Model[]) {
    this.db.transaction(() => {
      for (const group of groups) this.saveGroup(groupSchema.parse(group));
      for (const project of projects)
        this.put("projects", project.id, projectSchema.parse(project));
      for (const model of models) this.saveModel(modelSchema.parse(model));
    })();
  }
}

export function safeEmployeeName(name: string) {
  return cleanText(name) || "Agent";
}
