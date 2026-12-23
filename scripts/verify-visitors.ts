import assert from "node:assert/strict";
import { findPath, type Point } from "../src/navigation";
import { project } from "../src/game/art";
import { type Event, eventSchema } from "../server/domain";
import { clockAt } from "../tests/fixtures/late-shift";
import { visitorRoom } from "../tests/support/walk-score";
import { openOffice } from "./support/office";

const { page, store, room, place, pressInRoom, openPage, startShift, check, checkQuiet, close } = await openOffice("visitors");
const lift = { x: 0, y: 9 };
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const pair = async () => (await room()).visitors;
/** Runs the rest of the walk at once. tests/walk.test.ts times the walking itself. */
async function settled() {
  await page.waitForTimeout(50);
  await page.evaluate(() => (window as any).__quarter.scene.getScene("office").visitors.walk.step(30));
  await page.waitForTimeout(50);
  return pair();
}
async function clickTile({ x, y }: Point, right = 0, down = 0) {
  const world = project(x + 0.5 + down + right, y + 0.5 + down - right);
  const at = await page.evaluate(({ x, y }) => {
    const { worldView, zoom } = (window as any).__quarter.scene.getScene("office").cameras.main;
    return { x: (x - worldView.x) * zoom, y: (y - worldView.y) * zoom };
  }, world);
  await page.mouse.click(at.x, at.y);
}
const letters = [["w", -1, -1], ["s", 1, 1], ["a", -1, 1], ["d", 1, -1]] as const;
/** Holds one letter at a time, like a person watching the screen. */
async function walkByKey(goal: Point, map: ReturnType<typeof visitorRoom>["map"]) {
  let down = "";
  for (let i = 0; i < 260; i++) {
    const { visitor } = await pair();
    if (gap(visitor, goal) < 0.6) break;
    const here = { x: Math.round(visitor.x), y: Math.round(visitor.y) };
    const next = findPath(here, goal, map.width, map.height, map.blocked)[0] ?? goal;
    const aim = (letter: (typeof letters)[number]) => letter[1] * (next.x - visitor.x) + letter[2] * (next.y - visitor.y);
    const [best] = letters.reduce((a, b) => (aim(b) > aim(a) ? b : a));
    if (best !== down) {
      if (down) await page.keyboard.up(down);
      await page.keyboard.down((down = best));
    }
    await page.waitForTimeout(50);
  }
  if (down) await page.keyboard.up(down);
}

