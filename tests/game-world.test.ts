import test from "node:test";
import assert from "node:assert/strict";
import { Movement, key } from "../src/navigation";
import {
  fixedFurnishings,
  observedConversations,
  planningTiles,
  resolveRoom,
  roomCapacity,
  roomLayout,
  roomNavigation,
  roomWidths,
  roomWidthFor,
  RoomSeats,
  type OfficeState,
} from "../src/game/world-layout";
import {
  displayWorkerState,
  shouldExitOffice,
  wasWorkFinished,
  workerNotice,
  type OfficeWorker,
} from "../src/game/simulation";

const group = (
  id: string,
  kind: OfficeState["groups"][number]["kind"],
  parentId: string | null,
  order: number,
) => ({ id, name: id, kind, parentId, order, theme: "office" as const });
const project = (
  id: string,
  groupId: string | null,
  extra: Partial<OfficeState["projects"][number]> = {},
) => ({
  id,
  name: id,
  groupId,
  visibility: "visible" as const,
  ignored: false,
  ...extra,
});

test("each expansion adds space and preserves routes to the desks and planning board", () => {
  assert.equal(roomWidthFor([]), 6);
  assert.deepEqual([...new Set(roomLayout.desks.map((_, index) => roomWidthFor([index])))], [6, 12]);
  assert.equal(roomWidthFor([], [{ x: 7.5, y: 7 }]), 9);
  const boards = fixedFurnishings.filter(({ type }) => type === "whiteboard");
  const chairs = new Set(roomLayout.desks.map(({ seat }) => key(seat)));
  assert.equal(boards.length, 2);
  assert.equal(planningTiles.filter(({ x }) => x < roomWidthFor([])).length, 2);
  assert.equal(new Set(planningTiles.map(key)).size, planningTiles.length);
  for (const width of roomWidths) {
    const layout = roomNavigation(width);
    const desks = roomLayout.desks.filter((_, index) => roomWidthFor([index]) <= width);
    assert.deepEqual(layout.desks, desks);
    const board = planningTiles.filter(({ x }) => x < width);
    for (const point of board) {
      assert.ok(boards.some(({ x, y }) => x < width && Math.abs(x - point.x) === 1 && y + 1 === point.y));
      assert.ok(!chairs.has(key(point)) && !layout.blocked.has(key(point)));
    }
    for (const target of [...desks.map(({ seat }) => seat), ...board]) {
      const movement = new Movement(layout.entrance);
      assert.ok(movement.goTo(target, layout), `No route to ${key(target)} at room width ${width}`);
      movement.step(100);
      assert.ok(movement.goTo(layout.entrance, layout));
      movement.step(0.125);
      assert.ok(movement.goTo(target, layout), `No route back to ${key(target)} from a departing step`);
    }
  }
});

test("activity visuals follow worker observations and unread completions", () => {
  assert.equal(displayWorkerState({ status: "analysing" }), "Working");
  assert.equal(displayWorkerState({ status: "planning" }), "Planning");
  assert.equal(displayWorkerState({ status: "testing" }), "Working");
  assert.equal(displayWorkerState({ status: "interrupted" }), "Stopped");
  assert.equal(displayWorkerState({ status: "waiting for human input" }), "Awaiting action");
  const unread = { message: null, unread: true };
  assert.equal(workerNotice({ status: "waiting for human input", completion: unread }), "attention");
  assert.equal(workerNotice({ status: "completed", completion: { ...unread, unread: false } }), null);
  assert.equal(workerNotice({ status: "planning", completion: unread }), "completed");
  assert.equal(workerNotice({ status: "completed", provider: "demo" }), "completed");
});

test("finished workers keep their desks until their completion is read", () => {
  const completion = { message: null, unread: true };
  for (const status of ["completed", "idle", "inactive", "interrupted", "failed"] as const) {
    assert.equal(wasWorkFinished({ status, completion }), true);
    assert.equal(shouldExitOffice({ status, completion }), false);
    assert.equal(shouldExitOffice({ status, completion: { ...completion, unread: false } }), true);
  }
  assert.equal(shouldExitOffice({ status: "completed" }), true);
  assert.equal(shouldExitOffice({ status: "inactive", departed: true }), true);
  assert.equal(shouldExitOffice({ status: "inactive", departed: true, completion }), false);
  assert.equal(wasWorkFinished({ status: "idle" }), false);
  assert.equal(wasWorkFinished({ status: "planning", completion }), false);
});

