import { findPath, key, type Point } from "../navigation";

/** Tile centres sit on whole numbers. `blocked` holds the `key()` of every solid tile. */
export type WalkMap = { width: number; height: number; blocked: ReadonlySet<string> };

type Side = -1 | 0 | 1;
type Axis = "x" | "y";

/** A visitor and the companion who follows them across one room. */
export interface Walk {
  readonly visitor: Readonly<Point>;
  readonly companion: Readonly<Point>;
  /** True while the visitor is on the way to a clicked place. */
  readonly walking: boolean;
  /** Walks to a tile. Returns false, and changes nothing, when it cannot be reached. */
  goTo(target: Point): boolean;
  /** Holds a direction in floor axes until called again. It ends any walk in progress. (0, 0) lets go. */
  steer(x: Side, y: Side): void;
  /** Furniture moved. The visitor's own tile is free in the new map. */
  remap(map: WalkMap): void;
  step(seconds: number): void;
}
export type CreateWalk = (map: WalkMap, start: Point) => Walk;

const pace = 4;
const centring = 3;
const followDistance = 1.3;
/** Closer than this and the companion steps aside. */
const personalSpace = 0.8;
/** The companion never walks closer than this, so stepping aside and following cannot chase each other. */
const politeDistance = 1;
const catchUpPace = 7;
const beat = 1 / 60;

export const tileOf = ({ x, y }: Point): Point => ({ x: Math.round(x), y: Math.round(y) });
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const sameTile = (a: Point, b: Point) => key(tileOf(a)) === key(tileOf(b));
const beside = ({ x, y }: Point): Point[] => [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }];

export function isOpen({ width, height, blocked }: WalkMap, tile: Point) {
  return tile.x >= 0 && tile.y >= 0 && tile.x < width && tile.y < height && !blocked.has(key(tile));
}

/** The open tile closest to a point. Between equals, the one closer to `from`. Closed-off tiles do not count. */
export function nearestOpen(map: WalkMap, point: Point, from = point): Point {
  const reachable = isOpen(map, tileOf(from));
  const candidates = Array.from({ length: map.width * map.height }, (_, i) => ({
    x: i % map.width,
    y: Math.floor(i / map.width),
  })).filter((tile) => isOpen(map, tile) && (!reachable || sameTile(tile, from) ||
    findPath(tileOf(from), tile, map.width, map.height, map.blocked).length > 0));
  const worth = (tile: Point) => gap(tile, point) * 100 + gap(tile, from);
  return candidates.reduce((best, tile) => (worth(tile) < worth(best) ? tile : best));
}

/** Moves along straight legs, dropping each point as it is reached. */
function advance(walker: Point, points: Point[], distance: number) {
  while (points.length) {
    const [next] = points;
    const leg = gap(walker, next);
    if (leg > distance) {
      walker.x += ((next.x - walker.x) * distance) / leg;
      walker.y += ((next.y - walker.y) * distance) / leg;
      return;
    }
    Object.assign(walker, points.shift());
    distance -= leg;
  }
}

