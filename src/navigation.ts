export type Point = { x: number; y: number };

export type Desk = Point & { id: string; seat: Point };

export function key({ x, y }: Point): string {
  return `${x},${y}`;
}

const directions: Point[] = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

/** Returns cardinal steps after the origin. An unreachable destination yields an empty path. */
export function findPath(start: Point, end: Point, width: number, height: number, blocked: ReadonlySet<string>): Point[] {
  const walkable = (point: Point) => {
    const { x, y } = point;
    return Number.isInteger(x) && Number.isInteger(y)
      && x >= 0 && x < width && y >= 0 && y < height && !blocked.has(key(point));
  };
  if (!walkable(start) || !walkable(end)) return [];

  const queue = [start];
  const origin = key(start);
  const previous = new Map<string, Point>([[origin, start]]);
  const destination = key(end);
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    if (key(current) === destination) {
      const path: Point[] = [];
      for (let step: Point | undefined = current; step && key(step) !== origin; step = previous.get(key(step))) {
        path.push(step);
      }
      return path.reverse();
    }

    for (const direction of directions) {
      const neighbor = { x: current.x + direction.x, y: current.y + direction.y };
      const tile = key(neighbor);
      if (previous.has(tile) || !walkable(neighbor)) continue;
      previous.set(tile, current);
      queue.push(neighbor);
    }
  }
  return [];
}

const deskColumns = [2, 4, 6, 9, 11, 13];

export class OfficeLayout {
  readonly width: number = 16;
  readonly height: number;
  readonly desks: Desk[];
  readonly blocked: Set<string>;
  readonly entrance: Point = { x: 7, y: 1 };

  constructor(capacity: number) {
    this.desks = Array.from({ length: capacity }, (_, index) => {
      const x = deskColumns[index % deskColumns.length];
      const y = 3 + 4 * Math.floor(index / deskColumns.length);
      return { id: `desk-${index + 1}`, x, y, seat: { x, y: y + 1 } };
    });
    this.height = 3 + 4 * Math.max(1, Math.ceil(this.desks.length / deskColumns.length));
    this.blocked = new Set(this.desks.map(key));
  }
}

/** Keep one instance per office so assignments survive layout growth. */
export class Reservations {
  private readonly assignments = new Map<string, number>();
  private readonly occupied = new Set<number>();

  reserve(workerId: string, layout: OfficeLayout): Desk | undefined {
    const assigned = this.assignments.get(workerId);
    if (assigned !== undefined && layout.desks[assigned]) return layout.desks[assigned];
    this.release(workerId);

    const available = layout.desks.findIndex((_, index) => !this.occupied.has(index));
    if (available === -1) return undefined;
    this.assignments.set(workerId, available);
    this.occupied.add(available);
    return layout.desks[available];
  }

  release(workerId: string): void {
    const assigned = this.assignments.get(workerId);
    if (assigned === undefined) return;
    this.assignments.delete(workerId);
    this.occupied.delete(assigned);
  }

  reconcile(workerIds: Iterable<string>): void {
    const active = new Set(workerIds);
    for (const workerId of this.assignments.keys()) {
      if (!active.has(workerId)) this.release(workerId);
    }
  }
}

export class Movement {
  position: Point;
  path: Point[] = [];
  target: Point;

  constructor(start: Point, readonly speed = 4) {
    this.position = { ...start };
    this.target = { ...start };
  }

  goTo(target: Point, layout: OfficeLayout): boolean {
    const onTile = Number.isInteger(this.position.x) && Number.isInteger(this.position.y);
    // Finish the current segment when a destination changes between tiles.
    const start = onTile ? this.position : this.path[0];
    if (!start) return false;
    const origin = key(start);
    const destination = key(target);
    const blocked = new Set(layout.blocked);
    for (const { seat } of layout.desks) {
      const chair = key(seat);
      if (chair !== origin && chair !== destination) blocked.add(chair);
    }
    const path = findPath(start, target, layout.width, layout.height, blocked);
    if (!path.length && (origin !== destination || blocked.has(destination))) return false;
    this.path = onTile ? path : [start, ...path];
    this.target = { ...target };
    return true;
  }

  step(dtSeconds: number): void {
    let remaining = this.speed * dtSeconds;
    while (remaining > 0 && this.path.length) {
      const next = this.path[0];
      const dx = next.x - this.position.x;
      const dy = next.y - this.position.y;
      const distance = Math.hypot(dx, dy);
      if (remaining >= distance) {
        this.position = next;
        this.path.shift();
        remaining -= distance;
      } else {
        this.position = {
          x: this.position.x + dx * remaining / distance,
          y: this.position.y + dy * remaining / distance,
        };
        return;
      }
    }
  }
}