try {
  startShift();
  await openPage();
  await check("Nobody visits until Tower view is on", async () => {
    assert.equal(await pair(), null);
  });
  await check("Clicks alone lead from a fresh office to a worker on another floor, then to a second one mid-walk", async () => {
    const id = (name: string) => store.office().workers.find((worker) => worker.name === name)!.id;
    const beside = async (name: string) => {
      const { visitors, workers, selected } = await room();
      assert.equal(selected, id(name));
      assert.ok(gap(visitors.visitor, workers.find((worker: { id: string }) => worker.id === id(name))) <= 1.6, name);
    };
    const tower = page.getByRole("dialog", { name: "Tower" });
    assert.equal(await place(), "orchid");
    await page.mouse.click(1249, 102);
    await tower.getByRole("searchbox").fill("relay");
    await tower.locator("li", { hasText: "Inspect failed build" }).getByRole("button", { name: "Go to desk" }).click();
    await tower.waitFor({ state: "detached" });
    await page.waitForTimeout(100);
    assert.equal(await place(), "relay");
    assert.equal((await room()).selected, id("C"));
    assert.equal((await pair()).walking, true);
    await page.mouse.click(1249, 102);
    await tower.getByRole("region", { name: "Who needs me" }).getByRole("button").click();
    await tower.waitFor({ state: "detached" });
    await page.waitForTimeout(100);
    assert.equal(await place(), "orchid");
    assert.equal((await room()).selected, id("A"));
    assert.equal((await pair()).walking, true);
    const order = (await room()).workers.map((worker: { id: string }) => worker.id);
    await page.mouse.click(24 + 34 + 75 * order.indexOf(id("B")), 836);
    await page.waitForTimeout(50);
    assert.equal((await room()).selected, id("B"));
    await settled();
    await beside("B");
    await page.waitForTimeout(500);
    const spot = await page.evaluate((worker) => {
      const scene = (window as any).__quarter.scene.getScene("office");
      const { worldView, zoom } = scene.cameras.main;
      const { x, y } = scene.sprites.get(worker);
      return { x: (x - worldView.x) * zoom, y: (y - 12 - worldView.y) * zoom };
    }, id("A"));
    await page.mouse.click(spot.x, spot.y);
    await settled();
    await beside("A");
    assert.equal(store.office().workers.find(({ name }) => name === "B")!.completion?.unread, true);
    await pressInRoom("Escape");
  });
  await check("The companion's label and the worker's card never cover each other or the worker", async () => {
    const worker = store.office().workers.find(({ name }) => name === "A")!;
    for (const [width, height] of [[1440, 900], [1280, 720], [768, 1024], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(200);
      await page.evaluate((id) => (window as any).__quarter.events.emit("office-focus", id), worker.id);
      await settled();
      await page.waitForTimeout(300);
      await page.screenshot({ path: `screenshots/visitors-card-${width}x${height}.png` });
      const { card, seat } = await page.evaluate((id) => {
        const scene = (window as any).__quarter.scene.getScene("office");
        const { worldView, zoom } = scene.cameras.main;
        const { x, y } = scene.sprites.get(id);
        return { card: scene.card, seat: { x: (x - worldView.x) * zoom, y: (y - worldView.y) * zoom } };
      }, worker.id);
      const chip = (await page.locator(".guide-chip").boundingBox())!;
      const top = width < 600 ? 103 : 116;
      assert.ok(chip.x >= card.right || chip.y >= card.bottom || chip.y + chip.height <= top, `label over the card at ${width}`);
      assert.ok(seat.x > card.right || seat.y > card.bottom, `worker under the card at ${width}`);
      assert.ok(seat.x < width && seat.y < height, `worker off screen at ${width}`);
      await pressInRoom("Escape");
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await openPage();
  });
  await check("You and your companion step out of the lift and are not counted as workers", async () => {
    await page.waitForTimeout(400);
    const { visitor, companion, prompt } = await pair();
    assert.ok(gap(visitor, lift) < 0.1 && gap(visitor, companion) > 0.6, JSON.stringify({ visitor, companion }));
    assert.match(prompt, /lift/);
    assert.equal((await room()).roomPopulation, 2);
  });
  await check("Walk here reaches the worker who is asking, and opening them reads nothing", async () => {
    const worker = store.office().workers.find(({ name }) => name === "A")!;
    await page.evaluate((id) => {
      const game = (window as any).__quarter;
      game.scene.getScene("office").select(id);
      game.events.emit("room-control", `walk:${id}`);
    }, worker.id);
    await settled();
    const { visitors, workers, selected } = await room();
    assert.ok(gap(visitors.visitor, workers.find(({ id }: { id: string }) => id === worker.id)) <= 1.6);
    assert.equal(selected, worker.id);
    assert.equal(store.office().workers.find(({ name }) => name === "B")!.completion?.unread, true);
    await page.waitForTimeout(500);
    await page.screenshot({ path: "screenshots/visitors-desk-1440x900.png" });
    await pressInRoom("Escape");
  });
  await check("A card closed on the way stays closed, and clicking a card does not walk you", async () => {
    const worker = store.office().workers.find(({ name }) => name === "A")!;
    await clickTile({ x: 5, y: 11 });
    await settled();
    await page.evaluate((id) => (window as any).__quarter.events.emit("office-focus", { id }.id), worker.id);
    assert.equal((await pair()).walking, true);
    await pressInRoom("Escape");
    await settled();
    assert.equal((await room()).selected, null);
    await page.evaluate((id) => (window as any).__quarter.scene.getScene("office").select(id), worker.id);
    await page.waitForTimeout(100);
    const before = (await pair()).visitor;
    await page.mouse.click(300, 250);
    await settled();
    assert.deepEqual((await pair()).visitor, before);
    await pressInRoom("Escape");
  });
  await check("A worker who leaves mid-walk is reported, not swapped for someone else", async () => {
    await clickTile({ x: 5, y: 11 });
    await settled();
    const worker = store.office().workers.find(({ name }) => name === "A")!;
    await page.evaluate((id) => {
      const scene = (window as any).__quarter.scene.getScene("office");
      scene.visitors.walkToWorker(id);
      scene.workers = scene.workers.filter((resident: { id: string }) => resident.id !== id);
    }, worker.id);
    await page.waitForTimeout(200);
    const { visitors, selected } = await room();
    assert.match(visitors.prompt, /^They have left/);
    assert.equal(visitors.walking, false);
    assert.equal(selected, null);
    await openPage();
    await page.waitForTimeout(400);
  });

  // Four teams of four fill the room. A and B are half of the first.
  const crowd = [["A", 2], ["Lead 1", 4], ["Lead 2", 4], ["Lead 3", 4]].flatMap(([lead, size]) =>
    Array.from({ length: Number(size) }, (_, i) => ({ name: lead !== "A" && i === 0 ? String(lead) : `${lead}.${i + 1}`, lead: String(lead) })));
  store.insertEvents(crowd.map(({ name, lead }, i): Event => eventSchema.parse({
    id: `crowd-${i}`, type: "task.started", version: 1, provider: "codex", instanceId: "fixture",
    sessionId: name, parentAgentId: name === lead ? undefined : lead, projectId: "orchid", provenance: "observed",
    occurredAt: new Date(clockAt("02:12") + i).toISOString(), payload: { name, task: "Synthetic" },
  })));
  await openPage();
  await page.waitForTimeout(600);
  const { map, places } = visitorRoom(12);
  await check("Every one of 16 chairs, the boards and the lift is reached by pointer", async () => {
    assert.equal((await room()).workers.length, 16);
    const missed: string[] = [];
    for (const { name, at } of places) {
      // Someone seated in front can cover part of a tile, so try the parts a person could still see.
      let arrived = false;
      for (const [right, down] of [[0, 0], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]]) {
        await clickTile(at, right, down);
        arrived = gap((await settled()).visitor, at) < 0.3;
        if (arrived) break;
        await pressInRoom("Escape");
      }
      if (!arrived) missed.push(name);
    }
    await page.screenshot({ path: "screenshots/visitors-full-1440x900.png" });
    assert.deepEqual(missed, []);
  });
  await check("A chair on each island, a board and the lift are reached with one key at a time", async () => {
    const missed: string[] = [];
    for (const { name, at } of places.filter(({ name }) => /-(1|3)-1|-(2|4)-4|board 4,1|lift/.test(name))) {
      await walkByKey(at, map);
      if (gap((await pair()).visitor, at) > 0.9) missed.push(name);
    }
    assert.deepEqual(missed, []);
  });
  await check("Enter opens the nearest worker and C sends the companion off", async () => {
    await clickTile(places[0].at);
    await settled();
    await pressInRoom("Enter");
    assert.ok((await room()).selected);
    await page.keyboard.down("c");
    await page.waitForTimeout(100);
    await page.keyboard.down("c");
    await page.waitForTimeout(100);
    await page.keyboard.up("c");
    await page.waitForTimeout(100);
    assert.equal((await pair()).following, false);
    await pressInRoom("c");
    assert.equal((await pair()).following, true);
    await pressInRoom("Escape");
  });
  await check("Opening the tower mid-stride stops the walk", async () => {
    await page.keyboard.down("s");
    await page.waitForTimeout(200);
    await page.evaluate(() => (window as any).__quarter.events.emit("room-control", "tower"));
    await page.getByRole("dialog", { name: "Tower" }).waitFor();
    await page.keyboard.up("s");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    const before = (await pair()).visitor;
    await page.waitForTimeout(300);
    assert.deepEqual((await pair()).visitor, before);
  });
  const extent = () => page.evaluate(() => (window as any).__quarter.scene.getScene("office").extent);
  await check("The companion rides to the lobby and back, and nobody works there", async () => {
    await clickTile({ x: 11, y: 11 });
    assert.ok((await settled()).visitor.x > 9);
    await pressInRoom("t");
    await page.getByRole("dialog", { name: "Tower" }).getByRole("button", { name: "Lobby" }).click();
    await page.waitForTimeout(500);
    const lobby = await room();
    assert.deepEqual([lobby.roomName, lobby.roomPopulation, lobby.workers.length], ["Lobby", 0, 0]);
    const width = await extent();
    await page.evaluate(() => (window as any).__quarterClient.refresh());
    await page.waitForTimeout(200);
    assert.equal(await extent(), width, "the lobby changed size");
    assert.ok(width < 12, `the lobby is ${width} wide`);
    assert.ok(gap(lobby.visitors.visitor, lift) < 0.1 && lobby.visitors.following, JSON.stringify(lobby.visitors));
    await page.screenshot({ path: "screenshots/visitors-lobby-1440x900.png" });
    await pressInRoom("PageUp");
    assert.equal(await place(), "relay");
    assert.ok(gap((await pair()).visitor, lift) < 0.1);
    await pressInRoom("PageDown");
    assert.equal((await room()).roomName, "Lobby");
    await clickTile({ x: 2, y: 10 });
    await settled();
    await page.evaluate(() => (window as any).__quarterClient.refresh());
    await page.waitForTimeout(200);
    assert.equal((await room()).roomName, "Lobby");
    assert.ok(gap((await pair()).visitor, { x: 2, y: 10 }) < 0.3);
  });
  await check("Turning Tower off sends the visitors away and frees the room", async () => {
    await page.evaluate(() => (window as any).__quarterClient.setTowerEnabled(false));
    assert.equal(await pair(), null);
    assert.notEqual((await room()).roomName, "Lobby");
    await pressInRoom("Enter");
    assert.equal((await room()).selected, null);
  });
  await check("No browser errors and no outside requests", checkQuiet);
} finally {
  await close();
}
