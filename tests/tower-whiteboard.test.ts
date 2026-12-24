import { Outings } from "../src/tower/outings";
import test from "node:test";
import assert from "node:assert/strict";
import { CurvePath, LineCurve3, Vector3 } from "three";
import { tenants } from "../src/tower/feed";
import type { OfficeState, OfficeWorker } from "../src/game/client";
import { boardRequests, type ActivityFeed } from "../src/tower/whiteboard";
import { Shifts } from "../src/tower/shift";
import { FloorGrid } from "../src/tower/visitors";

const now = Date.parse("2026-12-04T10:15:00Z");
const worker = (id: string, status = "analysing") =>
  ({
    id,
    status,
    turnId: "one",
    since: new Date(now - 30000).toISOString(),
  }) as OfficeWorker;
const plan = {
  workerId: "a",
  type: "agent.metadata_updated",
  occurredAt: new Date(now).toISOString(),
  payload: { tool: "update_plan" },
  provenance: "observed",
} as ActivityFeed[number];
const message = {
  ...plan,
  type: "agent.message",
  counterpartyWorkerId: "b",
  payload: {},
} as ActivityFeed[number];

test("Ordinary analysis and parentage never trigger a board visit", () => {
  const team = [worker("a"), { ...worker("b"), parentId: "a" }];
  for (const elapsed of [0, 30000, 900000])
    assert.equal(boardRequests(team, [], now + elapsed).size, 0);
  assert.equal(
    boardRequests(team, [{ ...message, type: "subagent.started" }], now).size,
    0,
  );
  assert.deepEqual(
    [...boardRequests(team, [message], now)],
    [
      ["a", "Sync"],
      ["b", "Sync"],
    ],
  );
  assert.equal(boardRequests(team, [message], now + 45000).size, 0);
  assert.equal(
    boardRequests([worker("a"), worker("b", "idle")], [message], now).size,
    0,
  );
});
test("Only a current revision or planning status counts as solo planning", () => {
  const a = worker("a");
  assert.equal(boardRequests([a], [plan], now).get("a"), "Plan");
  assert.equal(boardRequests([a], [{ ...plan, turnId: "old" }], now).size, 0);
  assert.equal(boardRequests([a], [plan], now + 45000).size, 0);
  assert.equal(boardRequests([worker("a", "testing")], [plan], now).size, 0);
  assert.equal(
    boardRequests([worker("a", "planning")], [], now).get("a"),
    "Plan",
  );
});
test("A desk visit reverses the chair animation, reaches the board, then returns to the same desk", () => {
  const actors = new Shifts(() => 20, 1);
  const path = new CurvePath<Vector3>();
  path.add(new LineCurve3(new Vector3(0, 0, 0), new Vector3(-4, 0, -4)));
  const board = new Outings(new FloorGrid(), [path]);
  actors.sync([worker("a")], true);
  const a = actors.actors.get("a")!;
  const tick = () =>
    actors.tick(undefined, (actor) => board.advance(actor, () => true));
  board.sync(actors.actors, false, now, [plan]);
  tick();
  assert.equal(a.step, a.end - 1);
  for (let i = 0; i < 300; i++) tick();
  assert.equal(board.pose(a)?.atBoard, true);
  board.sync(actors.actors, false, now + 46000, [plan]);
  for (let i = 0; i < 300; i++) tick();
  assert.equal(board.pose(a), undefined);
  assert.equal(a.step, a.end);
  assert.equal(a.seat, 0);
});

function planningGroup(count: number) {
  const actors = new Shifts(() => 20, count);
  const paths = Array.from({ length: count }, (_, i) => {
    const path = new CurvePath<Vector3>();
    path.add(new LineCurve3(new Vector3(i, 0, 0), new Vector3(i - 4, 0, -4)));
    return path;
  });
  const board = new Outings(new FloorGrid(), paths);
  actors.sync(paths.map((_, i) => worker(String(i), "planning")), true);
  board.sync(actors.actors, true, now);
  return { actors, board, team: [...actors.actors.values()] };
}

test("Whiteboard speakers take turns without snapping at a handoff or the loop", () => {
  for (const count of [1, 2, 3, 4]) {
    const { board, team } = planningGroup(count);
    const poses = (frame: number) => team.map((a) => board.pose(a, frame)!);
    let previous = poses(0);
    for (let frame = 1; frame <= 48 * count; frame++) {
      const current = poses(frame);
      assert.equal(
        current.findIndex((p) => p.gesture < 48),
        Math.floor(frame / 48) % count,
      );
      current.forEach((pose, i) => {
        assert.ok(pose.atBoard);
        const yaw = (m: typeof pose.root) =>
          Math.atan2(m.elements[8], m.elements[0]);
        assert.ok(Math.abs(yaw(pose.root) - yaw(previous[i].root)) < 0.1);
        assert.ok(pose.gesture >= 0 && pose.gesture < 72);
        if (pose.gesture < 48) assert.equal(pose.gesture, frame % 48);
        assert.deepEqual(
          pose.root.elements.slice(12),
          previous[i].root.elements.slice(12),
        );
      });
      previous = current;
    }
    assert.deepEqual(previous, poses(0));
    if (count > 1) {
      const before = poses(40);
      const during = poses(44);
      // The incoming speaker starts turning before the outgoing speaker.
      assert.notDeepEqual(during[1].root, before[1].root);
      assert.deepEqual(during[0].root, before[0].root);
      assert.notEqual(during[0].gesture, during[1].gesture);
    }
  }
});

