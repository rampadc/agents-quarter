import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { mock } from "node:test";
import { type Event, eventSchema, stableId } from "../server/domain";
import { exchangeLimit } from "../server/shared-history";
import { Store } from "../server/store";
import { clockAt, lateShift, openLateShift, shiftEvent } from "./fixtures/late-shift";

const idOf = (name: string, provider = "codex") => stableId(provider, "fixture", name);
function night(t: { after(done: () => void): void }) {
  mock.timers.enable({ apis: ["Date"], now: clockAt("02:13") });
  const store = new Store(":memory:");
  t.after(() => { store.close(); mock.timers.reset(); });
  openLateShift(store);
  store.insertEvents(lateShift);
  const together = (name: string) => store.workerHistory(idOf(name)).together;
  return { store, together, add: (...events: Event[]) => store.insertEvents(events) };
}
const between = (id: string, time: string, from: "A" | "B" | "D", to: string, extra: Partial<Event> = {}) =>
  shiftEvent(id, time, from, "agent.message", { recipientAgentId: to, ...extra });

test("the midnight handover counts once, and both desks agree", (t) => {
  const { together } = night(t);
  const [a] = together("A");
  const [b] = together("B");
  assert.deepEqual(a.exchanges.map(({ id, kind, from, to }) => [id, kind, from, to]), [
    ["05", "messaged", idOf("B"), idOf("A")],
    ["02", "delegated", idOf("A"), idOf("B")],
  ]);
  assert.deepEqual([a.count, a.worker.name, b.worker.name, a.key], [2, "B", "A", b.key]);
  assert.deepEqual(a.exchanges, b.exchanges);
});

test("the same project, the same shift, a guess or a message to yourself prove nothing", (t) => {
  const { together, add } = night(t);
  assert.deepEqual(together("D"), []);
  add(
    shiftEvent("e1", "02:12", "A", "agent.message"),
    between("e2", "02:12", "A", "A"),
    between("e3", "02:12", "A", "B", { provenance: "inferred" }),
    between("e4", "02:12", "A", "never-seen"),
    between("e5", "02:12", "D", "A"),
  );
  assert.deepEqual(together("A").map(({ count }) => count), [2]);
  assert.deepEqual(together("D"), [], "the other worker is in another project");
});

test("starting a subagent counts once, and not at all beside a recorded delegation", (t) => {
  const { store, together, add } = night(t);
  const start = (id: string, sessionId: string) => eventSchema.parse({ ...shiftEvent(id, "02:12", "B", "subagent.started"), sessionId });
  add(start("s1", "B"), start("s2", "helper"), start("s3", "helper"));
  const pairs = Object.fromEntries(together("A").map((pair) => [pair.worker.id, pair]));
  assert.equal(pairs[idOf("B")].count, 2);
  assert.deepEqual(pairs[idOf("helper")].exchanges.map(({ id, kind, from }) => [id, kind, from]), [["s2", "started", idOf("A")]]);
  assert.equal(store.workerHistory(idOf("helper")).together[0].count, 1);
});

test("hiding, excluding and forgetting take the evidence with them", (t) => {
  const { store, together, add } = night(t);
  store.updateWorker(idOf("B"), { hidden: true });
  assert.deepEqual(together("A"), []);
  store.updateWorker(idOf("B"), { hidden: false });
  assert.equal(together("A")[0].count, 2);

  store.setProjectVisibility(["orchid"], "hidden");
  assert.throws(() => together("A"), /not found/);
  store.setProjectVisibility(["orchid"], "visible");

  add(between("later", "02:12", "A", "B"));
  store.prune(1, clockAt("02:12") + 86_400_000 - 60_000);
  assert.deepEqual(together("A")[0].exchanges.map(({ id }) => id), ["later"]);

  const orchid = store.office().projects.find(({ id }) => id === "orchid")!;
  store.saveProject({ ...orchid, visibility: "excluded" }, true);
  assert.deepEqual(store.db.prepare("SELECT id FROM events WHERE id IN ('02', '05', 'later')").all(), []);
});

test("what counts is where both were at the time, not where they are now", (t) => {
  const { store, together, add } = night(t);
  add(between("across", "02:12", "D", "A"), between("back", "02:12", "A", "D"));
  store.updateWorker(idOf("D"), { projectId: "orchid" });
  assert.deepEqual(together("D"), [], "moving in later does not turn it into shared work");
  store.updateWorker(idOf("B"), { projectId: "atlas" });
  assert.equal(together("A")[0].count, 2, "moving out later does not erase it");
  assert.equal(together("B")[0].count, 2);
  store.setProjectVisibility(["orchid"], "hidden");
  assert.throws(() => together("B"), /not found/, "someone moved out of a hidden project stays hidden");
});

