import type Phaser from "phaser";
import { buildOrganisationTree, isProjectVisible } from "./organisation";
import { isLight, type Light } from "./office-hours";
import { recall, remember } from "./remembered";
import { buildTower, whoNeedsMe } from "./tower";
import type {
  Appearance,
  EventRecord,
  Group,
  Model,
  Preferences,
  Project,
  Worker,
} from "../../server/domain";
export type OfficeWorker = Omit<
  Worker,
  "current" | "metadata" | "adjustments" | "role" | "attention" | "completion"
> & {
  attention?: {kind: "question" | "approval"; message: string | null; tool: string | null} | null;
  completion?: {id: string; message: string | null; unread: boolean; current?: boolean} | null;
  groupId: string | null;
  role: string;
  workerClass: string;
  rank: string;
  modelFamily: string | null;
  appearance: Appearance;
  hidden: boolean;
  departed: boolean;
};
export type OfficeState = {
  groups: Group[];
  projects: Project[];
  workers: OfficeWorker[];
  events: EventRecord[];
  models: Model[];
  preferences: Preferences;
  integrations: Array<{
    id: string;
    name: string;
    status: string;
    lastSeenAt: string | null;
    capabilities: string[];
    detail: string | null;
  }>;
  demo: { playing: boolean; speed: number; position: number; duration: number };
};
export type ClientSnapshot = {
  state: OfficeState | null;
  config: OfficeState | null;
  connected: boolean;
  scopeId: string | null;
  selectedProjectId: string | null;
  towerEnabled: boolean;
  /** The time of day the rooms show. */
  light: Light;
  /** On the ground floor, where nobody works. selectedProjectId keeps the last floor. */
  inLobby: boolean;
  error: string | null;
};
const towerKey = "quarter-tower-view";
const lightKey = "quarter-light";
const scopeKey = (mode: string) => "quarter-office-" + mode;
function readLight(): Light {
  const saved = recall(lightKey);
  return isLight(saved) ? saved : "clock";
}
export class OfficeClient {
  private snapshot: ClientSnapshot = {
    state: null,
    config: null,
    connected: false,
    scopeId: null,
    selectedProjectId: null,
    towerEnabled: recall(towerKey) === "on",
    light: readLight(),
    inLobby: false,
    error: null,
  };
  private listeners = new Set<() => void>();
  private socket?: WebSocket;
  private retry?: ReturnType<typeof setTimeout>;
  private disposed = false;
  private sequence = 0;
  private trip = 0;
  private configSequence = 0;
  private backoff = 1000;
  private ready = false;
  constructor(private game: Phaser.Game) {
    game.events.on("room-control", this.control);
    game.events.on("room-select", this.onRoomSelect);
    game.events.on("office-ready", this.onReady);
    void this.refresh();
    this.connect();
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;
  private publish(change: Partial<ClientSnapshot>) {
    this.snapshot = { ...this.snapshot, ...change };
    for (const f of this.listeners) f();
  }
  private onReady = () => {
    this.ready = true;
    this.emit();
  };
  private emit() {
    if (!this.ready) return;
    if (this.snapshot.state)
      this.game.events.emit("office-state", {
        state: this.snapshot.state,
        scopeId: this.snapshot.scopeId,
        projectId: this.snapshot.selectedProjectId,
        lobby: this.snapshot.inLobby,
        connection: this.snapshot.connected,
      });
    this.game.events.emit("office-connection", this.snapshot.connected);
    const state = this.snapshot.state;
    if (state) {
      const tree = buildOrganisationTree(state.groups, state.projects);
      const selected = state.projects.find(
        (p) => p.id === this.snapshot.selectedProjectId,
      );
      const office = tree.find((o) =>
        o.projects.some((p) => p.id === selected?.id),
      );
      const tower = buildTower(state);
      this.game.events.emit("office-navigation", {
        offices: tower.map((building) => ({
          id: building.id,
          name: building.name,
          projects: building.storeys.map((storey) => ({
            id: storey.id,
            name: storey.name,
            groupId: storey.groupId,
            agentCount: storey.bays.length,
          })),
        })),
        currentProjectId:
          selected && isProjectVisible(selected) ? selected.id : null,
        currentOfficeId: office?.id ?? null,
        privacyMode: state.preferences.privacyMode,
        towerEnabled: this.snapshot.towerEnabled,
        light: this.snapshot.light,
        lobby: this.snapshot.inLobby ? { waiting: whoNeedsMe(tower, state.workers).length } : null,
      });
    }
  }
  private accept(state: OfficeState) {
    ++this.configSequence;
    if (
      !Array.isArray(state.groups) ||
      !Array.isArray(state.workers) ||
      !state.preferences
    )
      return;
    const changedMode = this.snapshot.state === null;
    state = { ...state, preferences: { ...state.preferences, mode: "real" } };
    let selected = this.snapshot.selectedProjectId;
    if (changedMode) {
      try {
        selected = localStorage.getItem("quarter-selected-project");
      } catch {}
    }
    if (!selected || !state.projects.some((p) => p.id === selected)) {
      selected =
        state.projects.find(
          (p) =>
            p.groupId &&
            isProjectVisible(p) &&
            state.workers.some((w) => w.projectId === p.id && !w.departed),
        )?.id ||
        state.projects.find((p) => p.groupId && isProjectVisible(p))?.id ||
        null;
    }
    const selectedProject = state.projects.find((p) => p.id === selected);
    const rememberedScope = changedMode
      ? recall(scopeKey(state.preferences.mode))
      : this.snapshot.scopeId;
    this.publish({
      state,
      config:
        state.preferences.mode === "real"
          ? state
          : this.snapshot.config
            ? {
                ...this.snapshot.config,
                preferences: { ...state.preferences, mode: "real" },
              }
            : null,
      scopeId:
        selectedProject?.groupId ??
        (state.groups.some((g) => g.id === rememberedScope)
          ? rememberedScope
          : null),
      selectedProjectId: selected,
      error: null,
    });
    this.emit();
  }
  async request<T = unknown>(
    path: string,
    body?: unknown,
    method = "POST",
    signal = AbortSignal.timeout(10000),
  ): Promise<T> {
    const response = await fetch("/api/" + path, {
      method: body === undefined ? "GET" : method,
      headers:
        body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
    if (response.status === 204) return undefined as T;
    const content = await response.text();
    let data: unknown;
    try {
      data = JSON.parse(content);
    } catch {
      throw new Error(response.ok
        ? "The local service returned an incomplete response. Please try again."
        : `The local service could not complete this request (HTTP ${response.status}). Please try again.`);
    }
    if (!response.ok) {
      const failure = data && typeof data === "object" ? data as {error?: unknown; details?: unknown} : {};
      const details = Array.isArray(failure.details) ? failure.details.filter((item): item is string => typeof item === "string") : [];
      throw new Error([typeof failure.error === "string" ? failure.error : "Request failed", ...details].join(" "));
    }
    return data as T;
  }
  async refresh() {
    const seq = ++this.sequence;
    try {
      const state = await this.request<OfficeState>("state?mode=real");
      if (seq === this.sequence && !this.disposed) this.accept(state);
    } catch (e) {
      if (!this.disposed)
        this.publish({
          error: e instanceof Error ? e.message : "Local service unavailable",
        });
    }
  }
  async loadConfig() {
    const sequence = ++this.configSequence;
    const config = await this.request<OfficeState>("state?mode=real");
    if (sequence === this.configSequence && !this.disposed) this.publish({ config });
    return config;
  }
  async mutate(path: string, body: unknown, method = "POST") {
    try {
      const result = await this.request(path, body, method);
      await Promise.all([this.refresh(), this.loadConfig()]);
      return result;
    } catch (e) {
      this.publish({
        error: e instanceof Error ? e.message : "Could not save",
      });
      throw e;
    }
  }
  setScope(id: string | null) {
    this.trip++;
    this.publish({
      scopeId: id,
      inLobby: false,
      selectedProjectId:
        this.snapshot.state?.projects.find(
          (p) => p.groupId === id && isProjectVisible(p),
        )?.id || null,
    });
    try {
      const key =
        "quarter-office-" + (this.snapshot.state?.preferences.mode || "demo");
      id ? localStorage.setItem(key, id) : localStorage.removeItem(key);
    } catch {}
    this.emit();
  }
  async setMode(mode: "real" | "demo") {
    if (mode !== "real")
      throw new Error("This app observes real integrations only.");
    await this.mutate("preferences", { mode: "real" }, "PATCH");
  }
  setTowerEnabled(towerEnabled: boolean) {
    remember(towerKey, towerEnabled ? "on" : "off");
    this.publish({ towerEnabled, inLobby: this.snapshot.inLobby && towerEnabled });
    this.emit();
  }
  setLight(light: Light) {
    remember(lightKey, light);
    this.publish({ light });
    this.emit();
  }
  enterLobby() {
    if (!this.snapshot.towerEnabled) return;
    this.trip++;
    this.publish({ inLobby: true });
    this.emit();
    this.game.events.emit("room-control", "menu-close");
  }
  /** Resolves false when a later floor choice overtook this one. */
  async enterProject(id: string): Promise<boolean> {
    const state = this.snapshot.state || this.snapshot.config;
    const project = state?.projects.find((p) => p.id === id);
    if (!project?.groupId || project.ignored || project.visibility === "excluded")
      throw new Error("Include and assign this project before entering it.");
    const trip = ++this.trip;
    if (project.visibility === "hidden")
      await this.mutate("projects/visibility", {ids: [project.id], visibility: "visible"}, "PATCH");
    if (
      state?.preferences.soloGroupId ||
      (state?.preferences.soloProjectId &&
        state.preferences.soloProjectId !== id)
    )
      await this.mutate(
        "preferences",
        { soloGroupId: null, soloProjectId: null },
        "PATCH",
      );
    if (trip !== this.trip) return false;
    this.publish({ scopeId: project.groupId, selectedProjectId: id, inLobby: false });
    remember("quarter-selected-project", id);
    this.emit();
    this.game.events.emit("room-control", "menu-close");
    return true;
  }
  async enterOffice(id: string) {
    const state = this.snapshot.state;
    if (!state) return;
    const office = buildOrganisationTree(state.groups, state.projects).find(
      (o) => o.id === id,
    );
    const project = office?.projects.find(
      (p) => p.groupId && isProjectVisible(p),
    );
    if (project) await this.enterProject(project.id);
  }
  async focus(worker: OfficeWorker): Promise<boolean> {
    if (worker.projectId) {
      if (!(await this.enterProject(worker.projectId))) return false;
    } else this.setScope(worker.groupId);
    this.game.events.emit("office-focus", worker.id);
    this.game.events.emit("room-control", "menu-close");
    return true;
  }
  clearError() {
    this.publish({ error: null });
  }
  /** Choosing someone in the room overtakes a trip still on its way to another floor. */
  private onRoomSelect = (worker: object | null) => void (worker && this.trip++);
  private control = (key: string) => {
    if (key === "lobby") this.enterLobby();
    if (key.startsWith("project:"))
      void this.enterProject(key.slice(8)).catch((e) =>
        this.publish({ error: e.message }),
      );
    if (key.startsWith("office:"))
      void this.enterOffice(key.slice(7)).catch((e) =>
        this.publish({ error: e.message }),
      );
  };
  private connect() {
    if (this.disposed) return;
    const socket = new WebSocket(
      `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?mode=real`,
    );
    this.socket = socket;
    socket.onopen = () => {
      this.backoff = 1000;
      this.publish({ connected: true });
      this.emit();
    };
    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        if (message.type === "state") {
          ++this.sequence;
          this.accept(message.state);
        }
      } catch {}
    };
    socket.onerror = () => socket.close();
    socket.onclose = () => {
      if (this.disposed) return;
      this.publish({ connected: false });
      this.emit();
      this.retry = setTimeout(() => this.connect(), this.backoff);
      this.backoff = Math.min(this.backoff * 2, 10000);
    };
  }
  dispose() {
    this.disposed = true;
    clearTimeout(this.retry);
    this.socket?.close();
    this.listeners.clear();
    this.game.events.off("room-control", this.control);
    this.game.events.off("room-select", this.onRoomSelect);
    this.game.events.off("office-ready", this.onReady);
  }
}
