import assert from "node:assert/strict";
import { stableId } from "../server/domain";
import { shiftEvent } from "../tests/fixtures/late-shift";
import { openOffice } from "./support/office";

const { page, store, room, openPage, startShift, check, checkQuiet, close } = await openOffice("night");
const idOf = (name: string, provider = "codex") => stableId(provider, "fixture", name);
const night = async () => (await room()).atmosphere;
const client = (run: string, value?: unknown) =>
  page.evaluate(([run, value]) => (window as any).__quarterClient[run as string](value), [run, value]);
const refresh = async (wait = 200) => { await client("refresh"); await page.waitForTimeout(wait); };
let next = 0;
const talk = (time: string) => store.insertEvents([shiftEvent(`talk${next++}`, time, "B", "agent.message", { recipientAgentId: "A" })]);
const working = (name: "A" | "B", time = "02:13") =>
  store.insertEvents([shiftEvent(`work${next++}`, time, name, "task.started", { turnId: `t${next}`, payload: { task: "Check fixture" } })]);
/** The average brightness of the floor in front of the desks. */
const brightness = async () => {
  const picture = (await page.screenshot({ clip: { x: 500, y: 600, width: 200, height: 60 } })).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data: pixels } = context.getImageData(0, 0, image.width, image.height);
    return pixels.reduce((sum, value, index) => (index % 4 < 3 ? sum + value : sum), 0) / (pixels.length * 0.75);
  }, picture);
};

try {
  startShift();
  await openPage();
  await check("The room is unchanged until Tower view is on, and again after it is off", async () => {
    assert.equal(await night(), null);
    const before = await brightness();
    await client("setTowerEnabled", true);
    await page.waitForTimeout(300);
    assert.equal((await night()).phase, "night");
    await client("setTowerEnabled", false);
    await page.waitForTimeout(300);
    assert.equal(await night(), null);
    assert.ok(Math.abs((await brightness()) - before) < 1);
    await client("setTowerEnabled", true);
    await client("enterProject", "orchid");
  });
  await check("The clock says 02:13, so it is dark, and previews change it", async () => {
    await page.waitForTimeout(1500);
    const dark = await brightness();
    const light: Record<string, number> = {};
    for (const phase of ["day", "dusk", "night"]) {
      await client("setLight", phase);
      await page.waitForTimeout(300);
      assert.equal((await night()).phase, phase);
      light[phase] = await brightness();
      await page.screenshot({ path: `screenshots/${phase}-1440x900.png` });
    }
    assert.ok(light.day > dark * 1.4, JSON.stringify({ dark, light }));
    assert.ok(Math.abs(light.night - dark) < 1);
    await client("setLight", "clock");
  });
  await check("Only the worker known to be there has a lamp on", async () => {
    await page.waitForTimeout(200);
    assert.deepEqual((await night()).lamps, [idOf("A")]);
  });
  await check("Nobody acts out an exchange while one of them needs you", async () => {
    talk("02:13");
    await refresh();
    assert.deepEqual((await night()).gestures, []);
  });
  await check("A live exchange is acted out once, and an old one never is", async () => {
    store.insertEvents([shiftEvent("answered", "02:13", "A", "approval.resolved", { turnId: "a2" })]);
    working("A");
    working("B");
    await refresh(4000);
    assert.equal((await night()).lamps.length, 2);
    talk("01:30");
    await refresh();
    assert.deepEqual((await night()).gestures, []);
    talk("02:13");
    await refresh(900);
    assert.equal((await night()).gestures.length, 1);
    assert.equal((await night()).cans, 2);
    await page.screenshot({ path: "screenshots/night-coffee-1440x900.png" });
    await page.screenshot({ path: "screenshots/night-coffee-close.png", clip: { x: 560, y: 200, width: 440, height: 320 } });
    await page.waitForTimeout(2500);
    assert.equal((await night()).cans, 0);
    talk("02:13");
    await refresh(400);
    assert.deepEqual((await night()).gestures, [], "the same pair rests first");
  });
  await check("Hiding and showing a worker does not play the same exchange again", async () => {
    const hide = async (hidden: boolean) => {
      await page.evaluate(([id, hidden]) => (window as any).__quarterClient.mutate(`workers/${id}`, { hidden }, "PATCH"), [idOf("B"), hidden] as const);
      await page.waitForTimeout(300);
    };
    await page.evaluate(() => { (window as any).__quarter.scene.getScene("office").elapsed += 120; });
    await hide(true);
    await hide(false);
    await page.waitForTimeout(3500);
    assert.deepEqual((await night()).gestures, []);
  });
  await check("Reloading the page replays nothing", async () => {
    await openPage();
    await client("enterProject", "orchid");
    await page.waitForTimeout(1200);
    assert.deepEqual((await night()).gestures, []);
  });
  await check("Ambient animation off means no gestures", async () => {
    await page.evaluate(() => (window as any).__quarterClient.mutate("preferences", { ambient: false }, "PATCH"));
    talk("02:13");
    await refresh(600);
    assert.deepEqual((await night()).gestures, []);
    await page.evaluate(() => (window as any).__quarterClient.mutate("preferences", { ambient: true }, "PATCH"));
  });
  await check("A disconnected desk goes dark and says when it was last seen", async () => {
    store.insertEvents([shiftEvent("lost", "02:13", "A", "provider.disconnected")]);
    await refresh(400);
    const { lamps, lastSeen } = await night();
    assert.ok(!lamps.includes(idOf("A")));
    assert.match(lastSeen.join(), /^last seen 0?2:13/);
    await page.screenshot({ path: "screenshots/night-last-seen-1440x900.png" });
    await openPage();
    await client("enterProject", "orchid");
    await page.waitForTimeout(3000);
    talk("02:13");
    await refresh(400);
    assert.deepEqual((await night()).gestures, [], "nobody at a dark desk shares a coffee");
  });
  await check("Reduced motion keeps the light and drops the gestures", async () => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openPage();
    store.insertEvents([shiftEvent("back", "02:13", "A", "provider.reconnected")]);
    await client("enterProject", "orchid");
    await refresh(600);
    talk("02:13");
    await refresh(400);
    const { phase, gestures, lamps } = await night();
    assert.deepEqual([phase, gestures, lamps.length], ["night", [], 2]);
  });
  await check("The light is chosen in the menu and survives a restart", async () => {
    await page.evaluate(() => (window as any).__quarter.events.emit("room-control", "manage"));
    await page.locator("nav, .menu-tabs").getByText("Settings").first().click();
    await page.getByLabel("Office light", { exact: true }).selectOption("day");
    await openPage();
    await page.waitForTimeout(300);
    assert.equal((await night()).phase, "day");
  });
  await check("No browser errors and no outside requests", checkQuiet);
} finally {
  await close();
}
