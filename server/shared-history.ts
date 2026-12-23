import type { EventRecord } from "./domain";

/** One recorded act that names both workers. `id` is the event that proves it. */
export type Exchange = {
  id: string;
  kind: "delegated" | "started" | "messaged";
  from: string;
  to: string;
  occurredAt: string;
  provenance: EventRecord["provenance"];
};
export type SharedHistory = {
  /** The same for both workers, whichever desk you open. */
  key: string;
  worker: { id: string; name: string };
  count: number;
  /** Newest first, up to `exchangeLimit`. */
  exchanges: Exchange[];
};
export const exchangeTypes = ["agent.message", "agent.delegated", "subagent.started"] as const;
export const exchangeLimit = 50;

/** Reads an event as an exchange. Being in the same project, or awake at the same time, never makes one. */
export function toExchange(
  event: Pick<EventRecord, "id" | "type" | "workerId" | "occurredAt" | "provenance" | "counterpartyWorkerId">,
  parentId: string | null,
): Exchange | null {
  const { id, type, workerId, occurredAt, provenance, counterpartyWorkerId } = event;
  const started = type === "subagent.started";
  const from = started ? parentId : workerId;
  const to = started ? workerId : counterpartyWorkerId;
  const kind = started ? "started" : type === "agent.delegated" ? "delegated" : type === "agent.message" ? "messaged" : null;
  if (!kind || !from || !to || from === to || (provenance !== "observed" && provenance !== "reported")) return null;
  return { id, kind, from, to, occurredAt, provenance };
}

/** Groups one worker's exchanges, newest first, by the other worker in each. */
export function pairExchanges(workerId: string, exchanges: readonly Exchange[]) {
  const pairs = new Map<string, Exchange[]>();
  for (const exchange of exchanges) {
    const other = exchange.from === workerId ? exchange.to : exchange.from;
    const known = pairs.get(other);
    if (known) known.push(exchange);
    else pairs.set(other, [exchange]);
  }
  return [...pairs].map(([other, all]) => {
    // Sources can report one handover as a delegation and a start, or report the start twice.
    const start = all.filter(({ kind }) => kind === "started").at(-1);
    const delegated = all.some(({ kind, from }) => kind === "delegated" && from === start?.from);
    const firstStart = delegated ? undefined : start;
    const counted = all.filter((exchange) => exchange.kind !== "started" || exchange === firstStart);
    return { key: [workerId, other].sort().join(":"), other, count: counted.length, exchanges: counted.slice(0, exchangeLimit) };
  });
}