test("A new listener keeps the current speaker's gesture intact and can take over", () => {
  const { actors, board, team } = planningGroup(3);
  const [first, second, third] = team;
  const tick = () =>
    actors.tick(undefined, (a) => board.advance(a, () => true));
  // Begin with two at the board. A third walks over while the first is speaking.
  third.worker = worker("2", "testing");
  board.sync(actors.actors, false, now);
  for (let i = 0; i < 180; i++) tick();
  assert.equal(board.pose(third), undefined);
  third.worker = worker("2", "planning");
  board.sync(actors.actors, false, now);
  const clock = 2 * 48 + 17;
  assert.equal(board.pose(first, clock)?.gesture, 17);
  for (let i = 0; i < 180; i++) tick();
  assert.ok(board.pose(third, clock + 1)?.atBoard);
  assert.equal(board.pose(first, clock + 1)?.gesture, 18);
  first.worker = worker("0", "testing");
  board.sync(actors.actors, false, now);
  tick();
  assert.equal(board.pose(second, clock + 2)?.gesture, 0);
  assert.equal(board.pose(third, clock + 50)?.gesture, 0);
});

test("Waiting agents share the break areas and reclaim their own desks", () => {
  const actors = new Shifts(() => 30, 2);
  const grid = new FloorGrid();
  grid.breaks.push(
    { kind: "tea", target: new Vector3(-10, 0.265, -9.6), angle: 0 },
    {
      kind: "sofa",
      target: new Vector3(4, 0, -3),
      seat: new Vector3(4, 0.148, -3.7),
      angle: Math.PI,
    },
  );
  const outings = new Outings(
    grid,
    [-4, 4].map((x) => {
      const path = new CurvePath<Vector3>();
      path.add(new LineCurve3(new Vector3(x, 0, 5), new Vector3(x, 0, 0)));
      return path;
    }),
  );
  function advance() {
    for (let i = 0; i < 600; i++)
      actors.tick(undefined, (a) => outings.advance(a, () => true));
  }
  const team = [worker("a"), worker("b")];
  actors.sync(team, true);
  outings.sync(actors.actors, true, now);
  const members = [...actors.actors.values()];
  const desks = members.map((a) => a.seat);
  actors.sync([worker("a", "idle"), worker("b", "waiting for human input")]);
  outings.sync(actors.actors, false, now);
  assert.ok(outings.pending);
  advance();
  const poses = members.map((a) => outings.pose(a));
  assert.deepEqual(poses.map((p) => p?.rest).sort(), ["sofa", "tea"]);
  assert.equal(poses.find((p) => p?.rest === "sofa")?.sit, 13);
  actors.sync(team.reverse());
  outings.sync(actors.actors, false, now + 60000);
  advance();
  assert.deepEqual(
    members.map((a) => a.seat),
    desks,
  );
  for (const a of members) {
    assert.equal(a.step, a.end);
    assert.ok(!outings.pose(a));
  }
});

for (const provider of ["codex", "claude-code"]) {
  test(`Main ${provider} threads keep their desk across read receipts and leave only after the break expires`, () => {
    const minute = 60_000;
    const main = {
      ...worker("main"),
      type: "contractor",
      provider,
      projectId: "p",
      since: new Date(now).toISOString(),
    } as OfficeWorker;
    const state = {
      projects: [{ id: "p", name: "Studio", visibility: "visible" }],
      groups: [],
      workers: [main],
      preferences: { privacyMode: false },
    } as unknown as OfficeState;
    const shifts = new Shifts(() => 30, 1);
    const grid = new FloorGrid();
    grid.breaks.push({
      kind: "sofa",
      target: new Vector3(4, 0, -3),
      seat: new Vector3(4, 0.148, -3.7),
      angle: Math.PI,
    });
    const path = new CurvePath<Vector3>();
    path.add(new LineCurve3(new Vector3(4, 0, 5), new Vector3(4, 0, 0)));
    const outings = new Outings(grid, [path]);
    function sync(minutes: number, initial = false) {
      const time = now + minutes * minute;
      const floor = tenants(state, time)[0];
      shifts.sync(floor.workers, initial);
      outings.sync(shifts.actors, initial, time);
      for (let i = 0; i < 600; i++)
        shifts.tick(undefined, (a) => outings.advance(a, () => true));
      return floor;
    }
    sync(0, true);
    const actor = shifts.actors.get("main")!;
    main.status = "completed";
    main.completion = { id: "first", current: true, unread: true, message: null };
    assert.equal(sync(1).lit, true);
    assert.equal(outings.pose(actor)?.rest, "sofa");
    main.completion.unread = false;
    main.departed = true;
    assert.equal(sync(29).lit, true);
    assert.equal(shifts.actors.get("main"), actor);
    assert.equal(outings.pose(actor)?.sit, 13);
    main.status = "implementing";
    main.turnId = "two";
    main.departed = false;
    main.completion.current = false;
    assert.equal(sync(29).lit, true);
    assert.equal(shifts.actors.get("main"), actor);
    assert.equal(actor.step, actor.end);
    assert.ok(!outings.pose(actor));
    main.status = "completed";
    main.since = new Date(now + 30 * minute).toISOString();
    main.completion = {
      id: "second",
      current: true,
      unread: true,
      message: null,
    };
    sync(59, true);
    assert.equal(outings.pose(shifts.actors.get("main")!)?.rest, "sofa");
    const expired = sync(60);
    assert.equal(shifts.actors.size, 0);
    assert.equal(expired.lit, true);
    assert.equal(expired.workers[0].completion?.unread, true);
    main.completion.unread = false;
    assert.equal(sync(61).lit, false);
    state.preferences.departureMinutes = 5;
    assert.equal(sync(34, true).workers.length, 1);
    assert.equal(sync(35).workers.length, 0);
    main.type = "subagent";
    assert.equal(sync(31).workers.length, 0);
  });
}
