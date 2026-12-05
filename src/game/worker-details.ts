import type { Activity } from "../../server/domain";

export function stoppedReason(status?: Activity): string | null {
  switch (status) {
    case "interrupted": return "The last turn was interrupted.";
    case "failed": return "The last turn failed.";
    case "disconnected": return "The source disconnected; current activity is unavailable.";
    case "inactive": return "No recent activity has been observed.";
    case "idle": return "No active turn is reported.";
    case "unknown": return "The source has not reported an activity state.";
    case "completed": return "The last turn finished.";
    default: return null;
  }
}

export function hasUnreadCompletion(worker: {completion?: {unread: boolean; current?: boolean} | null}) {
  return Boolean(worker.completion?.unread && worker.completion.current !== false);
}
