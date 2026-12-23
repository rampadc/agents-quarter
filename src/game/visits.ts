import type { VisitMark } from "./worker-details";

/** Your place in each worker's history. It stays in this browser and is separate from read receipts. */
const limit = 300;
const storageKey = (mode: string) => `quarter-desk-visits-${mode}`;

const isMark = (value: unknown): value is VisitMark => {
  const mark = value as Partial<VisitMark> | null;
  return typeof mark?.visitedAt === "string" && !Number.isNaN(Date.parse(mark.visitedAt)) &&
    typeof mark.at === "string" && Array.isArray(mark.ids);
};

function readAll(mode: string): Array<[string, VisitMark]> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey(mode)) ?? "[]");
    return Array.isArray(saved)
      ? saved.filter((entry): entry is [string, VisitMark] => Array.isArray(entry) && typeof entry[0] === "string" && isMark(entry[1]))
      : [];
  } catch {
    return [];
  }
}

export const readVisit = (mode: string, workerId: string) =>
  readAll(mode).find(([id]) => id === workerId)?.[1] ?? null;

export function saveVisit(mode: string, workerId: string, mark: VisitMark) {
  const others = readAll(mode).filter(([id]) => id !== workerId);
  try {
    localStorage.setItem(storageKey(mode), JSON.stringify([[workerId, mark], ...others].slice(0, limit)));
  } catch {
    // Without storage every visit is a first visit.
  }
}
