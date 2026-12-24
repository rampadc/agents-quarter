import type { OfficeWorker } from "../game/client";
import { wasWorkFinished, workerNotice } from "../game/simulation";

// A tower visit may outlast the conversation turn, independently of its read receipt.
export type TowerWorker = OfficeWorker & { betweenTurns?: boolean };
export type Shift = {
  worker: TowerWorker;
  seat: number;
  step: number;
  end: number;
  leaving: boolean;
};
export const chairFrames = 106;
export function working(w: OfficeWorker) {
  return !wasWorkFinished(w) && workerNotice(w) !== "completed";
}
export function onFloor(w: TowerWorker) {
  return w.betweenTurns || working(w);
}
export function resting(w: TowerWorker) {
  if (w.betweenTurns) return true;
  return /waiting|blocked|idle|inactive|disconnected|failed|interrupted|unknown/.test(
    w.status,
  );
}

// Step is distance through the arrival clip. Reversing it also handles a short
// job that finishes before the agent reaches the chair.
export class Shifts {
  actors = new Map<string, Shift>();
  private roster: TowerWorker[] = [];
  constructor(
    private walkFrames: (seat: number) => number,
    private capacity: number,
  ) {}
  sync(workers: TowerWorker[], initial = false) {
    this.roster = workers.filter(onFloor);
    if (initial) this.actors.clear();
    for (const actor of this.actors.values()) {
      const w = this.roster.find((w) => w.id === actor.worker.id);
      actor.leaving = !w;
      if (w) actor.worker = w;
    }
    this.fill(initial);
  }
  private fill(initial: boolean) {
    const used = new Set(Array.from(this.actors.values(), (a) => a.seat));
    let seat = 0;
    for (const worker of this.roster) {
      if (this.actors.has(worker.id)) continue;
      while (used.has(seat)) seat++;
      if (seat >= this.capacity) break;
      const end = this.walkFrames(seat) + chairFrames;
      this.actors.set(worker.id, {
        worker,
        seat,
        step: initial ? end : 0,
        end,
        leaving: false,
      });
      used.add(seat);
    }
  }
  tick(
    canMove: (a: Shift, next: number) => boolean = () => true,
    detour?: (actor: Shift) => boolean,
  ) {
    let freed = false;
    for (const [id, a] of this.actors) {
      if (detour?.(a)) continue;
      if (a.leaving && a.step > 1 && !canMove(a, a.step - 1)) continue;
      if (a.leaving) {
        if (--a.step <= 0) {
          this.actors.delete(id);
          freed = true;
        }
      } else if (a.step < a.end && canMove(a, a.step + 1)) a.step++;
    }
    if (freed) this.fill(false);
  }
}
