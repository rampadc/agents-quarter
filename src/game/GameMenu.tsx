import { confirmDismiss } from "./dismiss-dialog";
import { ProjectPattern } from "./ProjectPattern";
import { pendingUpdates, dismissUpdates } from "./dismiss";
import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type Phaser from "phaser";
import type { OfficeClient, OfficeWorker } from "./client";
import type { EventRecord, Project } from "../../server/domain";
import { displayWorkerState } from "./simulation";
import { stoppedReason, hasUnreadCompletion } from "./worker-details";
import { buildOrganisationTree, isProjectVisible } from "./organisation";
import { OrganisationTree } from "./OrganisationTree";
type Tab = "offices" | "projects" | "crew" | "models" | "settings" | "connect";
type Editor =
  | { kind: "project"; value: Partial<Project> }
  | { kind: "worker"; value: OfficeWorker };
const tabs: Array<[Tab, string]> = [
  ["offices", "Offices"],
  ["projects", "Projects & inbox"],
  ["crew", "Crew & attention"],
  ["models", "Models"],
  ["settings", "Settings"],
  ["connect", "Connections"],
];
export function GameMenu({
  game,
  client,
  tower,
}: {
  game?: Phaser.Game;
  tower?: {close:()=>void,visit:(id:string, worker?:string)=>void};
  client: OfficeClient;
}) {
  const live = useSyncExternalStore(client.subscribe, client.getSnapshot),
    [open, setOpen] = useState(!!tower),
    [tab, setTab] = useState<Tab>("offices"),
    [editor, setEditor] = useState<Editor | null>(null),
    [inspectId, setInspectId] = useState<string | null>(null),
    [journal, setJournal] = useState<{worker: OfficeWorker; events: EventRecord[]} | null>(null),
    [journalError, setJournalError] = useState(""),
    [busy, setBusy] = useState(false),
    [pendingVisibility, setPendingVisibility] = useState<Record<string, Project["visibility"]>>({}),
    [error, setError] = useState(""),
    [health, setHealth] = useState<any>(null),
    [people, setPeople] = useState<OfficeWorker[] | null>(null),
    [confirmDelete, setConfirmDelete] = useState<{
      id: string;
      name: string;
    } | null>(null);
  const frame = useRef<HTMLDivElement>(null),
    previousFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onControl = (key: string) => {
      if (key === "manage") {
        setOpen((v) => !v);
        setEditor(null);
        setInspectId(null);
        setError("");
      }
      if (key.startsWith("inspect:")) {
        setInspectId(key.slice(8));
        setEditor(null);
        setOpen(true);
        setTab("crew");
      }
      if (key === "menu-close") setOpen(false);
      if (key === "floors") {
        setTab("offices");
        setEditor(null);
        setInspectId(null);
        setOpen(true);
      }
      if (key === "attention" || key === "notifications") {
        setInspectId(null);
        setEditor(null);
        setTab("crew");
        setOpen(true);
      }
    };
    game?.events.on("room-control", onControl);
    return () => {
      game?.events.off("room-control", onControl);
    };
  }, [game]);
  useEffect(() => {
    for (const key of ["office", "hud"]) {
      const scene = game?.scene.getScene(key);
      if (scene?.input) {
        scene.input.enabled = !open;
        if (scene.input.keyboard) scene.input.keyboard.enabled = !open;
      }
    }
    if (!open) {
      previousFocus.current?.focus();
      return;
    }
    previousFocus.current = document.activeElement as HTMLElement;
    frame.current?.focus();
    void client.loadConfig().catch((e) => setError(e.message));
    const key = (e: KeyboardEvent) => {
      if (document.querySelector("dialog.clear-notices[open]")) return;
      if (e.code === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (confirmDelete) setConfirmDelete(null);
        else if (editor) setEditor(null);
        else if (inspectId) setInspectId(null);
        else setOpen(false);
      }
      if (e.key === "Tab") {
        const nodes = frame.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]",
        );
        if (!nodes?.length) return;
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (e.shiftKey && (frame.current?.getRootNode() as Document|ShadowRoot)?.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (frame.current?.getRootNode() as Document|ShadowRoot)?.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [open, editor, inspectId, confirmDelete, game, client]);
  useEffect(() => {
    if (open && tab === "connect")
      void client
        .request("integrations/codex")
        .then(setHealth)
        .catch((e) => setError(e.message));
    if (open && tab === "crew") setPeople(null);
  }, [open, tab, client]);
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => {
      void client.loadConfig().catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [open, client]);
  useEffect(() => {
    if (!open || !inspectId) return;
    let active = true;
    setJournal(null);
    setJournalError("");
    void client.request<{worker: OfficeWorker; events: EventRecord[]}>(`workers/${encodeURIComponent(inspectId)}/history`)
      .then(async (data) => {
        if (!active) return;
        setJournal(data);
        if (data.worker.provider !== "codex" && data.worker.completion?.unread) await client.mutate(`workers/${encodeURIComponent(inspectId)}/read`, {id: data.worker.completion.id});
      })
      .catch((e) => { if (active) setJournalError(e.message); });
    return () => { active = false; };
  }, [open, inspectId, client]);
  useEffect(()=>{if(!open)tower?.close()},[open,tower]);
  if (!open) return null;
  async function focusWorker(worker:OfficeWorker){
    await client.focus(worker);
    tower?.visit(worker.projectId??"",worker.id);
  }
  const state = live.state,
    config = live.config,
    groups = config?.groups || [],
    projects = (config?.projects || []).map((project) => pendingVisibility[project.id] ? {...project, visibility: pendingVisibility[project.id]} : project),
    offices = buildOrganisationTree(groups, projects),
    workers = people || config?.workers || [],
    privacy = !!(
      state?.preferences.privacyMode ?? config?.preferences.privacyMode
    );
  const pending = pendingUpdates(workers);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      const result = await action();
      return result;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not complete action");
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function loadPeople() {
    const data = await client.request<OfficeWorker[]>("workers?includeHidden=true");
    if (!Array.isArray(data)) throw new Error("The local service did not return the agent list. Please try again.");
    setPeople(data);
  }
  const assignedOfficeId = (projectId?: string) =>
    offices.find((office) =>
      office.projects.some((project) => project.id === projectId),
    )?.id ?? "";
  const officeOptions = offices.map(
    (office) =>
      office.id && (
        <option key={office.id} value={office.id}>
          {office.name}
        </option>
      ),
  );
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const name = typeof data.name === "string" ? data.name : undefined;
      let result: unknown;
      if (editor.kind === "project") {
        const { value } = editor;
        const groupId =
          data.officeId === assignedOfficeId(value.id)
            ? (value.groupId ?? null)
            : String(data.officeId) || null;
        const paths = (key: string) =>
          String(data[key] ?? "")
            .split("\n")
            .map((path) => path.trim())
            .filter(Boolean);
        const changes = {
          name,
          groupId,
          order: Number(data.order || 0),
          visibility: data.visibility,
          color: data.color,
          icon: data.icon,
          ignored: data.ignored === "on",
          purge: data.purge === "on",
          ...(privacy
            ? {}
            : {
                paths: paths("paths"),
                repositoryRoots: paths("repositoryRoots"),
                rules: JSON.parse(String(data.rules || "[]")),
              }),
        };
        result = await run(() =>
          client.mutate(
            value.id ? "projects/" + encodeURIComponent(value.id) : "projects",
            changes,
            value.id ? "PATCH" : "POST",
          ),
        );
      } else {
        const appearance = {
          skin: Number(data.skin || 0),
          hair: Number(data.hair || 0),
          clothing: Number(data.clothing || 0),
        };
        result = await run(() =>
          client.mutate(
            "workers/" + encodeURIComponent(editor.value.id),
            { ...(name !== editor.value.name ? { name } : {}), appearance },
            "PATCH",
          ),
        );
      }
      if (result !== false) {
        setEditor(null);
        if (people)
          await loadPeople();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid editor value");
    }
  }
  const edit = (editor: Editor) => {
    setError("");
    setInspectId(null);
    setEditor(editor);
  };
  const projectName = (id: string | null) =>
    id
      ? privacy
        ? "Private project"
        : (projects.find((project) => project.id === id)?.name ?? "Unassigned")
      : "Unassigned";
  const inspectSource = config ?? state;
  const inspected =
    inspectSource?.workers.find((worker) => worker.id === inspectId) ??
    workers.find((worker) => worker.id === inspectId) ??
    (journal?.worker.id === inspectId ? journal.worker : null);
  const originalSession = inspected?.type === "subagent"
    ? inspectSource?.workers.find((worker) => worker.id === inspected.parentId)?.sessionUrl
    : inspected?.sessionUrl;
  const changeVisibility = (projects: Project[], visible: boolean) => {
    const visibility = visible ? "visible" : "hidden";
    const ids = projects.filter((project) => project.visibility !== visibility).map((project) => project.id);
    setPendingVisibility(Object.fromEntries(ids.map((id) => [id, visibility])));
    return run(async () => {
      try {
        if (ids.length) await client.mutate("projects/visibility", { ids, visibility }, "PATCH");
      } finally {
        setPendingVisibility({});
      }
    });
  };
  return (
    <div
      className="game-menu-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          setOpen(false);
          setEditor(null);
        }
      }}
    >
      <div
        className="game-menu"
        ref={frame}
        role="dialog"
        aria-modal="true"
        aria-labelledby="menu-title"
        tabIndex={-1}
      >
        <header className="game-menu-heading">
          <div>
            <span className="menu-kicker">{tower ? "AGENTS TOWER" : "AGENTS QUARTER"} · OFFICE BOOK</span>
            <h1 id="menu-title">
              {editor
                ? `${editor.value.id ? "Edit" : "New"} ${editor.kind}`
                : "Your quarter"}
            </h1>
          </div>
          <button
            className="menu-close"
            aria-label={editor ? "Close editor" : "Close office menu"}
            onClick={() => (editor ? setEditor(null) : setOpen(false))}
          >
            ×
          </button>
        </header>
        {!editor && (
          <nav className="game-menu-tabs" aria-label="Office book pages">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                aria-current={id === tab ? "page" : undefined}
                onClick={() => {
                  setTab(id);
                  setInspectId(null);
                  setError("");
                }}
              >
                {label}
              </button>
            ))}
          </nav>
        )}
        <div className="game-menu-content">
          {(error || live.error) && (
            <div role="alert" className="menu-error">
              {error || live.error}
              <button
                onClick={() => {
                  setError("");
                  client.clearError();
                }}
              >
                Dismiss
              </button>
            </div>
          )}
          {inspectId && !inspected && !editor && <section className="worker-journal"><button onClick={() => setInspectId(null)}>← Back to crew</button><h2>Agent history</h2><p role="status">{journalError || "Loading agent details…"}</p></section>}
          {inspected && !editor ? (
            <section className="worker-journal">
              <button onClick={() => setInspectId(null)}>← Back to crew</button>
              <h2>{inspected.name}</h2>
              <p className="menu-note">
                {inspected.provenance} provider metadata ·{" "}
                {Math.round(inspected.confidence * 100)}% confidence
              </p>
              <dl className="capabilities">
                {[
                  ["Activity", displayWorkerState(inspected)],
                  ...(stoppedReason(inspected.status) ? [["Stopped reason", stoppedReason(inspected.status)]] : []),
                  [
                    "Chat title",
                    privacy
                      ? "Concealed in privacy mode"
                      : (inspected.sessionTitle ?? "Not exposed"),
                  ],
                  [
                    "Task",
                    privacy
                      ? "Concealed in privacy mode"
                      : inspected.task || inspected.sessionTitle ||
                        "Task title unavailable",
                  ],
                  ["Project", projectName(inspected.projectId)],
                  ["Provider", inspected.provider],
                  ["Model", inspected.model ?? "Not exposed"],
                  ["Reasoning", inspected.reasoning ?? "Not exposed"],
                  [
                    "Worker type",
                    inspected.type === "contractor"
                      ? inspected.provider === "claude-code" ? "Claude Code session" : inspected.provider === "codex" ? "Codex session" : "Session"
                      : inspected.type === "subagent"
                        ? "Subagent"
                        : "Persistent assistant",
                  ],
                  [
                    "Last seen",
                    new Date(inspected.lastObservedAt).toLocaleString(),
                  ],
                  [
                    "In state since",
                    new Date(inspected.since).toLocaleString(),
                  ],
                  [
                    "Parent",
                    inspectSource?.workers.find(
                      (w) => w.id === inspected.parentId,
                    )?.name ||
                      (inspected.parentId
                        ? "Parent is outside this visible scope"
                        : "Independent session"),
                  ],
                ].map(([name, value]) => (
                  <React.Fragment key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </React.Fragment>
                ))}
              </dl>
              {originalSession && !privacy && (
                <a
                  className="menu-button"
                  href={originalSession}
                  rel="noreferrer"
                  target="_blank"
                >
                  {inspected.type === "subagent" ? "Open parent chat ↗" : "Open original session ↗"}
                </a>
              )}
              {inspected.attention && <section className="worker-notice attention-notice">
                <h3>? Awaiting action</h3>
                <p>{inspected.attention.message || "This agent needs input. Request details are unavailable."}</p>
                {inspected.attention.tool && <small>Tool · {inspected.attention.tool}</small>}
                <p className="menu-note">Respond in the original session.</p>
              </section>}
              {inspected.completion && <section className="worker-notice completion-notice">
                <h3>{inspected.completion.current === false ? "Previous completed task" : "! Work completed"}</h3>
                {inspected.completion.current === false && <p className="menu-note">This conversation has continued with newer work. The update below belongs to an earlier task.</p>}
                {inspected.provider === "codex" && hasUnreadCompletion(inspected) && <p className="menu-note">{inspected.type === "subagent" ? "This subagent has no separate chat to read. Dismiss its update here, or read the completed parent chat." : "Packed up and waiting. This agent leaves after you read the chat in Codex."}</p>}
                <p>{inspected.completion.message || (inspected.type === "subagent" ? "This subagent has finished." : "This agent has finished. Open the original session to read the full response.")}</p>
                {inspected.type === "subagent" && hasUnreadCompletion(inspected) && <button disabled={busy} onClick={() => run(async () => {
                  await client.mutate(`workers/${encodeURIComponent(inspected.id)}/read`, {id: inspected.completion!.id});
                  setJournal(await client.request(`workers/${encodeURIComponent(inspected.id)}/history`));
                })}>Dismiss subagent update</button>}
              </section>}
              <h3>Delegated workers</h3>
              {inspectSource?.workers
                .filter((w) => w.parentId === inspected.id)
                .map((w) => (
                  <button key={w.id} onClick={() => setInspectId(w.id)}>
                    {w.name} · {displayWorkerState(w)}
                  </button>
                ))}
              <h3>Recent event history</h3>
              {journalError && <p role="alert">Could not load history: {journalError}</p>}
              {!journal && !journalError && <p role="status">Loading history…</p>}
              {journal && journal.events.length === 0 && <p className="menu-empty">No retained events for this agent. New activity will appear here.</p>}
              <ol className="event-journal">
                {(journal?.events ?? inspectSource?.events ?? [])
                  .filter((e) => e.workerId === inspected.id)
                  .slice(0, 100)
                  .map((e) => (
                    <li key={e.id}>
                      <time>{new Date(e.occurredAt).toLocaleString()}</time>
                      <b>{e.type.replaceAll(".", " ")}</b>
                      <small>{eventDescription(e)}</small>
                    </li>
                  ))}
              </ol>
            </section>
          ) : editor ? (
            <form
              className="game-editor"
              onSubmit={save}
              key={editor.kind + editor.value.id}
            >
              {(editor.kind === "worker" || !privacy || !editor.value.id) && (
                <label>
                  {editor.kind === "worker" ? "Display name" : "Name"}
                  <input
                    name="name"
                    required
                    maxLength={120}
                    defaultValue={editor.value.name || ""}
                    autoFocus
                  />
                </label>
              )}
              {editor.kind === "project" && (
                <>
                  {editor.value.codexProjectId && (
                    <p className="menu-note">
                      {privacy
                        ? "Codex project name concealed"
                        : `Codex: ${editor.value.codexName || editor.value.name}`}
                      <br />
                      {editor.value.grouping === "codex-name"
                        ? "Following Codex naming. Changing the name, office or repository mappings creates a manual override."
                        : "Manual placement. Use Follow Codex name on the project card to resume automatic grouping."}
                    </p>
                  )}
                  <div className="field-pair">
                    <label>
                      Assigned office
                      <select
                        name="officeId"
                        defaultValue={assignedOfficeId(editor.value.id)}
                      >
                        <option value="">Unassigned inbox</option>
                        {officeOptions}
                      </select>
                    </label>
                    <label>
                      Visibility
                      <select
                        name="visibility"
                        defaultValue={editor.value.visibility || "visible"}
                      >
                        <option value="visible">Visible</option>
                        <option value="hidden">Hidden — keep telemetry</option>
                        <option value="excluded">
                          Excluded — discard new activity
                        </option>
                      </select>
                    </label>
                  </div>
                  {privacy ? (
                    <p className="menu-note">
                      Repository mappings are concealed in privacy mode.
                      Existing mappings will be preserved.
                    </p>
                  ) : (
                    <>
                      <label>
                        Repository / worktree paths · one per line
                        <textarea
                          name="paths"
                          defaultValue={(editor.value.paths || []).join("\n")}
                        />
                      </label>
                      <label>
                        Parent repository roots · one per line
                        <textarea
                          name="repositoryRoots"
                          defaultValue={(
                            editor.value.repositoryRoots || []
                          ).join("\n")}
                        />
                      </label>
                      <label>
                        Path discovery rules · JSON
                        <textarea
                          name="rules"
                          defaultValue={JSON.stringify(
                            editor.value.rules || [],
                          )}
                        />
                        <small>
                          Example: [
                          {`{"pattern":"/work/project/**","field":"cwd"}`}]
                        </small>
                      </label>
                    </>
                  )}
                  <label className="check-field">
                    <input
                      name="ignored"
                      type="checkbox"
                      defaultChecked={!!editor.value.ignored}
                    />
                    Ignore this project in the discovery inbox
                  </label>
                  <label className="check-field">
                    <input name="purge" type="checkbox" />
                    Purge previously collected telemetry when excluded
                  </label>
                </>
              )}
              {editor.kind === "worker" && (
                <div className="field-pair">
                  {(["skin", "hair", "clothing"] as const).map((key) => (
                    <label key={key}>
                      {key[0].toUpperCase() + key.slice(1)}
                      <select
                        name={key}
                        defaultValue={editor.value.appearance?.[key] || 0}
                      >
                        {Array.from({ length: 8 }, (_, i) => (
                          <option key={i} value={i}>
                            Variation {i + 1}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              )}
              {editor.kind === "project" && (
                <div className="field-pair">
                  <label>
                    Accent colour
                    <input
                      type="color"
                      name="color"
                      defaultValue={editor.value.color || "#8b91b8"}
                    />
                  </label>
                  <label>
                    Icon
                    <input
                      name="icon"
                      defaultValue={editor.value.icon || "office"}
                      maxLength={20}
                    />
                  </label>
                  <label>
                    Display order
                    <input
                      name="order"
                      type="number"
                      defaultValue={editor.value.order || 0}
                    />
                  </label>
                </div>
              )}
              <div className="menu-actions">
                <button className="menu-primary" disabled={busy} type="submit">
                  {busy ? "Saving…" : `Save ${editor.kind}`}
                </button>
                <button type="button" onClick={() => setEditor(null)}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <>
              {tab === "offices" && (
                <>
                  <div className="menu-section-heading">
                    <div>
                      <h2>Your local organisation</h2>
                      <p>
                        Codex names in the form <code>Org -- Project</code> set
                        the office. Other Codex projects use <b>Default</b>.
                      </p>
                    </div>
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(() =>
                          client.mutate(
                            "integrations/codex/projects/refresh",
                            {},
                          ),
                        )
                      }
                    >
                      Refresh names
                    </button>
                  </div>
                  <OrganisationTree
                    offices={offices}
                    activeProjectId={live.selectedProjectId}
                    privacy={privacy}
                    busy={busy}
                    onEnter={(project) =>
                      run(async () => {await client.enterProject(project.id);tower?.visit(project.id)})
                    }
                    onVisibility={changeVisibility}
                  />
                </>
              )}
              {tab === "projects" && (
                <>
                  <div className="menu-section-heading">
                    <div>
                      <h2>Projects & discovery inbox</h2>
                      <p>
                        Review discovered projects and assign local repository
                        mappings to offices.
                      </p>
                    </div>
                    <button
                      onClick={() => edit({ kind: "project", value: {} })}
                    >
                      + New project
                    </button>
                  </div>
                  <p className="menu-note">
                    Visible projects appear in the office. Hidden projects keep
                    local telemetry. Excluded projects discard new activity.
                  </p>
                  {!privacy && <ProjectPattern projects={projects} busy={busy} apply={changeVisibility}/>}
                  {projects.length === 0 ? (
                    <div className="menu-empty">
                      <p>
                        No local projects yet. Import sessions in Connections,
                        or add a repository path manually.
                      </p>
                      <button onClick={() => setTab("connect")}>
                        Open Connections
                      </button>
                    </div>
                  ) : (
                    <div className="project-list">
                      {projects.map((p) => (
                        <section className="project-entry" key={p.id}>
                          <div className="entry-heading">
                            <span>
                              <b>{privacy ? "Private project" : p.name}</b>
                              <small>
                                {p.ignored
                                  ? "Ignored"
                                  : p.groupId
                                    ? "Assigned project"
                                    : "Discovery inbox"}
                              </small>
                            </span>
                            <button
                              onClick={() =>
                                edit({ kind: "project", value: p })
                              }
                            >
                              Edit project
                            </button>
                          </div>
                          {p.codexProjectId && (
                            <div className="naming-status">
                              <span>
                                {p.grouping === "codex-name"
                                  ? "↻ Following Codex names"
                                  : "Manual override"}
                              </span>
                              {p.grouping !== "codex-name" && (
                                <button
                                  onClick={() =>
                                    run(async () => {
                                      await client.mutate(
                                        "projects/" + p.id,
                                        { grouping: "codex-name" },
                                        "PATCH",
                                      );
                                      await client.mutate(
                                        "integrations/codex/projects/refresh",
                                        {},
                                      );
                                    })
                                  }
                                >
                                  Follow Codex name
                                </button>
                              )}
                            </div>
                          )}
                          <div className="field-pair">
                            <label>
                              Office
                              <select
                                aria-label={
                                  "Assign " +
                                  (privacy ? "private project" : p.name)
                                }
                                value={assignedOfficeId(p.id)}
                                disabled={busy}
                                onChange={(e) =>
                                  run(() =>
                                    client.mutate(
                                      "projects/" + p.id,
                                      { groupId: e.target.value || null },
                                      "PATCH",
                                    ),
                                  )
                                }
                              >
                                <option value="">Unassigned inbox</option>
                                {officeOptions}
                              </select>
                            </label>
                            <label>
                              Visibility
                              <select
                                aria-label={
                                  "Visibility for " +
                                  (privacy ? "private project" : p.name)
                                }
                                value={p.visibility}
                                disabled={busy}
                                onChange={(e) =>
                                  run(() =>
                                    client.mutate(
                                      "projects/" + p.id,
                                      { visibility: e.target.value },
                                      "PATCH",
                                    ),
                                  )
                                }
                              >
                                <option value="visible">Visible</option>
                                <option value="hidden">Hidden</option>
                                <option value="excluded">Excluded</option>
                              </select>
                            </label>
                          </div>
                          <button
                            className="menu-text-button"
                            onClick={() =>
                              setConfirmDelete({
                                id: p.id,
                                name: privacy ? "this project" : p.name,
                              })
                            }
                          >
                            Remove project
                          </button>
                        </section>
                      ))}
                    </div>
                  )}
                </>
              )}
              {tab === "crew" && (
                <>
                  <div className="menu-section-heading">
                    <div>
                      <h2>Crew & attention</h2>
                      <p>
                        State comes from provider evidence. Resolve approvals in
                        the original agent interface.
                      </p>
                    </div>
                  </div>
                  <div className="menu-actions">
                    <button disabled={busy} onClick={() => run(async () => {
                      if (people) setPeople(null);
                      else await loadPeople();
                    })}>
                      {people ? "Show visible agents only" : "Manage hidden agents"}
                    </button>
                  </div>
                  <p className="menu-note">Manage hidden agents lists identities here so you can restore them. It does not reveal hidden projects or put hidden agents into the room.</p>
                  <h3>Needs attention</h3>
                  <div className="crew-list">
                    {workers
                      .filter((w) =>
                        /human|blocked|failed|disconnected/.test(w.status),
                      )
                      .map((w) => (
                        <WorkerRow
                          key={w.id}
                          worker={w}
                          project={projectName(w.projectId)}
                          focus={() => {
                            void focusWorker(w)
                              .catch((e) => setError(e.message));
                          }}
                          inspect={() => setInspectId(w.id)}
                          edit={() => edit({ kind: "worker", value: w })}
                        />
                      ))}
                    {!workers.some((w) =>
                      /human|blocked|failed|disconnected/.test(w.status),
                    ) && (
                      <p className="menu-note">
                        No visible workers require attention.
                      </p>
                    )}
                  </div>
                  {workers.some(hasUnreadCompletion) && <>
                    <h3>! Unread completions</h3>
                    {pending.length > 0 && <button disabled={busy} onClick={async () => {
                      if (await confirmDismiss(pending.length))
                        void run(async () => { setPeople(null); await dismissUpdates(client, pending); });
                    }}>Dismiss finished subagent updates ({pending.length})</button>}
                    <div className="crew-list">{workers.filter(hasUnreadCompletion).map((w) => <WorkerRow key={w.id} worker={w} project={projectName(w.projectId)} focus={() => { void focusWorker(w).catch((e) => setError(e.message)); }} inspect={() => setInspectId(w.id)} edit={() => edit({kind:"worker", value:w})} />)}</div>
                  </>}
                  <h3>Local workforce · {workers.length}</h3>
                  <div className="crew-list">
                    {workers.map((w) => (
                      <div key={w.id}>
                        <WorkerRow
                          worker={w}
                          project={projectName(w.projectId)}
                          focus={() => {
                            void focusWorker(w)
                              .catch((e) => setError(e.message));
                          }}
                          inspect={() => setInspectId(w.id)}
                          edit={() => edit({ kind: "worker", value: w })}
                        />
                        <button
                          className="menu-text-button"
                          onClick={() =>
                            run(async () => {
                              await client.mutate(
                                "workers/" + w.id,
                                { hidden: !w.hidden },
                                "PATCH",
                              );
                              if (people)
                                await loadPeople();
                            })
                          }
                        >
                          {w.hidden ? "Restore worker" : "Hide worker"}
                        </button>
                      </div>
                    ))}
                  </div>
                  {workers.length === 0 && (
                    <div className="menu-empty">
                      Observed local sessions appear here.
                    </div>
                  )}
                </>
              )}
              {tab === "models" && (
                <ObservedModels workers={config?.workers ?? []} />
              )}
              {tab === "settings" && (
                <>
                  <h2>How your quarter behaves</h2>
                  {config && (
                    <>
                      {(
                        [
                          [
                            "privacyMode",
                            "Privacy mode",
                            "Conceal project labels, task titles, and source paths.",
                          ],
                          [
                            "ambient",
                            "Ambient animation",
                            "Animate idle avatars and office lights.",
                          ],
                          [
                            "hideCompleted",
                            "Hide completed sessions",
                            "Keep recently completed sessions out of the visible workforce.",
                          ],
                          [
                            "hideInactive",
                            "Hide inactive workers",
                            "Focus on current sessions.",
                          ],
                          [
                            "attentionOnly",
                            "Only show attention",
                            "Show workers asking for human input or reporting a problem.",
                          ],
                        ] as const
                      ).map(([key, label, note]) => (
                        <label className="preference-row" key={key}>
                          <span>
                            <b>{label}</b>
                            <small>{note}</small>
                          </span>
                          <input
                            type="checkbox"
                            checked={!!config.preferences[key]}
                            onChange={(e) =>
                              run(() =>
                                client.mutate(
                                  "preferences",
                                  { [key]: e.target.checked },
                                  "PATCH",
                                ),
                              )
                            }
                          />
                        </label>
                      ))}
                      <label className="preference-row">
                        <span>
                          <b>Solo office</b>
                          <small>Show projects in one office.</small>
                        </span>
                        <select
                          aria-label="Solo office"
                          value={
                            offices.find((office) =>
                              office.groupIds.has(
                                config.preferences.soloGroupId ?? "",
                              ),
                            )?.id ?? ""
                          }
                          onChange={(e) =>
                            run(() =>
                              client.mutate(
                                "preferences",
                                { soloGroupId: e.target.value || null },
                                "PATCH",
                              ),
                            )
                          }
                        >
                          <option value="">All offices</option>
                          {officeOptions}
                        </select>
                      </label>
                      <label className="preference-row">
                        <span>
                          <b>Solo project</b>
                          <small>Show one project in the office.</small>
                        </span>
                        <select
                          aria-label="Solo project"
                          value={config.preferences.soloProjectId || ""}
                          onChange={(e) =>
                            run(() =>
                              client.mutate(
                                "preferences",
                                { soloProjectId: e.target.value || null },
                                "PATCH",
                              ),
                            )
                          }
                        >
                          <option value="">All visible projects</option>
                          {projects.filter(isProjectVisible).map((p) => (
                            <option key={p.id} value={p.id}>
                              {privacy ? "Private project" : p.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="preference-row">
                        <span>
                          <b>Event retention</b>
                          <small>
                            Old telemetry expires; identity snapshots remain.
                          </small>
                        </span>
                        <select
                          value={config.preferences.retentionDays}
                          onChange={(e) =>
                            run(() =>
                              client.mutate(
                                "preferences",
                                { retentionDays: Number(e.target.value) },
                                "PATCH",
                              ),
                            )
                          }
                        >
                          {[1, 7, 30, 90].map((v) => (
                            <option key={v} value={v}>
                              {v} days
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="preference-row">
                        <span>
                          <b>Inactive / departure interval</b>
                          <small>
                            Time before a quiet session is shown as inactive. In the tower, main Codex and Claude Code agents stay on break for this long after a turn ends.
                          </small>
                        </span>
                        <select
                          value={config.preferences.departureMinutes}
                          onChange={(e) =>
                            run(() =>
                              client.mutate(
                                "preferences",
                                { departureMinutes: Number(e.target.value) },
                                "PATCH",
                              ),
                            )
                          }
                        >
                          {[5, 15, 30, 60, 120].map((v) => (
                            <option key={v} value={v}>
                              {v} minutes
                            </option>
                          ))}
                        </select>
                      </label>
                      <a
                        href="/api/export"
                        download="agent-quarter.json"
                        className="menu-button"
                      >
                        Export visible local office
                      </a>
                    </>
                  )}
                </>
              )}
              {tab === "connect" && (
                <>
                  <h2>Local connections</h2>
                  <section className="menu-section">
                    <h3>Codex · read-only local discovery</h3>
                    <p>
                      Import opts into a bounded scan every five seconds while
                      the service runs. Configured projects follow Codex names;
                      other directories enter the inbox. Prompts, command output
                      and transcripts are not copied into this app.
                    </p>
                    <div className="menu-actions">
                      <button
                        className="menu-primary"
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            await client.mutate(
                              "integrations/codex/import",
                              {},
                            );
                            setHealth(
                              await client.request("integrations/codex"),
                            );
                          })
                        }
                      >
                        Import local Codex sessions
                      </button>
                      <button
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            const latest =
                              await client.request<any>("integrations/codex");
                            await client.mutate(
                              "integrations/codex",
                              { scanEnabled: !latest.scanEnabled },
                              "PATCH",
                            );
                            setHealth(
                              await client.request("integrations/codex"),
                            );
                          })
                        }
                      >
                        {health?.scanEnabled
                          ? "Pause local discovery"
                          : "Resume local discovery"}
                      </button>
                      <button
                        onClick={() =>
                          run(async () =>
                            setHealth(
                              await client.request("integrations/codex"),
                            ),
                          )
                        }
                      >
                        Check capabilities
                      </button>
                    </div>
                    <p className="menu-note">
                      Project labels refresh every 5 seconds, even while session
                      discovery pauses. <code>Org -- Project</code> places the
                      project in that office. Other Codex projects use{" "}
                      <b>Default</b>.
                    </p>
                    <button
                      onClick={() =>
                        run(async () => {
                          await client.mutate(
                            "integrations/codex/projects/refresh",
                            {},
                          );
                          setHealth(await client.request("integrations/codex"));
                        })
                      }
                    >
                      Refresh project names now
                    </button>
                    {health?.collectionError && (
                      <p className="menu-error" role="alert">
                        {health.collectionError}
                      </p>
                    )}
                    {health && (
                      <dl className="capabilities">
                        <dt>Installed Codex</dt>
                        <dd>{health.installedVersion || "Not detected"}</dd>
                        <dt>Project catalogue</dt>
                        <dd>
                          {health.projectCatalog?.available
                            ? `${health.projectCatalog.projects} configured projects · ${health.projectCatalog.source}`
                            : "Unavailable · last known assignments retained"}
                        </dd>
                        <dt>Name refresh</dt>
                        <dd>Every 5 seconds while the app runs</dd>
                        <dt>Discovery</dt>
                        <dd>{health.scanEnabled ? "Enabled" : "Paused"}</dd>
                        <dt>Local sessions</dt>
                        <dd>
                          {health.rolloutsAvailable
                            ? "Available"
                            : "Unavailable"}
                        </dd>
                        <dt>Hooks</dt>
                        <dd>
                          {health.hooksConfigured
                            ? "Configured"
                            : "Not installed"}
                        </dd>
                        <dt>App server</dt>
                        <dd>
                          {health.appServerAvailable
                            ? "Available · no global desktop attachment"
                            : "Unavailable"}
                        </dd>
                      </dl>
                    )}
                    <details>
                      <summary>
                        Optional lifecycle hooks · macOS and Linux
                      </summary>
                      <p>
                        Starting the app or importing sessions does not modify
                        Codex hooks. Preview, test and install from this
                        repository:
                      </p>
                      <button
                        onClick={() =>
                          run(async () => {
                            const preview = await client.request(
                              "integrations/codex/hooks/preview",
                            );
                            setHealth((h: any) => ({
                              ...h,
                              hookPreview: preview,
                            }));
                          })
                        }
                      >
                        Preview hook changes
                      </button>
                      {health?.hookPreview && (
                        <pre>{JSON.stringify(health.hookPreview, null, 2)}</pre>
                      )}
                      <pre>
                        npm run codex -- preview{"\n"}npm run codex -- test
                        {"\n"}npm run codex -- install --apply{"\n"}npm run
                        codex -- uninstall --apply
                      </pre>
                      <p>
                        Installation backs up and preserves unrelated hooks.
                        Hooks are fail-open and bounded. Review and trust their
                        definitions in Codex.
                      </p>
                    </details>
                  </section>
                  <h3>Provider health</h3>
                  {(state?.integrations || []).map((i) => (
                    <div key={i.id} className="health-row">
                      <span>{i.name}</span>
                      <b>{i.status}</b>
                    </div>
                  ))}
                </>
              )}
            </>
          )}
        </div>
        <footer className="game-menu-footer">
          <span>
            {live.connected
              ? "● Local service connected"
              : "○ Local service disconnected"}{" "}
            · SQLite
          </span>
          <button
            onClick={() => {
              setEditor(null);
              setOpen(false);
            }}
          >
            Return to the office
          </button>
        </footer>
        {confirmDelete && (
          <div className="confirm-backdrop">
            <section
              role="alertdialog"
              aria-labelledby="confirm-title"
              className="game-confirm"
            >
              <h2 id="confirm-title">Remove {confirmDelete.name}?</h2>
              <p>
                A project with stored telemetry must first be excluded and
                explicitly purged in its editor.
              </p>
              <div className="menu-actions">
                <button
                  onClick={async () => {
                    if (
                      (await run(() =>
                        client.mutate(
                          "projects/" + encodeURIComponent(confirmDelete.id),
                          {},
                          "DELETE",
                        ),
                      )) !== false
                    )
                      setConfirmDelete(null);
                  }}
                >
                  Remove
                </button>
                <button onClick={() => setConfirmDelete(null)}>Keep it</button>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
function WorkerRow({
  worker: w,
  project,
  focus,
  edit,
  inspect,
}: {
  worker: OfficeWorker;
  project: string;
  focus: () => void;
  edit: () => void;
  inspect: () => void;
}) {
  return (
    <div className="worker-entry">
      <span>
        <b>{hasUnreadCompletion(w) ? "! " : w.attention ? "? " : ""}{w.name}</b>
        {(w.task || w.sessionTitle) && <small>{w.task || w.sessionTitle}</small>}
        <small>
          {project} / {w.type}
        </small>
        <small>
          {w.model ?? "Model not exposed"} ·{" "}
          {w.reasoning ?? "Reasoning not exposed"} · {w.provenance}
        </small>
      </span>
      <span
        className={
          "activity " +
          (/human|blocked|failed|disconnected/.test(w.status)
            ? "attention"
            : "")
        }
      >
        {displayWorkerState(w)}
      </span>
      <div>
        <button disabled={w.hidden || !w.projectId} onClick={focus}>
          Find in office
        </button>
        <button onClick={inspect}>History</button>
        <button onClick={edit}>Identity</button>
      </div>
    </div>
  );
}

function ObservedModels({ workers }: { workers: OfficeWorker[] }) {
  const models = new Map<
    string,
    {
      model: string | null;
      provider: string;
      reasoning: Set<string | null>;
    }
  >();
  for (const { model, provider, reasoning } of workers) {
    const key = JSON.stringify([provider, model]);
    let entry = models.get(key);
    if (!entry) {
      entry = { model, provider, reasoning: new Set() };
      models.set(key, entry);
    }
    entry.reasoning.add(reasoning);
  }
  const rows = [...models.values()].sort(
    (a, b) =>
      a.provider.localeCompare(b.provider) ||
      (a.model ?? "").localeCompare(b.model ?? ""),
  );

  return (
    <section aria-labelledby="observed-models-title">
      <h2 id="observed-models-title">Observed models</h2>
      {!rows.length ? (
        <p className="menu-empty">
          Model metadata appears here as local sessions are observed.
        </p>
      ) : (
        <ul className="observed-model-list">
          {rows.map(({ model, provider, reasoning }) => (
            <li key={JSON.stringify([provider, model])}>
              <h3>{model ?? "Model not exposed"}</h3>
              <dl>
                <dt>Provider</dt>
                <dd>{provider}</dd>
                <dt>Reasoning</dt>
                <dd>
                  {[...reasoning]
                    .map((value) => value ?? "Not exposed")
                    .join(", ")}
                </dd>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function eventDescription(event: EventRecord) {
  const payload = event.payload;
  return [payload.task, payload.message, payload.status, payload.tool, payload.model, payload.reasoning]
    .filter((value): value is string => typeof value === "string" && value.length > 0)
    .join(" · ") || "Observed by " + event.provider;
}
