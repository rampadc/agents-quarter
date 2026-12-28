import { workerNotice } from "../game/simulation";
import type { Tenant } from "./feed";

export type Wait = {
  projectId: string;
  project: string;
  workerId: string;
  agent: string;
  need: "Question" | "Approval" | "Blocked" | "Needs input";
  since: string;
};

/** Newest first. A denied Claude Code request can leave an old wait behind. */
export function waiting(floors: Tenant[]): Wait[] {
  return floors
    .flatMap((floor) =>
      floor.workers.flatMap((w, i): Wait[] =>
        workerNotice(w) === "attention"
          ? [
              {
                projectId: floor.id,
                project: floor.name,
                workerId: w.id,
                agent: floor.private ? "Agent " + (i + 1) : w.name,
                need: w.attention
                  ? w.attention.kind === "question"
                    ? "Question"
                    : "Approval"
                  : w.status === "blocked"
                    ? "Blocked"
                    : "Needs input",
                since: w.since,
              },
            ]
          : [],
      ),
    )
    .sort((a, b) => Date.parse(b.since) - Date.parse(a.since));
}

export function age(since: string, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(since)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes + " min";
  if (minutes < 60 * 24) return Math.floor(minutes / 60) + " h";
  return Math.floor(minutes / (60 * 24)) + " d";
}

/** Reports each wait once, if it began after the page opened. */
export function newWaits(opened = Date.now()) {
  const seen = new Set<string>();
  return (waits: Wait[]) =>
    waits.filter((w) => {
      const key = w.workerId + " " + w.since;
      if (seen.has(key) || Date.parse(w.since) < opened) return false;
      seen.add(key);
      return true;
    });
}
