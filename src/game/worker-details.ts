import type { Activity, EventRecord } from "../../server/domain";
import type { OfficeWorker } from "./client";

export function stoppedReason(status?: Activity): string | null {
  switch (status) {
    case "interrupted": return "The last turn was interrupted.";
    case "failed": return "The last turn failed.";
    case "disconnected": return "The source disconnected; current activity is unavailable.";
    case "inactive": return "No recent activity has been observed.";
    case "idle": return "No active turn is reported.";
    case "unknown": return "The source has not reported an activity state.";
    case "completed": return "The last turn finished.";
    default: return null;
  }
}

export function hasUnreadCompletion(worker: {completion?: {unread: boolean; current?: boolean} | null}) {
  return Boolean(worker.completion?.unread && worker.completion.current !== false);
}

const providerNames: Record<string, string | undefined> = { codex: "Codex", "claude-code": "Claude Code", dots: "Persistent assistants", demo: "Demo" };
export const providerName = (provider: string) => providerNames[provider] ?? provider;

export function ageOf(instant: string, now: number) {
  const minutes = Math.floor((now - Date.parse(instant)) / 60_000);
  if (minutes < 1) return "less than a minute ago";
  const [size, unit] = minutes < 60 ? [minutes, "minute"] : minutes < 1440 ? [Math.floor(minutes / 60), "hour"] : [Math.floor(minutes / 1440), "day"];
  return `${size} ${unit}${size === 1 ? "" : "s"} ago`;
}

type Source = { status: string; lastSeenAt: string | null } | undefined;
/** Why the details may be out of date. It says nothing about whether the work finished. */
export function staleReason(worker: Pick<OfficeWorker, "status" | "provider">, source: Source, connected: boolean): string | null {
  if (!connected) return "This page has lost the local service. Everything below is the last known state.";
  if (worker.status === "disconnected" || source?.status === "disconnected")
    return `${providerName(worker.provider)} is disconnected. Everything below is the last known state, and the work may have moved on.`;
  return null;
}

const evidence: Record<OfficeWorker["provenance"], string> = {
  observed: "Observed directly",
  reported: "Reported by the source",
  inferred: "Inferred, because nothing recent was observed",
  unknown: "Unknown",
};

/** Splits what the source said from what it left out. Zero is a value. Null is not. */
export function deskFacts(worker: OfficeWorker, privacy: boolean) {
  const reported: Array<[string, string]> = [["How we know", evidence[worker.provenance]]];
  const missing: string[] = [];
  const add = (label: string, value: string | null) => {
    if (value === null || value === "") missing.push(label);
    else reported.push([label, value]);
  };
  if (!privacy) {
    add("Task", worker.task);
    add("Chat title", worker.sessionTitle ?? null);
  }
  add("Model", worker.model);
  add("Reasoning", worker.reasoning);
  if (!privacy) add("Progress", worker.progress === null ? null : `${worker.progress}%`);
  return { reported, missing };
}

/** How far you have read one worker's history. `ids` holds the events received at that same instant. */
export type VisitMark = { visitedAt: string; at: string; ids: string[] };
type Received = Pick<EventRecord, "id" | "receivedAt">;

export const isNewSince = (mark: VisitMark | null, event: Received) =>
  Boolean(mark && (event.receivedAt > mark.at || (event.receivedAt === mark.at && !mark.ids.includes(event.id))));

/**
 * Compares loaded history with the last visit. "partial" means older pages may hold more news.
 * "gap" means nothing you saw is still kept, so news may have been removed with it.
 */
export function sinceLastVisit(events: readonly Received[], more: boolean, mark: VisitMark | null) {
  if (!mark) return { kind: "first" as const, count: 0 };
  const count = events.filter((event) => isNewSince(mark, event)).length;
  if (count < events.length) return { kind: "complete" as const, count };
  if (more) return { kind: "partial" as const, count };
  return { kind: mark.at ? "gap" as const : "complete" as const, count };
}

/** Moves the mark forward over what was shown. It never moves back. */
export function markVisit(events: readonly Received[], mark: VisitMark | null, now: number): VisitMark {
  const at = events.reduce((latest, { receivedAt }) => (receivedAt > latest ? receivedAt : latest), mark?.at ?? "");
  const ids = events.filter(({ receivedAt }) => receivedAt === at).map(({ id }) => id);
  if (mark?.at === at) ids.push(...mark.ids);
  return { visitedAt: new Date(now).toISOString(), at, ids: [...new Set(ids)] };
}

/** Adds a page to the events already shown. A fresh page that does not meet them replaces them, so no gap is hidden. */
export function mergeHistory<T extends { events: EventRecord[]; more?: boolean }>(shown: T | null, latest: T): T {
  if (!shown || !latest.events.length) return latest;
  const ids = new Set(latest.events.map(({ id }) => id));
  const last = Math.max(...shown.events.map(({ id }, index) => (ids.has(id) ? index : -1)));
  if (last < 0) return latest;
  const older = shown.events.slice(last + 1);
  return { ...latest, events: [...latest.events, ...older], more: older.length ? shown.more : latest.more };
}
