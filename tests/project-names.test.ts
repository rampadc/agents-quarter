import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "../server/store";
import {
  parseProjectName,
  syncCodexProjectNames,
} from "../server/project-names";
import { projectSchema, groupSchema, type Project } from "../server/domain";
test("explicit org separator and Default fallback tolerate whitespace without guessing directory names", () => {
  assert.deepEqual(parseProjectName("  Example Studio --  Security work  "), {
    org: "Example Studio",
    name: "Security work",
    convention: true,
  });
  assert.deepEqual(parseProjectName("Bash dotfiles"), {
    org: "Default",
    name: "Bash dotfiles",
    convention: false,
  });
  assert.equal(parseProjectName("Org -- App -- UI").name, "App -- UI");
  assert.equal(parseProjectName("Org--App").org, "Default");
});
test("Codex names create organisation/workspace/floors and renames preserve project/floor identities", () => {
  const s = new Store();
  try {
    syncCodexProjectNames(s, [
      { id: "native-1", label: "Example Studio -- Security", path: "/work/a" },
      { id: "native-2", label: "Notes", path: "/work/b" },
    ]);
    let p = s
      .list<Project>("projects")
      .find((p) => p.codexProjectId === "native-1")!;
    const id = p.id,
      floor = p.groupId;
    assert.equal(
      s.get<any>(
        "groups",
        s.get<any>("groups", s.get<any>("groups", floor!).parentId).parentId,
      ).name,
      "Example Studio",
    );
    syncCodexProjectNames(s, [
      { id: "native-1", label: "Oblirox -- New name", path: "/work/a" },
      { id: "native-2", label: "Notes", path: "/work/b" },
    ]);
    p = s.get<Project>("projects", id)!;
    assert.equal(p.name, "New name");
    assert.equal(p.groupId, floor);
    assert.equal(s.list("projects").length, 2);
    assert.ok(!s.list<any>("groups").some((g) => g.name === "Example Studio"));
    assert.ok(s.list<any>("groups").some((g) => g.name === "Default"));
    assert.equal(
      syncCodexProjectNames(s, [
        { id: "native-1", label: "Oblirox -- New name", path: "/work/a" },
        { id: "native-2", label: "Notes", path: "/work/b" },
      ]).updated,
      0,
    );
  } finally {
    s.close();
  }
});
test("manual assignment and hidden/excluded choices survive later source renames", () => {
  const s = new Store();
  try {
    syncCodexProjectNames(s, [
      { id: "native", label: "Org -- First", path: "/work/a" },
    ]);
    const p = s.list<Project>("projects")[0];
    const g = groupSchema.parse({
      id: "private",
      name: "My own office",
      kind: "workspace",
    });
    s.saveGroup(g);
    s.saveProject({
      ...p,
      groupId: g.id,
      grouping: "manual",
      name: "My alias",
      visibility: "hidden",
    });
    syncCodexProjectNames(s, [
      { id: "native", label: "Other -- Renamed", path: "/work/a" },
    ]);
    const mapped = s.get<Project>("projects", p.id)!;
    assert.equal(mapped.groupId, g.id);
    assert.equal(mapped.name, "My alias");
    assert.equal(mapped.visibility, "hidden");
    assert.equal(mapped.codexName, "Other -- Renamed");
    s.saveProject({
      ...mapped,
      visibility: "excluded",
      grouping: "codex-name",
    });
    syncCodexProjectNames(s, [
      { id: "native", label: "Yet another -- New", path: "/work/a" },
    ]);
    assert.equal(
      s.get<Project>("projects", p.id)?.codexName,
      "Other -- Renamed",
    );
  } finally {
    s.close();
  }
});
test("multi-root catalog consolidates discovered telemetry without new worker identities", () => {
  const s = new Store();
  try {
    const event = (sessionId: string, cwd: string) => ({
      id: "e-" + sessionId,
      version: 1 as const,
      provider: "codex",
      instanceId: "test",
      sessionId,
      type: "agent.started" as const,
      occurredAt: new Date().toISOString(),
      provenance: "observed" as const,
      payload: { cwd },
    });
    s.insertEvents([event("one", "/work/a"), event("two", "/work/b")]);
    const ids = s
      .list<any>("workers")
      .map((w) => w.id)
      .sort();
    syncCodexProjectNames(s, [
      { id: "native", label: "Org -- App", path: "/work/a" },
      { id: "native", label: "Org -- App", path: "/work/b" },
    ]);
    assert.equal(s.list("projects").length, 1);
    assert.deepEqual(
      s
        .list<any>("workers")
        .map((w) => w.id)
        .sort(),
      ids,
    );
    const p = s.list<Project>("projects")[0];
    assert.equal(s.office().workers.length, 2);
    assert.ok(s.office().events.every((e) => e.projectId === p.id));
    assert.equal(
      s.insertEvents([event("one", "/work/a")])[0].status,
      "duplicate",
    );
  } finally {
    s.close();
  }
});
test("explicit project removal is not undone by the next catalog refresh", () => {
  const s = new Store();
  try {
    syncCodexProjectNames(s, [
      { id: "native", label: "Org -- App", path: "/work/a" },
    ]);
    s.deleteProject(s.list<Project>("projects")[0].id);
    syncCodexProjectNames(s, [
      { id: "native", label: "Org -- App renamed", path: "/work/a" },
    ]);
    assert.equal(s.list("projects").length, 0);
  } finally {
    s.close();
  }
});

