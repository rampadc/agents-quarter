import test from "node:test";
import assert from "node:assert/strict";
import { projectIndex, projectLocation } from "../src/tower/commons";
import { tenants } from "../src/tower/feed";
import type { OfficeState } from "../src/game/client";

test("Tower keeps families together and counts only visible work and unread completions", () => {
  const state = {
    groups: [],
    projects: [
      { id: "p", name: "Studio", visibility: "visible" },
      { id: "h", name: "Hidden", visibility: "hidden" },
    ],
    workers: [
      { id: "a", parentId: "b", status: "waiting for human input" },
      { id: "b", status: "planning" },
      { id: "c", status: "completed", completion: { unread: true } },
      { id: "d", status: "completed" },
      { id: "e", hidden: true },
      { id: "f", projectId: "h" },
      { id: "g", projectId: null },
    ].map((w) => ({ projectId: "p", provider: "codex", ...w })),
    preferences: { privacyMode: false },
  } as unknown as OfficeState;
  const floors = tenants(state);
  assert.deepEqual(
    floors.map((f) => f.name),
    ["Studio", "Inbox"],
  );
  assert.deepEqual(
    floors[0].workers.map((w) => w.id),
    ["b", "a", "c"],
  );
  assert.equal(floors[0].task, "3 agents · 1 needs input · 1 finished");
  state.preferences.privacyMode = true;
  assert.deepEqual(
    tenants(state).map((f) => f.name),
    ["Project 1", "Project 2"],
  );
});

test("Visible agents and undismissed results keep a floor lit", () => {
  const state = {
    groups: [],
    projects: [{ id: "p", name: "Studio", visibility: "visible" }],
    workers: [],
    preferences: { privacyMode: false },
  } as unknown as OfficeState;
  const lit = () => tenants(state)[0].lit;
  assert.equal(lit(), false);
  const worker = {
    id: "a",
    projectId: "p",
    status: "planning",
  } as OfficeState["workers"][number];
  state.workers.push(worker);
  assert.equal(lit(), true);
  worker.hidden = true;
  assert.equal(lit(), false);
  worker.hidden = false;
  for (const status of [
    "idle",
    "waiting for human input",
    "inactive",
    "blocked",
    "disconnected",
    "failed",
  ] as const) {
    worker.status = status;
    assert.equal(lit(), true, status);
  }
  worker.status = "testing";
  assert.equal(lit(), true);
  worker.status = "completed";
  worker.completion = { id: "result", unread: true, message: null };
  assert.equal(lit(), true);
  worker.completion.unread = false;
  assert.equal(lit(), false);
});

test("Directory groups projects by office, applies solo scope and excludes hidden entries before allocating floors", () => {
  const state = {
    groups: [
      { id: "north", kind: "organization" },
      { id: "lab", kind: "workspace", parentId: "north" },
      { id: "south", kind: "organization" },
    ],
    projects: [
      { id: "a", groupId: "south" },
      { id: "b", groupId: "lab" },
      { id: "c", groupId: "north" },
      { id: "d", groupId: "lab", ignored: true },
    ].map((p) => ({ ...p, name: p.id, visibility: "visible" })),
    workers: [],
    preferences: { privacyMode: false },
  } as unknown as OfficeState;
  const ids = () => tenants(state).map((t) => t.id);
  assert.deepEqual(ids(), ["b", "c", "a"]);
  state.preferences.soloGroupId = "north";
  assert.deepEqual(ids(), ["b", "c"]);
  state.preferences.soloGroupId = "lab";
  assert.deepEqual(ids(), ["b"]);
  state.preferences.soloGroupId = null;
  state.preferences.soloProjectId = "a";
  assert.deepEqual(ids(), ["a"]);
});

test("Project pages fill 5F to 20F, with the first four floors always reserved", () => {
  assert.deepEqual(projectLocation(0), { page: 0, floor: 5 });
  assert.deepEqual(projectLocation(15), { page: 0, floor: 20 });
  assert.deepEqual(projectLocation(16), { page: 1, floor: 5 });
  for (let i = 0; i < 65; i++) {
    const { page, floor } = projectLocation(i);
    assert.equal(projectIndex(page, floor), i);
    assert.equal(projectIndex(page, 4), -1);
    assert.equal(projectIndex(page, 21), -1);
  }
});