test("an exchange in a project that is now hidden is gone, even if both workers have moved on", (t) => {
  const { store, together } = night(t);
  const providerMove = (name: "A" | "B") => shiftEvent(`move-${name}`, "02:12", name, "task.started", { projectId: "atlas" });
  store.insertEvents([providerMove("A"), providerMove("B")]);
  assert.equal(together("A")[0].count, 2);
  store.setProjectVisibility(["orchid"], "hidden");
  assert.deepEqual(together("A"), []);
});

test("merging a discovered project keeps its exchanges", (t) => {
  const { store, add } = night(t);
  const found = { projectId: undefined, payload: { cwd: "/work/found" } };
  const [{ projectId }] = store.insertEvents([shiftEvent("f1", "02:11", "A", "task.started", { ...found, sessionId: "x" })]);
  add(
    shiftEvent("f2", "02:11", "A", "task.started", { ...found, sessionId: "y" }),
    shiftEvent("f3", "02:12", "A", "agent.message", { ...found, sessionId: "x", recipientAgentId: "y" }),
  );
  assert.equal(store.mergeDiscoveredProject(projectId!, "relay"), true);
  assert.equal(store.workerHistory(idOf("x")).together[0]?.count, 1);
});

test("a delegation back does not hide who started whom, and a new parent does not rewrite it", (t) => {
  const { store, together, add } = night(t);
  const helper = (id: string, type: Event["type"], extra: Partial<Event> = {}) => shiftEvent(id, "02:12", "B", type, { sessionId: "helper", ...extra });
  add(helper("h1", "subagent.started"), helper("h2", "agent.delegated", { recipientAgentId: "A" }), helper("h3", "tool.started", { parentAgentId: "B" }));
  const pair = together("A").find(({ worker }) => worker.id === idOf("helper"))!;
  assert.deepEqual(pair.exchanges.map(({ id }) => id).sort(), ["h1", "h2"]);
  assert.deepEqual(store.workerHistory(idOf("helper")).together.find(({ worker }) => worker.id === idOf("A"))!.exchanges, pair.exchanges);
});

test("persistent assistants on one project see the same exchange from both desks", (t) => {
  const { store } = night(t);
  const ids = ["alice", "bob"].map((name) => stableId("dots", "local", name));
  const say = (id: string, name: string, extra: Partial<Event> = {}) => eventSchema.parse({
    id, version: 1, provider: "dots", instanceId: "local", sessionId: name, agentId: name, projectId: "atlas", type: "agent.status_changed",
    occurredAt: new Date(clockAt("02:12")).toISOString(), provenance: "reported", payload: { name, status: "idle", employee: true }, ...extra,
  });
  store.put("messages", "note", { id: "note", sender: ids[0], recipient: ids[1] });
  store.insertEvents([say("a", "alice"), say("b", "bob"), say("m", "alice", { type: "agent.message", correlationId: "note", payload: {} })]);
  for (const id of ids)
    assert.deepEqual(store.workerHistory(id).together.map(({ count, exchanges: [first] }) => [count, first.from, first.to]), [[1, ids[0], ids[1]]]);
});

test("a long partnership is counted in full, listed in part, and older pages do not repeat it", (t) => {
  const { store, together, add } = night(t);
  add(...Array.from({ length: 60 }, (_, index) => between(`m${index}`, "02:12", "A", "B")));
  const [pair] = together("A");
  assert.deepEqual([pair.count, pair.exchanges.length], [62, exchangeLimit]);
  assert.deepEqual(store.workerHistory(idOf("A"), undefined, { before: "m0" }).together, []);
});

test("privacy mode keeps the count and drops the words", (t) => {
  const { store, add } = night(t);
  add(between("said", "02:12", "A", "B", { payload: { message: "Private words" } }));
  store.setPreferences({ privacyMode: true });
  const { together } = store.workerHistory(idOf("A"));
  assert.equal(together[0].count, 3);
  assert.ok(!JSON.stringify(together).includes("Private words"));
});

test("a database from before this index still opens, in either version", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "aq-shared-history-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, "test.sqlite");
  const before = new Store(file);
  before.db.exec("DROP INDEX events_exchanges");
  before.close();
  const after = new Store(file);
  t.after(() => after.close());
  assert.equal(after.db.pragma("user_version", { simple: true }), 2, "an earlier version refuses any other number");
  assert.ok(after.db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'events_exchanges'").get());
});