test("an unread completion from another turn does not mark resumed work done", () => {
  const completion = { message: "Previous output", unread: true, current: false };
  const resumed = { status: "implementing", completion } as const;
  assert.equal(displayWorkerState(resumed), "Working");
  assert.equal(wasWorkFinished(resumed), false);
  assert.equal(shouldExitOffice(resumed), false);
  assert.equal(workerNotice(resumed), null);
  assert.equal(workerNotice({ ...resumed, status: "waiting for human input" }), "attention");
  assert.equal(wasWorkFinished({ ...resumed, status: "idle" }), false);
});
const worker = (
  id: string,
  projectId: string | null,
  extra: Partial<OfficeWorker> = {},
): OfficeWorker => ({
  id,
  name: id,
  projectId,
  status: "implementing",
  type: "contractor",
  ...extra,
});

const state: OfficeState = {
  groups: [
    group("personal", "organization", null, 4),
    group("home", "workspace", "personal", 5),
    group("engineering", "workspace", "company", 2),
    group("company", "organization", null, 0),
    group("annex", "workspace", "company", 1),
    group("floor", "floor", "engineering", 3),
    group("isolated", "organization", "company", 6),
    group("lab", "workspace", "isolated", 0),
  ],
  projects: [
    project("engine", "floor"),
    project("portal", "engineering"),
    project("shell", "home"),
    project("secret", "engineering", { visibility: "hidden" }),
    project("excluded", "engineering", { visibility: "excluded" }),
    project("ignored", "engineering", { ignored: true }),
    project("inbox", null),
    project("separate", "lab"),
  ],
  workers: [
    worker("a", "engine", { groupId: "home", task: "Live task" }),
    worker("b", "portal", { status: "inactive", departed: true }),
    worker("c", "shell"),
    worker("d", "secret"),
    worker("e", "excluded"),
    worker("f", "ignored"),
    worker("g", "inbox"),
    worker("h", null, { type: "employee" }),
    worker("i", "engine", { hidden: true }),
    worker("j", "separate"),
  ],
};

test("Phaser renders assigned visible projects inside the selected workspace boundary", () => {
  const auto = resolveRoom(
    { ...state, workers: state.workers.filter(({ id }) => id !== "j") },
    null,
  );
  assert.equal(auto.id, "engineering");
  assert.deepEqual(
    auto.workers.map(({ id }) => id),
    ["a", "b"],
  );
  assert.deepEqual(
    auto.workers.map(({ projectName, status, departed }) => [
      projectName,
      status,
      departed,
    ]),
    [
      ["engine", "implementing", undefined],
      ["portal", "inactive", true],
    ],
  );
  assert.equal(auto.workers[0].task, "Live task");
  assert.deepEqual(
    resolveRoom(state, "floor").workers.map(({ id }) => id),
    ["a"],
  );
  assert.deepEqual(
    resolveRoom(state, "personal").workers.map(({ id }) => id),
    ["c"],
  );
  assert.deepEqual(resolveRoom(state, "missing").workers, []);
  assert.equal(resolveRoom(state, "company").id, "company");
  assert.deepEqual(
    resolveRoom(state, "company").workers.map((w) => w.id),
    ["a", "b"],
  );
  assert.deepEqual(
    resolveRoom(
      { ...state, preferences: { soloProjectId: "portal" } },
      "engineering",
    ).workers.map(({ id }) => id),
    ["b"],
  );
});

test("auto-selected workspace counts completed workers with unread notices", () => {
  const { id } = resolveRoom({
    ...state,
    workers: [
      worker("read", "shell", { status: "completed" }),
      worker("unread", "engine", { status: "completed", departed: true, completion: { message: null, unread: true } }),
    ],
  }, null);
  assert.equal(id, "engineering");
});

