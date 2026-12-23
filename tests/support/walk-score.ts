import { findPath, key, type Point } from "../../src/navigation";
import { planningTiles, roomNavigation, roomWidths, walkingMap } from "../../src/game/world-layout";
import { workstationTiles } from "../../src/game/simulation";
import { isOpen, tileOf, type CreateWalk, type Walk, type WalkMap } from "../../src/game/walk";

const tick = 1 / 60;
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The room as a visitor meets it. Furniture, desks and chairs are all solid. */
export function visitorRoom(width: number) {
  const room = roomNavigation(width);
  const islands = workstationTiles.filter(({ x }) => x + 5 <= width).map(({ x, y }) => ({ x: x + 2, y: y + 1 }));
  const map: WalkMap = walkingMap(width, islands, room.desks.map(({ seat }) => seat));
  const free = (point: Point) => isFree(map, point);
  const beside = ({ x, y }: Point) =>
    [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }].filter(free);
  const places = [
    ...room.desks.map(({ id, seat }) => ({ name: id, at: beside(seat)[0] })),
    ...planningTiles.filter(free).map((at) => ({ name: `board ${key(at)}`, at })),
    { name: "lift", at: room.entrance },
  ];
  return { map, start: room.entrance, places };
}

const isFree = (map: WalkMap, point: Point) => isOpen(map, tileOf(point));

/** The arrow or letter keys, as they point on screen, in floor axes. */
type Direction = { x: -1 | 0 | 1; y: -1 | 0 | 1 };
const keys: Direction[] = [{ x: -1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }, { x: 1, y: -1 }];
const pairs: Direction[] = [{ x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 }];

/** Plays like a person: looks ten times a second and holds the key that points best along the route. */
function steerTo(walk: Walk, map: WalkMap, goal: Point, choices: readonly Direction[], watch: () => void) {
  for (let time = 0; time < 25; time += 0.1) {
    if (gap(walk.visitor, goal) < 0.6) {
      walk.steer(0, 0);
      for (let i = 0; i < 20; i++) { walk.step(tick); watch(); }
      if (gap(walk.visitor, goal) < 0.9) return time;
    }
    const route = findPath(tileOf(walk.visitor), goal, map.width, map.height, map.blocked);
    const next = route[0] ?? goal;
    const aim = { x: next.x - walk.visitor.x, y: next.y - walk.visitor.y };
    const score = (choice: Direction) => (choice.x * aim.x + choice.y * aim.y) / Math.hypot(choice.x, choice.y);
    const best = choices.reduce((a, b) => (score(b) > score(a) ? b : a));
    walk.steer(best.x, best.y);
    for (let i = 0; i < 6; i++) { walk.step(tick); watch(); }
  }
  walk.steer(0, 0);
  return null;
}

export function scoreWalk(createWalk: CreateWalk) {
  const failures: string[] = [];
  const tally = { click: 0, twoKeys: 0, oneKey: 0, places: 0 };
  let insideFurniture = 0, samples = 0, overlap = 0, lagMax = 0, companionInside = 0;
  let walked = 0, shortest = 0, keyTime = 0, clickTime = 0, badlyParked = 0;

  function observe(walk: Walk, map: WalkMap) {
    samples++;
    if (!isFree(map, walk.visitor)) insideFurniture++;
    if (!isFree(map, walk.companion)) companionInside++;
    const apart = gap(walk.visitor, walk.companion);
    if (apart < 0.4) overlap++;
    lagMax = Math.max(lagMax, apart);
  }
  function settle(walk: Walk, map: WalkMap, seconds: number) {
    let time = 0;
    for (; time < seconds && walk.walking; time += tick) {
      const before = { ...walk.visitor };
      walk.step(tick);
      walked += gap(before, walk.visitor);
      observe(walk, map);
    }
    return time;
  }
  function parked(walk: Walk, map: WalkMap, name: string) {
    for (let i = 0; i < 90; i++) { walk.step(tick); observe(walk, map); }
    const apart = gap(walk.visitor, walk.companion);
    if (apart < 0.6 || apart > 2.3) {
      badlyParked++;
      failures.push(`companion parked ${apart.toFixed(2)} away at ${name}`);
    }
  }

  for (const width of roomWidths) {
    const { map, start, places } = visitorRoom(width);
    const clicker = createWalk(map, start);
    const twoKeys = createWalk(map, start);
    const oneKey = createWalk(map, start);
    for (const { name, at } of places) {
      const label = `${name} in room ${width}`;
      tally.places++;
      const from = tileOf(clicker.visitor);
      shortest += findPath(from, at, map.width, map.height, map.blocked).length;
      const accepted = clicker.goTo(at);
      clickTime += settle(clicker, map, 25);
      if (accepted && gap(clicker.visitor, at) < 0.3) tally.click++;
      else failures.push(`click did not reach ${label}`);
      parked(clicker, map, label);
      for (const [walk, choices, method] of [[twoKeys, [...pairs, ...keys], "twoKeys"], [oneKey, keys, "oneKey"]] as const) {
        const time = steerTo(walk, map, at, choices, () => observe(walk, map));
        if (time === null) failures.push(`${method} did not reach ${label}`);
        else { tally[method]++; keyTime += time; }
      }
    }
  }

  const { map, start } = visitorRoom(12);
  // Seconds from changing direction until the visitor is measurably going the new way.
  const turning = createWalk(map, { x: 6, y: 6 });
  turning.steer(-1, 0);
  for (let i = 0; i < 47; i++) turning.step(tick);
  const turnFrom = turning.visitor.x;
  turning.steer(1, 0);
  let turnTime = 0;
  let lowest = turnFrom;
  while (turnTime < 2 && turning.visitor.x < lowest + 0.05) {
    lowest = Math.min(lowest, turning.visitor.x);
    turning.step(tick);
    turnTime += tick;
  }

  // Rough handling: random clicks, keys, slow frames and desks appearing under way.
  let seed = 7;
  const random = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
  const rough = createWalk(map, start);
  const rooms = [visitorRoom(12).map, visitorRoom(12).map];
  rooms[1] = { ...rooms[1], blocked: new Set([...rooms[1].blocked, "5,6", "6,6"]) };
  let room = rooms[0];
  let broken = 0;
  const trace: string[] = [];
  const began = performance.now();
  for (let i = 0; i < 20000; i++) {
    const action = random(60);
    if (action === 0) rough.goTo({ x: random(14) - 1, y: random(14) - 1 });
    if (action === 1) rough.steer((random(3) - 1) as -1 | 0 | 1, (random(3) - 1) as -1 | 0 | 1);
    if (action === 2) rough.steer(0, 0);
    if (action === 3) {
      const next = rooms[random(2)];
      if (isFree(next, rough.visitor)) rough.remap((room = next));
    }
    rough.step([tick, 1 / 20, 0.1][random(3)]);
    if (!isFree(room, rough.visitor) || !Number.isFinite(rough.visitor.x + rough.companion.x)) broken++;
    if (i % 500 === 0) trace.push(`${rough.visitor.x},${rough.visitor.y}`);
  }
  const microseconds = ((performance.now() - began) * 1000) / 20000;

  const refused = createWalk(map, start);
  const wall = refused.goTo({ x: 1, y: 3 });
  const outside = refused.goTo({ x: -4, y: 40 });
  if (wall || outside || refused.walking) failures.push("accepted a walk into furniture or out of the room");
  if (broken) failures.push(`rough handling put the visitor inside furniture for ${broken} frames`);

  const percent = (part: number, whole = tally.places) => Math.round((1000 * part) / whole) / 10;
  return {
    clickReach: percent(tally.click),
    twoKeyReach: percent(tally.twoKeys),
    oneKeyReach: percent(tally.oneKey),
    insideFurniture,
    companionInside: percent(companionInside, samples),
    detour: Number((walked / shortest).toFixed(3)),
    clickSeconds: Number((clickTime / tally.places).toFixed(2)),
    keySeconds: Number((keyTime / (tally.twoKeys + tally.oneKey || 1)).toFixed(2)),
    turnSeconds: Number(turnTime.toFixed(3)),
    companionOverlap: percent(overlap, samples),
    companionLagMax: Number(lagMax.toFixed(2)),
    badlyParked,
    roughBroken: broken,
    microseconds: Number(microseconds.toFixed(1)),
    trace: trace.join(" "),
    failures,
  };
}

