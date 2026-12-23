import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock } from "node:test";
import { chromium } from "playwright";
import { projectSchema } from "../server/domain";
import { createApplication } from "../server/index";
import { clockAt, lateShift, openLateShift, shiftStart } from "../tests/fixtures/late-shift";

// Runs the built app on synthetic data in a temporary directory. Run `npm run build` first.
assert.ok(existsSync("dist/index.html"), "Run npm run build first.");
const dataDirectory = mkdtempSync(join(tmpdir(), "quarter-tower-"));
mock.timers.enable({ apis: ["Date"], now: shiftStart });
const { application, store } = await createApplication({ dataDirectory, port: 0, providerPolling: false });
await application.listen({ host: "127.0.0.1", port: 0 });
const base = application.listeningOrigin;
const bundled = chromium.executablePath();
const browser = await chromium.launch({
  executablePath: process.env.AGENT_QUARTER_CHROME ??
    (existsSync(bundled) ? bundled : "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, timezoneId: "Asia/Seoul", locale: "en-AU" });
page.setDefaultTimeout(8000);
const errors: string[] = [];
const outside: string[] = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
await page.route((url) => url.origin !== base && !/^(data|blob):/.test(url.protocol), (route) => {
  outside.push(route.request().url());
  return route.abort();
});
mkdirSync("screenshots", { recursive: true });

const tower = page.getByRole("dialog", { name: "Tower" });
const floors = tower.getByRole("listbox");
const chosen = () => floors.locator("[aria-selected=true]").getAttribute("aria-label");
const room = () => page.evaluate(() => (window as any).__quarter.scene.getScene("office").snapshot());
/** Lets a frame pass. Phaser rereads every key pressed within one frame, which no person can trigger. */
async function pressInRoom(key: string) {
  await page.keyboard.press(key);
  await page.waitForTimeout(200);
}
const place = () => page.evaluate(() => (window as any).__quarterClient.getSnapshot().selectedProjectId);
async function openPage() {
  await page.goto(base);
  await page.waitForFunction(() => (window as any).__quarterClient?.getSnapshot().state &&
    (window as any).__quarter.scene.isActive("hud"));
}
let failures = 0;
async function check(name: string, run: () => Promise<void>) {
  try {
    await run();
    console.log("PASS " + name);
  } catch (error) {
    failures++;
    console.log("FAIL " + name + "\n" + (error as Error).message);
    await page.screenshot({ path: `screenshots/tower-failure-${failures}.png` });
  }
}

try {
  await page.clock.setFixedTime(clockAt("02:13"));
  await openPage();
  await check("Tower is off until chosen in Settings", async () => {
    await pressInRoom("t");
    assert.equal(await tower.count(), 0);
    await page.evaluate(() => (window as any).__quarter.events.emit("room-control", "manage"));
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("checkbox", { name: /Tower view/ }).check();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    assert.equal(await tower.count(), 0);
  });
  await check("An empty building offers connection setup and invents nobody", async () => {
    await page.keyboard.press("t");
    await tower.getByText("No floors yet").waitFor();
    assert.equal(await tower.getByRole("option").count(), 0);
    await page.keyboard.press("Escape");
    await tower.waitFor({ state: "detached" });
    await pressInRoom("t");
    await tower.getByRole("button", { name: "Set up a connection" }).click();
    await page.getByText("Import local Codex sessions").first().waitFor();
    assert.equal(await tower.count(), 0);
  });

  openLateShift(store);
  mock.timers.setTime(clockAt("02:13"));
  store.insertEvents(lateShift);
  await openPage();
  await check("At 02:13 the tower shows a question, a completion and one other working floor", async () => {
    await page.keyboard.press("t");
    const labels = await floors.getByRole("option").evaluateAll((rows) => rows.map((row) => row.getAttribute("aria-label")));
    assert.equal(labels.length, 3);
    assert.match(labels[0]!, /Floor 3, Atlas\. No workers/);
    assert.match(labels[1]!, /Floor 2, Orchid\. 0 active\. 1 waiting for you\. 1 finished, unread/);
    assert.match(labels[2]!, /Floor 1, Relay\. 1 active/);
    await tower.getByText("Which fixture should be retained?").waitFor();
    await tower.getByText("Parser fixture ready").waitFor();
    for (const [width, height] of [[1440, 900], [1280, 720], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(400);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: `screenshots/tower-${width}x${height}.png` });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  });
  await check("Keyboard alone reaches a floor and returns to the tower", async () => {
    await floors.focus();
    await page.keyboard.press("End");
    assert.match((await chosen())!, /Relay/);
    await page.keyboard.press("Enter");
    await tower.waitFor({ state: "detached" });
    assert.equal(await place(), "relay");
    await page.waitForTimeout(500);
    await page.screenshot({ path: "screenshots/tower-hud-1440x900.png" });
    await page.keyboard.press("t");
    assert.match((await chosen())!, /Relay.*You are here/);
  });
  await check("Search owns its keys and finds a floor by worker", async () => {
    await tower.getByRole("searchbox").fill("orch");
    assert.equal(await floors.getByRole("option").count(), 1);
    await tower.getByRole("searchbox").fill("t");
    assert.equal(await tower.count(), 1);
    await tower.getByRole("searchbox").fill("nothing here");
    await tower.getByText(/No floor or worker matches/).waitFor();
    await tower.getByRole("searchbox").fill("");
  });
  await check("Who needs me leads to the desk without marking anything read", async () => {
    await tower.getByRole("region", { name: "Who needs me" }).getByRole("button").click();
    await tower.waitFor({ state: "detached" });
    const snapshot = await room();
    const worker = store.office().workers.find(({ name }) => name === "A")!;
    assert.equal(snapshot.selected, worker.id);
    assert.equal(store.office().workers.find(({ name }) => name === "B")!.completion?.unread, true);
    await page.waitForTimeout(500);
    await page.screenshot({ path: "screenshots/tower-desk-1440x900.png" });
  });
  await check("The room ignores keys while the tower is open and wakes after", async () => {
    const paused = (await room()).paused;
    await page.keyboard.press("t");
    await tower.waitFor();
    await pressInRoom("Space");
    assert.equal((await room()).paused, paused);
    await pressInRoom("Escape");
    await tower.waitFor({ state: "detached" });
    await pressInRoom("Space");
    assert.equal((await room()).paused, !paused);
    await page.keyboard.press("Space");
  });
  await check("Tab stays inside the tower", async () => {
    await pressInRoom("t");
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press("Tab");
      // A native dialog passes through the body when Tab wraps round.
      assert.ok(await page.evaluate(() =>
        document.activeElement === document.body || Boolean(document.activeElement?.closest(".tower"))));
    }
    await tower.getByRole("heading", { level: 1 }).click();
    await page.keyboard.press("Escape");
    await tower.waitFor({ state: "detached" });
  });
  await check("On a phone the Tower button is clear of the worker card", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: "screenshots/tower-hud-390x844.png" });
    await page.mouse.click(330, 144);
    await tower.waitFor();
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1440, height: 900 });
  });
  await check("The tower is visible in full screen", async () => {
    await page.locator(".game-accessibility button", { hasText: /full/i }).first().evaluate((button: HTMLElement) => button.click());
    await page.waitForFunction(() => Boolean(document.fullscreenElement));
    await pressInRoom("t");
    assert.ok(await page.evaluate(() =>
      Boolean(document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest(".tower"))));
    await tower.getByRole("button", { name: "Back to floor" }).click();
    await page.evaluate(() => document.exitFullscreen());
  });
  await check("Sixty floors stay light and reachable", async () => {
    for (let order = 3; order < 60; order++)
      store.saveProject(projectSchema.parse({ id: "f" + order, name: "Synthetic " + order, order, groupId: "quarter" }));
    await openPage();
    await page.keyboard.press("t");
    await floors.focus();
    await page.keyboard.press("End");
    assert.match((await chosen())!, /Floor 1, Synthetic 59/);
    assert.ok(await floors.getByRole("option").count() < 30);
    await page.screenshot({ path: "screenshots/tower-sixty-1440x900.png" });
    await page.keyboard.press("Escape");
  });
  await check("Turning Tower off restores the original controls", async () => {
    await page.evaluate(() => (window as any).__quarterClient.setTowerEnabled(false));
    await pressInRoom("t");
    assert.equal(await tower.count(), 0);
    await pressInRoom("e");
    assert.equal(await page.evaluate(() => (window as any).__quarter.scene.getScene("hud").elevatorOpen), true);
  });
  await check("No browser errors and no outside requests", async () => {
    assert.deepEqual(errors, []);
    assert.deepEqual(outside, []);
  });
} finally {
  await browser.close();
  await application.close();
  mock.timers.reset();
  rmSync(dataDirectory, { recursive: true, force: true });
}
if (failures) process.exitCode = 1;