test("a room holds sixteen distinct seats and pages keep surviving workers' seats", () => {
  assert.equal(roomCapacity, 16);
  const chairs = new Set(roomLayout.desks.map(({ seat }) => key(seat)));
  assert.equal(chairs.size, roomCapacity);
  for (const { seat } of roomLayout.desks) {
    const movement = new Movement(roomLayout.entrance);
    assert.ok(movement.goTo(seat, roomLayout), `No route to seat ${key(seat)}`);
    assert.ok(
      movement.path
        .slice(0, -1)
        .every(
          (point) =>
            !chairs.has(key(point)) && !roomLayout.blocked.has(key(point)),
        ),
    );
    movement.step(100);
    assert.deepEqual(movement.position, seat);
    assert.ok(movement.goTo(roomLayout.entrance, roomLayout));
    movement.step(0.125);
    assert.ok(movement.goTo(seat, roomLayout));
    movement.step(100);
    assert.deepEqual(movement.position, seat);
  }

  const rooms = new RoomSeats();
  const ids = Array.from({ length: 100 }, (_, index) => `agent-${index}`);
  const seatKeys = ids.map((id) => {
    const { page, desk } = rooms.reserve(id, ids[0]);
    return `${page}:${desk.id}`;
  });
  assert.equal(new Set(seatKeys).size, 100);
  assert.equal(rooms.pageCount, 7);
  const survivor = rooms.get("agent-22");
  rooms.reconcile(new Set(ids.slice(1, 24)));
  assert.equal(rooms.pageCount, 2);
  assert.deepEqual(rooms.get("agent-22"), survivor);
  assert.equal(rooms.reserve("replacement", ids[0]).index, 0);
});

test("each workstation has two seats on either side of a shared tabletop", () => {
  const rooms = new RoomSeats();
  for (let index = 0; index < roomCapacity; index += 4) {
    const leadId = `lead-${index}`;
    const lead = rooms.reserve(leadId);
    const family = [lead, ...[1, 2, 3].map((seat) => rooms.reserve(`${leadId}-${seat}`, leadId))];
    const { x, y } = lead.desk.islandOrigin;
    assert.ok(family.every(({ desk }) => desk.islandOrigin.x === x && desk.islandOrigin.y === y));
    assert.deepEqual(family.map(({ desk }) => desk.facing), ["front", "back", "front", "back"]);
    assert.deepEqual(family.map(({ desk }) => desk.chairAnchor), [
      { x: x - 1, y: y - 1.5 }, { x: x - 1, y: y + 1.5 },
      { x: x + 1, y: y - 1.5 }, { x: x + 1, y: y + 1.5 },
    ]);
    assert.deepEqual(family.map(({ desk }) => desk.equipmentAnchor), [
      { x: x - 1, y: y - 0.5 }, { x: x - 1, y: y + 0.5 },
      { x: x + 1, y: y - 0.5 }, { x: x + 1, y: y + 0.5 },
    ]);
    const width = roomWidthFor([lead.index]);
    assert.ok(family.every(({ index }) => roomWidthFor([index]) === width));
    const layout = roomNavigation(width);
    for (const row of [y - 1, y]) {
      for (const column of [x - 2, x - 1, x, x + 1]) {
        assert.ok(layout.blocked.has(key({ x: column, y: row })));
      }
    }
  }
});

test("families spill to the nearest free island and reunite after a departure", () => {
  const rooms = new RoomSeats();
  const peer = rooms.reserve("peer");
  const lead = rooms.reserve("lead");
  const child = rooms.reserve("child", "lead");
  const twins = ["twin-one", "twin-two"].map((id) => rooms.reserve(id, "lead"));
  assert.deepEqual([lead, child, ...twins].map(({ workstation }) => workstation), [1, 1, 1, 1]);
  assert.equal(peer.workstation, 0);
  const next = rooms.reserve("next", "lead");
  assert.equal(next.workstation, 2);
  rooms.release("child");
  assert.deepEqual(rooms.get("lead"), lead);
  assert.deepEqual(rooms.get("peer"), peer);
  assert.deepEqual(rooms.get("twin-one"), twins[0]);
  assert.deepEqual(rooms.get("twin-two"), twins[1]);
  assert.deepEqual(rooms.get("next"), child);
  rooms.release("next");
  assert.deepEqual(["lead", "twin-one", "twin-two"].map((id) => rooms.get(id)), [lead, ...twins]);
  assert.deepEqual(rooms.reserve("replacement", "lead"), child);
});