const plan = (rows: string[]): WalkMap => ({
  width: rows[0].length,
  height: rows.length,
  blocked: new Set(rows.flatMap((row, y) => [...row].flatMap((tile, x) => (tile === "#" ? [key({ x, y })] : [])))),
});

/** What a pass mark cannot show. Each number is something a player would notice with one key held. */
export function scoreFeel(createWalk: CreateWalk) {
  const hold = (walk: Walk, x: -1 | 0 | 1, y: -1 | 0 | 1, seconds: number, each: () => void = () => {}) => {
    walk.steer(x, y);
    for (let time = 0; time < seconds; time += tick) { walk.step(tick); each(); }
  };

  const open = createWalk(plan(Array.from({ length: 14 }, () => ".".repeat(14))), { x: 12, y: 12 });
  let turns = 0;
  let last = { ...open.visitor };
  let heading: number | null = null;
  hold(open, -1, -1, 2, () => {
    const moved = gap(last, open.visitor);
    if (moved > 0.005) {
      const now = Math.atan2(open.visitor.y - last.y, open.visitor.x - last.x);
      if (heading !== null && Math.abs(Math.sin((now - heading) / 2)) > 0.25) turns++;
      heading = now;
    }
    last = { ...open.visitor };
  });

  const desk = createWalk(plan(["..............", "##############", "..............", ".............."]), { x: 12, y: 2 });
  hold(desk, -1, -1, 1);
  const deskSlide = 12 - desk.visitor.x;

  const aisle = plan(["##############", "#######.######", "..............", "##############"]);
  const passing = createWalk(aisle, { x: 13, y: 2 });
  hold(passing, -1, -1, 5);

  // Wander a real room with long stops. The companion should rest when the visitor does.
  const { map, start, places } = visitorRoom(12);
  const calm = createWalk(map, start);
  let fidget = 0, reversals = 0;
  for (let i = 0; i < 120; i++) {
    calm.goTo(places[(i * 7) % places.length].at);
    for (let j = 0; j < 1500 && calm.walking; j++) calm.step(tick);
    const nudge = keys[i % 4];
    hold(calm, nudge.x, nudge.y, 0.25);
    calm.steer(0, 0);
    for (let j = 0; j < 90; j++) calm.step(tick);
    let previous = { ...calm.companion };
    let direction: Point | null = null;
    for (let j = 0; j < 120; j++) {
      calm.step(tick);
      const step = { x: calm.companion.x - previous.x, y: calm.companion.y - previous.y };
      fidget += Math.hypot(step.x, step.y);
      if (Math.hypot(step.x, step.y) > 0.002) {
        if (direction && direction.x * step.x + direction.y * step.y < 0) reversals++;
        direction = step;
      }
      previous = { ...calm.companion };
    }
  }
  return {
    zigzagTurnsPerSecond: turns / 2,
    deskSlideTiles: Number(deskSlide.toFixed(2)),
    trappedInSideGap: passing.visitor.x > 1,
    restlessTiles: Number(fidget.toFixed(2)),
    restlessReversals: reversals,
  };
}
