import { eventSchema, workerId } from "./domain";
import type { Collected, SpoolOptions } from "./provider";
import { collector } from "./provider";
import type { Store } from "./store";

type Adapter = { drainHookSpool(options: SpoolOptions): Promise<Collected> };

/** Collects what the Claude Code hooks queued. With no hooks added there is no queue, and this does nothing. */
export async function loadClaudeCode(store: Store, dataDir: string, changed: () => void) {
  const adapter: Adapter = await import(new URL("../integrations/claude-code/hook.mjs", import.meta.url).href);
  const { isExcluded, onEvent } = collector(store);
  let working: Promise<void> | undefined;
  let failed = false;

  /** Internal agents and sessions in other folders also report an end. That alone never makes a worker. */
  const onKnownEvent = (raw: unknown) => {
    const { success, data } = eventSchema.safeParse(raw);
    if (!success) return;
    const endOnly = data.type === "subagent.completed" || !data.payload.cwd;
    if (!endOnly || store.get("workers", workerId(data))) onEvent(data);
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
