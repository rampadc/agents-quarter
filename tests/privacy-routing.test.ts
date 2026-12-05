import test from "node:test";
import assert from "node:assert/strict";
import type { Event, Project } from "../server/domain";
import { syncCodexProjectNames } from "../server/project-names";
import { Store } from "../server/store";

for (const policy of ["hidden", "ignored"] as const) {
  test(`shared Codex roots preserve ${policy} routing for new sessions and children`, () => {
    const store = new Store();
    try {
      const observe = (sessionId: string, cwd?: string, parentAgentId?: string) => {
        const event: Event = {
          version: 1,
          id: cwd ? sessionId : sessionId + "-followup",
          sessionId,
          provider: "codex",
          instanceId: "local",
          type: "agent.started",
          provenance: "observed",
          occurredAt: new Date().toISOString(),
          payload: { cwd },
          parentAgentId,
        };
        return store.insertEvents([event])[0];
      };
      const visible = observe("parent", "/work/a");
      const privateRecord = observe("private-before", "/work/b");
      const project = store.get<Project>("projects", privateRecord.projectId!)!;
      store.saveProject({
        ...project,
        visibility: policy === "hidden" ? "hidden" : "visible",
        ignored: policy === "ignored",
      });

      syncCodexProjectNames(store, [
        { id: "native", label: "Org -- App", path: "/work/a" },
        { id: "native", label: "Org -- App", path: "/work/b" },
      ]);
      const independent = observe("independent", "/work/b");
      const child = observe("child", "/work/b", "parent");
      const followup = observe("child", undefined, "parent");
      assert.deepEqual(
        [independent.projectId, child.projectId, followup.projectId],
        [privateRecord.projectId, privateRecord.projectId, privateRecord.projectId],
      );
      const office = store.office();
      assert.deepEqual(office.events.map((event) => event.id), ["parent"]);
      assert.deepEqual(office.workers.map((worker) => worker.id), [visible.workerId]);
    } finally {
      store.close();
    }
  });
}