test("interleaved observations seat the lead and its full team before unrelated teams", () => {
  const team = ["alpha-one", "beta-one", "beta", "alpha-two", "alpha", "alpha-three", "alpha-four", "alpha-five", "beta-two"];
  const { workers } = resolveRoom({ ...state, workers: team.map((id, index) => worker(id, "engine", {
    firstObservedAt: `2026-12-05T00:00:0${index}Z`,
    parentId: id.includes("-") ? id.split("-")[0] : null,
  })) }, "engineering");
  const rooms = new RoomSeats();
  assert.deepEqual(workers.map(({ id, teamId }) => {
    const { workstation, seat } = rooms.reserve(id, teamId);
    return [id, workstation, seat];
  }), [
    ["alpha", 0, 0], ["alpha-one", 0, 1], ["alpha-two", 0, 2], ["alpha-three", 0, 3],
    ["alpha-four", 1, 0], ["alpha-five", 1, 1], ["beta", 2, 0], ["beta-one", 2, 1], ["beta-two", 2, 2],
  ]);
});

test("a lead appearing after its children joins their reserved island", () => {
  const children = ["a-child", "b-child", "d-child"].map((id) => worker(id, "engine", { parentId: "lead" }));
  const other = worker("c-other", "engine");
  const rooms = new RoomSeats();
  const seat = (records: OfficeWorker[]) => resolveRoom({ ...state, workers: records }, "engineering").workers.map(({ id, teamId }) => rooms.reserve(id, teamId));
  const before = seat([...children, other]);
  assert.deepEqual(before.map(({ workstation, seat }) => [workstation, seat]), [[0, 1], [0, 2], [0, 3], [1, 0]]);
  const [lead, ...after] = seat([...children, other, worker("lead", "engine")]);
  assert.equal(lead.workstation, 0);
  assert.equal(lead.seat, 0);
  assert.deepEqual(after, before);
});

test("four subagents can use all seats while their lead is absent", () => {
  const rooms = new RoomSeats();
  const children = ["first", "second", "third", "fourth"];
  const before = children.map((id) => rooms.reserve(id, "lead"));
  assert.deepEqual(before.map(({ workstation, seat }) => [workstation, seat]), [[0, 1], [0, 2], [0, 3], [0, 0]]);
  assert.deepEqual(rooms.reserve("lead"), before[3]);
  assert.equal(rooms.get("fourth")?.workstation, 1);
  assert.deepEqual(children.slice(0, 3).map((id) => rooms.get(id)), before.slice(0, 3));
});

test("only new, observed events between visible workers start paired speech bubbles", () => {
  const { workers } = resolveRoom({ ...state, workers: [
    worker("lead", "engine"),
    worker("child", "engine", { parentId: "lead" }),
    worker("grandchild", "engine", { parentId: "child" }),
    worker("private", "secret", { parentId: "lead" }),
  ] }, "engineering");
  assert.deepEqual(workers.map(({ id, teamId }) => [id, teamId]), [
    ["lead", "lead"], ["child", "lead"], ["grandchild", "lead"],
  ]);
  const visible = new Map(workers.map((member) => [member.id, member]));
  const started = { id: "started", type: "subagent.started", workerId: "child", provenance: "observed" } as const;
  const sent = { id: "sent", type: "agent.message", workerId: "lead", counterpartyWorkerId: "child", provenance: "reported" } as const;
  assert.deepEqual(observedConversations(undefined, [started], visible), []);
  assert.deepEqual(observedConversations([started], [started, sent], visible), [["lead", "child"]]);
  assert.deepEqual(observedConversations([], [
    { ...started, provenance: "inferred" },
    { ...started, workerId: "private" },
    { ...sent, counterpartyWorkerId: "private" },
    { ...sent, counterpartyWorkerId: undefined },
  ], visible), []);
  assert.deepEqual(observedConversations([], [started], visible), [["child", "lead"]]);
});
