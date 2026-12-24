import type { OfficeClient, OfficeWorker } from "./client";
import { hasUnreadCompletion } from "./worker-details";

export function pendingUpdates(workers: OfficeWorker[]) {
  return workers
    .filter((w) => !w.hidden && w.type === "subagent" && hasUnreadCompletion(w))
    .map((w) => ({ worker: w.id, id: w.completion!.id }));
}

// Pin each acknowledgement to the displayed completion, even across live updates.
export async function dismissUpdates(
  client: OfficeClient,
  updates: ReturnType<typeof pendingUpdates>,
) {
  let missed = 0;
  for (const { worker, id } of updates) {
    try {
      const result = await client.request<{ read: boolean }>(
        "workers/" + encodeURIComponent(worker) + "/read?mode=real",
        { id },
      );
      if (!result.read) missed++;
    } catch {
      missed++;
    }
  }
  await Promise.all([client.refresh(), client.loadConfig()]);
  if (missed)
    throw new Error(
      missed +
        (missed === 1 ? " update" : " updates") +
        " changed or could not be dismissed. Review the remaining list.",
    );
}
