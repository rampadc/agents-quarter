import React, { useEffect, useRef, useState } from "react";
import type { EventRecord } from "../../server/domain";
import type { SharedHistory as Pair } from "../../server/shared-history";
import type { OfficeClient, OfficeState, OfficeWorker } from "./client";
import { SharedHistory } from "./SharedHistory";
import { displayWorkerState } from "./simulation";
import { readVisit, saveVisit } from "./visits";
import {
  ageOf, deskFacts, hasUnreadCompletion, isNewSince, markVisit, providerName, sinceLastVisit, staleReason, stoppedReason,
  type VisitMark,
} from "./worker-details";

type History = { worker: OfficeWorker; events: EventRecord[]; more?: boolean; fresh?: number; together?: Pair[] };
const compare = ({ events, more = false, fresh = 0 }: History, mark: VisitMark | null) => sinceLastVisit(events, more, fresh, mark);
type Props = {
  client: OfficeClient;
  workerId: string;
  /** The worker as the office shows them now. Null once they have left or are no longer visible. */
  live: OfficeWorker | null;
  source: Pick<OfficeState, "workers" | "integrations"> | null;
  connected: boolean;
  privacy: boolean;
  projectName: (id: string | null) => string;
  onBack: () => void;
  onInspect: (id: string) => void;
};
const message = (error: unknown) => (error instanceof Error ? error.message : "Please try again.");
const localTime = (instant: string) => new Date(instant).toLocaleString();

/** Loads one worker's history, keeps it current and remembers how far you read. */
function useHistory({ client, workerId, live, source }: Props) {
  const [history, setHistory] = useState<History | null>(null);
  const [error, setError] = useState("");
  const [mark] = useState(() => readVisit(workerId));
  const path = `workers/${encodeURIComponent(workerId)}/history`;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  /** The oldest event on screen. */
  const through = useRef<string | undefined>(undefined);
  useEffect(() => { through.current = history?.events.at(-1)?.id; }, [history]);

  // The office is renewed every few seconds while the menu is open, and the desk with it.
  // Everything on screen is read again, so events the service has dropped leave the older pages too.
  useEffect(() => {
    let current = true;
    const read = async (): Promise<History> => {
      const asked = through.current;
      const query = new URLSearchParams({ ...(mark && { since: mark.at }), ...(asked && { through: asked }) });
      const latest = await client.request<History>(`${path}?${query}`);
      // An older page arrived meanwhile, so this reply stops short of it.
      return current && through.current !== asked ? read() : latest;
    };
    read().then(
      (latest) => {
        if (!current) return;
        setHistory(latest);
        setError("");
      },
      (failure) => {
        if (!current) return;
        // Hidden, excluded or deleted while open. Nothing about them stays on screen.
        if (!live) setHistory(null);
        setError(message(failure));
      },
    );
    return () => { current = false; };
  }, [client, path, mark, live, source]);

  useEffect(() => {
    if (!history) return;
    const remember = () => {
      if (document.visibilityState === "visible" && compare(history, mark) !== "partial")
        saveVisit(workerId, markVisit(history.events, mark, Date.now()));
    };
    remember();
    document.addEventListener("visibilitychange", remember);
    return () => document.removeEventListener("visibilitychange", remember);
  }, [history, mark, workerId]);

  async function loadOlder() {
    const last = history?.events.at(-1);
    if (!last) return;
    try {
      const page = await client.request<History>(`${path}?before=${encodeURIComponent(last.id)}`);
      if (!alive.current) return;
      setHistory((shown) => shown && shown.events.at(-1)?.id === last.id
        ? { ...shown, events: [...shown.events, ...page.events], more: page.more }
        : shown);
      setError("");
    } catch (failure) {
      if (alive.current) setError(message(failure));
    }
  }
  return { history, error, mark, loadOlder };
}

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function SinceLastVisit({ history, mark }: { history: History; mark: VisitMark | null }) {
  const kind = compare(history, mark);
  const count = history.fresh ?? 0;
  if (!mark || kind === "first") return <p>First visit to this desk. Changes will be marked from now on.</p>;
  const events = `${count} new event${count === 1 ? "" : "s"}`;
  return (
    <>
      <p>
        <b>{count ? events : "Nothing new"}</b> since {localTime(mark.visitedAt)}.
      </p>
      {kind === "partial" && <p className="menu-note">Some of them are further back. Load older events to see them all.</p>}
      {kind === "gap" && <p className="menu-note">What you saw last time is no longer kept, so some changes may be missing here.</p>}
    </>
  );
}

function describe({ payload, provider }: EventRecord) {
  return [payload.task, payload.message, payload.status, payload.tool, payload.model, payload.reasoning]
    .filter((value): value is string => typeof value === "string" && value.length > 0)
    .join(" · ") || `Observed by ${providerName(provider)}`;
}

