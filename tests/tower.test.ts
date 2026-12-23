import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { type Event, projectSchema } from "../server/domain";
import { Store } from "../server/store";
import { OfficeClient, type OfficeState } from "../src/game/client";
import { buildTower, findStoreys, visibleRows, whoNeedsMe } from "../src/game/tower";
import { clockAt, lateShift, openLateShift, shiftStart } from "./fixtures/late-shift";

function atNight(run: (store: Store, tower: () => ReturnType<typeof buildTower>) => void) {
  mock.timers.enable({ apis: ["Date"], now: shiftStart });
  const store = new Store();
  try {
    openLateShift(store);
    mock.timers.setTime(clockAt("02:13"));
    store.insertEvents(lateShift);
    run(store, () => buildTower({ ...store.office(), preferences: store.preferences() } as unknown as OfficeState));
  } finally {
    store.close();
    mock.timers.reset();
  }
}
const summary = (tower: ReturnType<typeof buildTower>) =>
  tower.flatMap(({ storeys }) => storeys.map(({ name, level, active, awaiting, finished, bays }) =>
    ({ name, level, active, awaiting, finished, workers: bays.map(({ worker }) => worker.name).sort().join("") })));

test("at 02:13 only Relay and Orchid hold work, with one question and one separate completion", () => {
  atNight((store, tower) => {
    const expected = [
      { name: "Atlas", level: 3, active: 0, awaiting: 0, finished: 0, workers: "" },
      { name: "Orchid", level: 2, active: 0, awaiting: 1, finished: 1, workers: "AB" },
      { name: "Relay", level: 1, active: 1, awaiting: 0, finished: 0, workers: "C" },
    ];
    assert.deepEqual(summary(tower()), expected);
    assert.deepEqual(whoNeedsMe(tower(), store.office().workers as never).map(({ worker, place }) => [place?.storey.name, worker.name]), [["Orchid", "A"]]);
    store.insertEvents(lateShift);
    assert.deepEqual(summary(tower()), expected);
  });
});

test("hidden and excluded floors leave no count, name, search result or numbering gap", () => {
  for (const visibility of ["hidden", "excluded"] as const) {
    atNight((store, tower) => {
      const orchid = store.office().projects.find(({ id }) => id === "orchid")!;
      store.saveProject(projectSchema.parse({ ...orchid, visibility }));
      assert.deepEqual(tower()[0].storeys.map(({ name, level }) => [name, level]), [["Atlas", 2], ["Relay", 1]]);
      assert.deepEqual(whoNeedsMe(tower(), store.office().workers as never), []);
      assert.deepEqual(findStoreys(tower()[0], "orchid"), []);
      assert.doesNotMatch(JSON.stringify(tower()), /orchid|Parser fixture|Which fixture/i);
    });
  }
});

test("privacy mode masks floor names and unassigned projects have no floor", () => {
  atNight((store, tower) => {
    store.saveProject(projectSchema.parse({ id: "loose", name: "Loose" }));
    store.setPreferences({ privacyMode: true });
    assert.deepEqual(tower().map(({ storeys }) => storeys.map(({ name }) => name)),
      [["Private project 1", "Private project 2", "Private project 3"]]);
    assert.deepEqual(findStoreys(tower()[0], "relay"), []);
  });
});

test("a lost connection reads as disconnected, never as finished", () => {
  atNight((store, tower) => {
    store.insertEvents([{ ...lateShift[6], id: "lost", type: "provider.disconnected",
      occurredAt: new Date(clockAt("02:12")).toISOString() } as Event]);
    const relay = tower()[0].storeys.find(({ name }) => name === "Relay")!;
    assert.deepEqual([relay.stale, relay.active, relay.finished], [1, 0, 0]);
  });
});

test("search finds floors by name, number and occupant", () => {
  atNight((_store, tower) => {
    const names = (query: string) => findStoreys(tower()[0], query).map(({ name }) => name);
    assert.deepEqual(names(" ORCH "), ["Orchid"]);
    assert.deepEqual(names("1"), ["Relay"]);
    assert.deepEqual(names("02"), ["Orchid"]);
    assert.deepEqual(names("c"), ["Orchid", "Relay"]);
    assert.equal(names("").length, 3);
  });
});

test("a sixty floor tower renders only the rows near the viewport", () => {
  assert.deepEqual(visibleRows(60, 0, 580, 58), { start: 0, end: 14 });
  assert.deepEqual(visibleRows(60, 2900, 580, 58), { start: 46, end: 60 });
});

test("the last floor chosen wins when an earlier trip is still in flight", async () => {
  const client = Object.create(OfficeClient.prototype) as any;
  const releases: Array<() => void> = [];
  const events: unknown[][] = [];
  Object.assign(client, {
    trip: 0, listeners: new Set(), ready: false,
    game: { events: { emit: (...event: unknown[]) => events.push(event) } },
    mutate: () => new Promise<void>((release) => releases.push(release)),
    snapshot: { state: {
      groups: [], preferences: { mode: "real", soloGroupId: "elsewhere", soloProjectId: null },
      projects: ["slow", "quick"].map((id) => projectSchema.parse({ id, name: id, groupId: "quarter" })),
    } },
  });
  const slow = client.focus({ id: "worker", projectId: "slow" });
  const quick = client.enterProject("quick");
  releases[1]();
  assert.equal(await quick, true);
  releases[0]();
  await slow;
  assert.equal(client.snapshot.selectedProjectId, "quick");
  assert.ok(!events.some(([name]) => name === "office-focus"));

  const pending = client.enterProject("slow");
  await assert.rejects(client.enterProject("removed"));
  releases[2]();
  assert.equal(await pending, true);

  const overtaken = client.enterProject("quick");
  await client.focus({ id: "employee", projectId: null, groupId: null });
  releases[3]();
  assert.equal(await overtaken, false);
});

test("someone waiting without a project is still listed", () => {
  const worker = { id: "e", name: "E", projectId: null, hidden: false, status: "waiting for human input", since: "" };
  assert.deepEqual(whoNeedsMe([], [worker] as never).map(({ worker: { name }, place }) => [name, place]), [["E", null]]);
});
