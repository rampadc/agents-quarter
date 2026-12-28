import test from "node:test";
import assert from "node:assert/strict";
import { tenants } from "../src/tower/feed";
import { age, waiting } from "../src/tower/waiting";
import type { OfficeState } from "../src/game/client";

const at = (minute: number) =>
  new Date(Date.UTC(2026, 0, 1, 2, minute)).toISOString();

function office() {
  return {
    groups: [],
    projects: [
      { id: "p", name: "Orchid", visibility: "visible" },
      { id: "q", name: "Relay", visibility: "visible" },
      { id: "h", name: "Hidden", visibility: "hidden" },
    ],
    workers: [
      {
        id: "a",
        name: "Mara",
        status: "waiting for human input",
        attention: { kind: "question", message: "Which fixture?" },
        since: at(1),
      },
      { id: "0", name: "Pip", status: "testing", since: at(5) },
      {
        id: "c",
        name: "Juno",
        projectId: "q",
        status: "blocked",
        attention: { kind: "approval" },
        since: at(9),
      },
      { id: "d", name: "Theo", projectId: "q", status: "blocked", since: at(4) },
      {
        id: "e",
        name: "Ines",
        projectId: "h",
        status: "waiting for human input",
        since: at(8),
      },
      { id: "f", name: "Noor", hidden: true, status: "blocked", since: at(8) },
    ].map((w) => ({ projectId: "p", provider: "codex", ...w })),
    preferences: { privacyMode: false },
  } as unknown as OfficeState;
}

test("Waits on every visible floor are listed newest first", () => {
  assert.deepEqual(
    waiting(tenants(office())).map((w) => [w.project, w.agent, w.need]),
    [
      ["Relay", "Juno", "Approval"],
      ["Relay", "Theo", "Blocked"],
      ["Orchid", "Mara", "Question"],
    ],
  );
});

test("A wait leaves the list once the agent resumes", () => {
  const state = office();
  state.workers[0].status = "testing";
  assert.deepEqual(
    waiting(tenants(state)).map((w) => w.agent),
    ["Juno", "Theo"],
  );
});

test("Privacy mode replaces project and agent names in the list", () => {
  const state = office();
  state.preferences.privacyMode = true;
  const listed = waiting(tenants(state));
  assert.deepEqual(
    listed.map((w) => [w.project, w.agent]),
    [
      ["Project 2", "Agent 1"],
      ["Project 2", "Agent 2"],
      ["Project 1", "Agent 2"],
    ],
  );
});

test("Filtering to one project hides waits elsewhere", () => {
  const state = office();
  state.preferences.soloProjectId = "p";
  assert.deepEqual(
    waiting(tenants(state)).map((w) => w.agent),
    ["Mara"],
  );
});

test("The age of a wait reads in whole minutes, hours and days", () => {
  const start = Date.parse(at(0));
  const after = (minutes: number) => age(at(0), start + minutes * 60_000);
  assert.equal(after(0.5), "just now");
  assert.equal(after(-3), "just now");
  assert.equal(after(1), "1 min");
  assert.equal(after(59.9), "59 min");
  assert.equal(after(60), "1 h");
  assert.equal(after(60 * 24 - 1), "23 h");
  assert.equal(after(60 * 48), "2 d");
});
