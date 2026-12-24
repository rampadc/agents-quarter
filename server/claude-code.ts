import { eventSchema, workerId, type RouteQuery } from "./domain";
import type { Collected, SpoolOptions } from "./provider";
import { collector } from "./provider";
import type { Store } from "./store";

type Adapter = {
  drainHookSpool(options: SpoolOptions & {
    onEvent: (event: unknown, original?: RouteQuery) => void;
  }): Promise<Collected>;
};

/** Collects what the Claude Code hooks queued. With no hooks added there is no queue, and this does nothing. */
export async function loadClaudeCode(store: Store, dataDir: string, changed: () => void) {
  const adapter: Adapter = await import(new URL("../integrations/claude-code/hook.mjs", import.meta.url).href);
  const { isExcluded, onEvent } = collector(store);
  let working: Promise<void> | undefined;
  let failed = false;

  /** Internal agents and sessions in other folders also report an end. That alone never makes a worker. */
  const onKnownEvent = (raw: unknown, original?: RouteQuery) => {
    const { success, data } = eventSchema.safeParse(raw);
    if (!success) return;
    const endOnly = data.type === "subagent.completed" || !data.payload.cwd;
    if (endOnly && !store.get("workers", workerId(data))) return;
    if (original) {
      // Resolve the alias in the same synchronous step as insertion. Keep the real path
      // in the event so the store still applies its normal routing and exclusion rules.
      const project = store.resolve(original);
      if (project?.visibility === "excluded") return;
      if (project?.visibility === "hidden" || project?.ignored) data.projectId = project.id;
    }
    onEvent(data);
  };
  const settle = (failure: boolean, news: boolean) => {
    if (news || failure !== failed) {
      failed = failure;
      changed();
    }
  };
  const scan = () =>
    (working ??= adapter
      .drainHookSpool({ dataDir, isExcluded, onEvent: onKnownEvent })
      .then(
        ({ eventsEmitted }) => settle(false, eventsEmitted > 0),
        (error) => {
          settle(true, false);
          throw error;
        },
      )
      .finally(() => {
        working = undefined;
      }));
  return { scan, failed: () => failed, wait: () => Promise.allSettled([working]) };
}
