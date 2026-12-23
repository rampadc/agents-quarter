import { type Event, eventSchema, groupSchema, projectSchema } from "../../server/domain";
import type { Store } from "../../server/store";

/** An overnight shift in Seoul. It starts at 23:48 and is judged at 02:13. */
export const shiftStart = Date.parse("2026-12-01T23:40:00+09:00");
export const clockAt = (time: string) =>
  Date.parse(`2026-12-0${time < "12:00" ? 2 : 1}T${time}:00+09:00`);

const crew = {
  A: { floor: "orchid", provider: "codex" },
  B: { floor: "orchid", provider: "codex", parent: "A" },
  C: { floor: "relay", provider: "claude-code" },
  D: { floor: "atlas", provider: "codex" },
} as const;
type Name = keyof typeof crew;

export function shiftEvent(id: string, time: string, name: Name, type: Event["type"], extra: Partial<Event> = {}) {
  const member = crew[name];
  return eventSchema.parse({
    id, type, version: 1, provider: member.provider, instanceId: "fixture",
    sessionId: name, projectId: member.floor, provenance: "observed",
    parentAgentId: "parent" in member ? member.parent : undefined,
    occurredAt: new Date(clockAt(time)).toISOString(),
    ...extra,
    payload: { name, ...extra.payload },
  });
}

const handover = shiftEvent("05", "00:06", "B", "agent.message", { recipientAgentId: "A" });
export const lateShift: Event[] = [
  shiftEvent("01", "23:48", "A", "task.started", { turnId: "a1", payload: { task: "Update parser" } }),
  shiftEvent("02", "23:51", "A", "agent.delegated", { recipientAgentId: "B" }),
  shiftEvent("03", "23:55", "D", "agent.status_changed", { payload: { status: "planning", task: "Review data flow" } }),
  shiftEvent("04", "23:59", "D", "agent.stopped"),
  handover,
  handover,
  shiftEvent("06", "02:09", "C", "task.started", { payload: { task: "Inspect failed build" } }),
  shiftEvent("07", "02:10", "B", "task.completed", { payload: { message: "Parser fixture ready" } }),
  shiftEvent("08", "02:11", "A", "task.started", { turnId: "a2", payload: { task: "Check fixture" } }),
  shiftEvent("09", "02:12", "A", "approval.requested", {
    turnId: "a2", payload: { requestKind: "question", message: "Which fixture should be retained?" },
  }),
];

export function openLateShift(store: Store) {
  store.saveGroup(groupSchema.parse({ id: "quarter", name: "Night Desk", kind: "organization" }));
  for (const [order, [id, name]] of [["atlas", "Atlas"], ["orchid", "Orchid"], ["relay", "Relay"]].entries())
    store.saveProject(projectSchema.parse({ id, name, order, groupId: "quarter" }));
}