function Completion({ worker, client }: { worker: OfficeWorker; client: OfficeClient }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { completion, provider, type } = worker;
  if (!completion) return null;
  const subagent = type === "subagent";
  const unread = hasUnreadCompletion(worker);
  const name = providerName(provider);
  const dismiss = async () => {
    setBusy(true);
    setError("");
    try {
      await client.mutate(`workers/${encodeURIComponent(worker.id)}/read`, { id: completion.id });
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="worker-notice completion-notice">
      <h3>{completion.current === false ? "Previous completed task" : "! Work completed"}</h3>
      {completion.current === false && <p className="menu-note">This conversation has continued with newer work. The update below belongs to an earlier task.</p>}
      {provider === "codex" && unread && <p className="menu-note">{subagent ? "This subagent has no separate chat to read. Dismiss its update here, or read the completed parent chat." : "Packed up and waiting. This agent leaves after you read the chat in Codex."}</p>}
      <p>{completion.message || (subagent ? "This subagent has finished." : `This agent has finished. Open the original ${name} chat to read the full response.`)}</p>
      {unread && (subagent || provider !== "codex") && (
        <button disabled={busy} onClick={() => void dismiss()}>{subagent ? "Dismiss subagent update" : "Dismiss update"}</button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function DeskInspector(props: Props) {
  const { live, source, connected, privacy, projectName, onBack, onInspect, client } = props;
  const { history, error, mark, loadOlder } = useHistory(props);
  const now = useNow();
  const worker = live ?? history?.worker ?? null;
  const back = <button onClick={onBack}>← Back to crew</button>;
  if (!worker)
    return <section className="worker-journal">{back}<h2>Agent history</h2><p role="status">{error || "Loading agent details…"}</p></section>;

  const integration = source?.integrations.find(({ id }) => id === worker.provider);
  const parent = source?.workers.find(({ id }) => id === worker.parentId);
  const delegated = source?.workers.filter(({ parentId }) => parentId === worker.id) ?? [];
  const session = worker.type === "subagent" ? parent?.sessionUrl : worker.sessionUrl;
  const name = providerName(worker.provider);
  const stale = staleReason(worker, integration, connected) ??
    (live ? null : "This worker is not in the current office view. Everything below is the last recorded state.");
  const { reported, missing } = deskFacts(worker, privacy);
  const reason = stoppedReason(worker.status);
  const facts: Array<[string, string]> = [
    ["Activity", displayWorkerState(worker)],
    ...(reason ? [["Stopped reason", reason] as [string, string]] : []),
    ...reported,
    ["Project", projectName(worker.projectId)],
    ["Provider", name],
    ["Worker type", worker.type === "contractor" ? "Session" : worker.type === "subagent" ? "Subagent" : "Persistent assistant"],
    ["Last event", `${ageOf(worker.lastObservedAt, now)} · ${localTime(worker.lastObservedAt)}`],
    ...(integration?.lastSeenAt ? [["Source last heard", ageOf(integration.lastSeenAt, now)] as [string, string]] : []),
    ["In state since", localTime(worker.since)],
  ];
  return (
    <section className="worker-journal">
      {back}
      <h2>{worker.name}</h2>
      {stale && <p className="desk-stale" role="status">{stale}</p>}
      {worker.attention && (
        <section className="worker-notice attention-notice">
          <h3>? Awaiting action</h3>
          <p>{worker.attention.message || `${name} reports that human action is needed, but has not exposed the request details.`}</p>
          {worker.attention.tool && <small>Tool · {worker.attention.tool}</small>}
          <p className="menu-note">Respond in the original {name} chat.</p>
        </section>
      )}
      <Completion worker={worker} client={client} />
      <h3>Since your last visit</h3>
      {history ? <SinceLastVisit history={history} mark={mark} /> : <p role="status">{error ? "Unavailable while history cannot be loaded." : "Loading history…"}</p>}
      <h3>At this desk</h3>
      <dl className="capabilities">
        {facts.map(([label, value]) => (
          <React.Fragment key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </React.Fragment>
        ))}
        {missing.length > 0 && <><dt>Not reported</dt><dd className="desk-missing">{missing.join(", ")}</dd></>}
        {privacy && <><dt>Concealed</dt><dd>Task, chat title and progress, by privacy mode</dd></>}
      </dl>
      {session && !privacy && (
        <a className="menu-button" href={session} rel="noreferrer" target="_blank">
          {worker.type === "subagent" ? "Open parent chat ↗" : "Open original session ↗"}
        </a>
      )}
      <h3>Works with</h3>
      {parent && <button onClick={() => onInspect(parent.id)}>Parent · {parent.name}</button>}
      {!parent && worker.parentId && <p className="menu-note">Parent is outside this visible scope.</p>}
      {delegated.map((child) => (
        <button key={child.id} onClick={() => onInspect(child.id)}>{child.name} · {displayWorkerState(child)}</button>
      ))}
      {!worker.parentId && delegated.length === 0 && <p className="menu-note">No parent or delegated workers observed.</p>}
      <h3>Worked together</h3>
      {history && <SharedHistory worker={worker} pairs={history.together ?? []} privacy={privacy} onInspect={onInspect} />}
      <h3>Event history</h3>
      {error && <p role="alert">Could not load history: {error}</p>}
      {history?.events.length === 0 && <p className="menu-empty">No retained events for this agent. New activity will appear here.</p>}
      <ol className="event-journal">
        {history?.events.map((event) => (
          <li key={event.id}>
            <time>{localTime(event.occurredAt)}</time>
            <b>{event.type.replaceAll(".", " ")}{isNewSince(mark, event) && <span className="desk-new">New</span>}</b>
            <small>{describe(event)}</small>
          </li>
        ))}
      </ol>
      {history?.more
        ? <button onClick={() => void loadOlder()}>Load older events</button>
        : Boolean(history?.events.length) && <p className="menu-note">Start of the kept history. Older events are removed after the retention period.</p>}
    </section>
  );
}
