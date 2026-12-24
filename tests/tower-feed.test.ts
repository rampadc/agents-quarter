import test from "node:test";
import assert from "node:assert/strict";
import { tenants } from "../src/tower/feed";
import type { OfficeState } from "../src/game/client";

test("Tower keeps families together and counts only visible work and unread completions", () => {
  const state = {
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

test("Only visible agents doing active work light a project floor", () => {
  const state = {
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
    assert.equal(lit(), false, status);
  }
  worker.status = "testing";
  assert.equal(lit(), true);
  worker.status = "completed";
  worker.completion = { id: "result", unread: true, message: null };
  assert.equal(lit(), false);
});
