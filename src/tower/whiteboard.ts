import { Vector3 as V } from "three";
import { resting, working } from "./shift";
import type { OfficeWorker, OfficeState } from "../game/client";

// Actual standing spaces between the project room's board and its table.
export const boardSpots = [-5.44, -4.48, -3.52, -2.56].map(
  (x) => new V(x, 0.04, -13.28),
);
export type ActivityFeed = OfficeState["events"];
type Reason = "Plan" | "Sync";
export function boardRequests(
  workers: OfficeWorker[],
  events: ActivityFeed,
  now: number,
) {
  const active = new Map(
    workers.filter((w) => working(w) && !resting(w)).map((w) => [w.id, w]),
  );
  const wanted = new Map<string, Reason>();
  const revised = new Set<string>();
  // Only a real exchange between two visible participants warrants a huddle.
  // Recent events arrive newest first. Admit pairs together or leave them seated.
  for (const event of events) {
    if (!event.workerId || !["reported", "observed"].includes(event.provenance))
      continue;
    const sender = active.get(event.workerId);
    const at = Date.parse(event.occurredAt);
    if (
      !sender ||
      !Number.isFinite(at) ||
      at > now ||
      now - at >= 45000 ||
      (event.turnId && sender.turnId && event.turnId !== sender.turnId)
    )
      continue;
    if (
      (event.type === "agent.metadata_updated" ||
        event.type === "tool.completed") &&
      event.payload?.tool === "update_plan" &&
      at >= Date.parse(sender.since)
    )
      revised.add(sender.id);
    if (event.type === "agent.message" || event.type === "agent.delegated") {
      const other =
        event.counterpartyWorkerId && active.get(event.counterpartyWorkerId);
      if (!other || other === sender) continue;
      const size =
        wanted.size +
        Number(!wanted.has(sender.id)) +
        Number(!wanted.has(other.id));
      if (size <= boardSpots.length) {
        wanted.set(sender.id, "Sync");
        wanted.set(other.id, "Sync");
      }
    }
  }
  // Analysis alone is desk work, even when it takes a long time.
  for (const w of active.values()) {
    if (wanted.size >= boardSpots.length) break;
    if (
      !wanted.has(w.id) &&
      (w.status === "planning" ||
        (w.status === "analysing" && revised.has(w.id)))
    )
      wanted.set(w.id, "Plan");
  }
  return wanted;
}