test("replacement native IDs rebind the same logical project and no stale root beats current routing", () => {
  const s = new Store();
  try {
    syncCodexProjectNames(s, [
      { id: "old", label: "Org -- Before", path: "/work/a" },
    ]);
    const first = s.list<Project>("projects")[0];
    syncCodexProjectNames(s, [
      { id: "new", label: "Org -- After", path: "/work/a" },
    ]);
    assert.equal(s.list("projects").length, 1);
    assert.equal(s.list<Project>("projects")[0].id, first.id);
    assert.equal(s.list<Project>("projects")[0].codexProjectId, "new");
    assert.equal(
      s.resolve({
        provider: "codex",
        instanceId: "test",
        sessionId: "another",
        cwd: "/work/a",
      })?.name,
      "After",
    );
    syncCodexProjectNames(s, [
      { id: "other", label: "Org -- Current A", path: "/work/a" },
      { id: "new", label: "Org -- Current B", path: "/work/b" },
    ]);
    assert.equal(
      s.resolve({
        provider: "codex",
        instanceId: "test",
        sessionId: "fresh",
        cwd: "/work/a",
      })?.name,
      "Current A",
    );
  } finally {
    s.close();
  }
});
test("large labels, fallback path IDs and multi-root catalogs are bounded before validation", () => {
  const s = new Store();
  try {
    syncCodexProjectNames(s, [
      {
        label: "x".repeat(115) + " -- App",
        path: "/work/" + "long/".repeat(60),
      },
      ...Array.from({ length: 101 }, (_, i) => ({
        id: "multi",
        label: "Org -- Many",
        path: "/work/" + i,
      })),
    ]);
    assert.equal(s.list("projects").length, 2);
    assert.ok(s.list<any>("groups").every((g) => g.name.length <= 120));
    assert.ok(
      s
        .list<Project>("projects")
        .every((p) => (p.codexProjectId?.length || 0) <= 180),
    );
    assert.equal(
      s.list<Project>("projects").find((p) => p.codexProjectId === "multi")
        ?.paths.length,
      101,
    );
  } finally {
    s.close();
  }
});
test("ignored discovery is not merged into a visible floor and excluded new roots reject events", () => {
  const s = new Store();
  try {
    const a = projectSchema.parse({
      id: "a",
      name: "Ignored",
      repositoryRoots: ["/work/a"],
      ignored: true,
      discovered: true,
    });
    s.saveProject(
      projectSchema.parse({
        id: "b",
        name: "Visible",
        repositoryRoots: ["/work/b"],
        discovered: true,
      }),
    );
    s.saveProject(a);
    syncCodexProjectNames(s, [
      { id: "native", label: "Org -- App", path: "/work/b" },
      { id: "native", label: "Org -- App", path: "/work/a" },
    ]);
    assert.ok(s.get<Project>("projects", "a")?.ignored);
    const project = s
      .list<Project>("projects")
      .find((p) => p.codexProjectId === "native")!;
    s.saveProject({ ...project, visibility: "excluded" });
    syncCodexProjectNames(s, [
      { id: "native", label: "New org -- New title", path: "/work/new" },
    ]);
    const excluded = s.get<Project>("projects", project.id)!;
    assert.equal(excluded.visibility, "excluded");
    assert.equal(excluded.codexName, "Org -- App");
    assert.equal(
      s.insertEvents([
        {
          id: "private-event",
          version: 1,
          provider: "codex",
          instanceId: "test",
          sessionId: "private",
          type: "agent.started",
          occurredAt: new Date().toISOString(),
          provenance: "observed",
          payload: { cwd: "/work/new" },
        },
      ])[0].status,
      "excluded",
    );
  } finally {
    s.close();
  }
});

test("invalid group edits preserve automatic naming while valid theme edits preserve future renames", async () => {
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { createApplication } = await import("../server/index");
  const dir = mkdtempSync(join(tmpdir(), "quarter-name-api-"));
  const { application, store } = await createApplication({
    dataDirectory: dir,
    providerPolling: false,
  });
  try {
    syncCodexProjectNames(store, [
      { id: "native", label: "Org -- App", path: "/work/a" },
    ]);
    const p = store.list<Project>("projects")[0],
      floor = p.groupId!;
    const headers = { host: "127.0.0.1:4310", origin: "http://127.0.0.1:5175" };
    const bad = await application.inject({
      method: "PATCH",
      url: "/api/groups/" + floor,
      headers,
      payload: { name: "" },
    });
    assert.equal(bad.statusCode, 400);
    assert.ok(
      store.get<string[]>("settings", "codex-name-groups")?.includes(floor),
    );
    const theme = await application.inject({
      method: "PATCH",
      url: "/api/groups/" + floor,
      headers,
      payload: { theme: "workshop" },
    });
    assert.equal(theme.statusCode, 200);
    syncCodexProjectNames(store, [
      { id: "native", label: "Other -- Renamed", path: "/work/a" },
    ]);
    const renamed = store.get<any>("groups", floor);
    assert.equal(renamed.name, "Renamed");
    assert.equal(renamed.theme, "workshop");
  } finally {
    await application.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
