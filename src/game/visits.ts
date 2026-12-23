import type { VisitMark } from "./worker-details";

/** Your place in each worker's history. It stays in this browser and is separate from read receipts. */
const limit = 300;
const storageKey = "quarter-desk-visits";

const isMark = (value: unknown): value is VisitMark => {
  const mark = value as Partial<VisitMark> | null;
  return typeof mark?.visitedAt === "string" && !Number.isNaN(Date.parse(mark.visitedAt)) && typeof mark.at === "string";
};

function readAll(): Array<[string, VisitMark]> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(saved)
      ? saved.filter((entry): entry is [string, VisitMark] => Array.isArray(entry) && typeof entry[0] === "string" && isMark(entry[1]))
      : [];
  } catch {
    return [];
  }
}

export const readVisit = (workerId: string) =>
  readAll().find(([id]) => id === workerId)?.[1] ?? null;

export function saveVisit(workerId: string, mark: VisitMark) {
  const all = readAll();
  // Another tab may have read further.
  if (all.some(([id, saved]) => id === workerId && saved.at > mark.at)) return;
  const others = all.filter(([id]) => id !== workerId);
  try {
    localStorage.setItem(storageKey, JSON.stringify([[workerId, mark], ...others].slice(0, limit)));
  } catch {
    // Without storage every visit is a first visit.
  }
}