export const createWalk: CreateWalk = (firstMap, start) => {
  let map = firstMap;
  let held: { x: Side; y: Side } = { x: 0, y: 0 };
  /** The tile where the held direction was chosen. */
  let heldFrom = tileOf(start);
  let route: Point[] = [];
  /** Where the visitor entered each tile, from the companion's next step up to the visitor. */
  let trail: Point[] = [];
  let steppingAside = false;
  const visitor = { ...start };
  const companion = roomiestTile(start, { x: 0, y: 0 });

  const open = (tile: Point) => isOpen(map, tile);
  const pathTo = (from: Point, to: Point) => findPath(tileOf(from), to, map.width, map.height, map.blocked);

  /** The tile here or next door furthest from the visitor, now and one tile further on. */
  function roomiestTile(from: Point, heading: Point) {
    const here = tileOf(from);
    const ahead = { x: visitor.x + heading.x, y: visitor.y + heading.y };
    const room = (tile: Point) => Math.min(gap(tile, visitor), gap(tile, ahead));
    return [here, ...beside(here)]
      .filter((tile) => isOpen(map, tile))
      .reduce((best, tile) => (room(tile) > room(best) ? tile : best), here);
  }

  function rejoin() {
    steppingAside = false;
    trail = pathTo(companion, tileOf(visitor));
  }

  /** Adds the tile just entered, cutting out any loop the visitor has closed. */
  function recordStep() {
    const here = tileOf(visitor);
    trail.length = [companion, ...trail].findIndex((point) => gap(tileOf(point), here) <= 1);
    trail.push({ ...visitor });
  }

  /** Solid on that side, or a one-tile nook. A key pressed within a tile of a nook enters it, one held longer walks past if it can. */
  function isShut(axis: Axis, side: number) {
    if (side === 0) return false;
    const here = tileOf(visitor);
    const next = { ...here, [axis]: here[axis] + side };
    if (!open(next)) return true;
    const across: Axis = axis === "x" ? "y" : "x";
    const onward = { ...here, [across]: here[across] + held[across] };
    const isNook = (tile: Point) => beside(tile).filter(open).length === 1;
    return isNook(next) && gap(heldFrom, here) > 1 && held[across] !== 0 && open(onward) && !isNook(onward);
  }

  /** One axis of held movement. A shut side turns the push into a pull to the tile's middle. */
  function slide(axis: Axis, seconds: number) {
    const offset = tileOf(visitor)[axis] - visitor[axis];
    if (isShut(axis, held[axis] || -Math.sign(offset)))
      visitor[axis] += Math.sign(offset) * Math.min(Math.abs(offset), centring * seconds);
    else visitor[axis] += (held[axis] * pace * seconds) / (Math.hypot(held.x, held.y) || 1);
  }

  function moveVisitor(seconds: number) {
    const moves = route.length
      ? [() => advance(visitor, route, pace * seconds)]
      : [() => slide("x", seconds), () => slide("y", seconds)];
    for (const move of moves) {
      const before = { ...visitor };
      move();
      if (!steppingAside && !sameTile(before, visitor)) recordStep();
    }
  }

  function moveCompanion(seconds: number, before: Point) {
    const apart = gap(visitor, companion);
    if (!steppingAside && apart < personalSpace) {
      const moved = gap(visitor, before) || 1;
      trail = [roomiestTile(companion, { x: (visitor.x - before.x) / moved, y: (visitor.y - before.y) / moved })];
      steppingAside = true;
    }
    if (steppingAside) {
      advance(companion, trail, catchUpPace * seconds);
      if (!trail.length) rejoin();
      return;
    }
    const points = [companion, ...trail, visitor];
    const behind = points.slice(1).reduce((sum, point, i) => sum + gap(points[i], point), 0) - followDistance;
    if (behind > 0 && apart > politeDistance)
      advance(companion, trail, Math.min(catchUpPace, behind * 6) * seconds);
  }

  rejoin();
  return {
    visitor,
    companion,
    get walking() {
      return route.length > 0;
    },
    goTo(target) {
      const path = pathTo(visitor, target);
      if (!path.length && !sameTile(visitor, target)) return false;
      held = { x: 0, y: 0 };
      route = path.length ? path : [{ ...target }];
      return true;
    },
    steer(x, y) {
      if (x !== held.x || y !== held.y) heldFrom = tileOf(visitor);
      held = { x, y };
      route = [];
    },
    remap(next) {
      map = next;
      const target = route.at(-1);
      if (target && !sameTile(visitor, target)) route = pathTo(visitor, target);
      rejoin();
      if (trail.length || sameTile(companion, visitor)) return;
      // Walled in or walled off. The companion reappears beside the visitor.
      Object.assign(companion, roomiestTile(visitor, { x: 0, y: 0 }));
      rejoin();
    },
    step(seconds) {
      for (let left = seconds; left > 1e-9; left -= beat) {
        const before = { ...visitor };
        const share = Math.min(left, beat);
        moveVisitor(share);
        moveCompanion(share, before);
      }
    },
  };
};
