import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock } from "node:test";
import { chromium } from "playwright";
import type { GuideProvider } from "../../server/guide-provider";
import { createApplication } from "../../server/index";
import { clockAt, lateShift, openLateShift, shiftStart } from "../../tests/fixtures/late-shift";

/** Runs the built app on synthetic data in a temporary directory. Run `npm run build` first. */
export async function openOffice(name: string, guideProvider?: GuideProvider) {
  assert.ok(existsSync("dist/index.html"), "Run npm run build first.");
  const dataDirectory = mkdtempSync(join(tmpdir(), `quarter-${name}-`));
  mock.timers.enable({ apis: ["Date"], now: shiftStart });
  const { application, store } = await createApplication({ dataDirectory, port: 0, providerPolling: false, guideProvider });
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
  await page.clock.setFixedTime(clockAt("02:13"));
  mkdirSync("screenshots", { recursive: true });

  let failures = 0;
  return {
    page,
    store,
    dataDirectory,
    /** The room as the scene itself reports it. */
    room: () => page.evaluate(() => (window as any).__quarter.scene.getScene("office").snapshot()),
    place: () => page.evaluate(() => (window as any).__quarterClient.getSnapshot().selectedProjectId),
    /** Lets a frame pass. Phaser rereads every key pressed within one frame, which no person can trigger. */
    async pressInRoom(key: string) {
      await page.keyboard.press(key);
      await page.waitForTimeout(200);
    },
    async openPage() {
      await page.goto(base);
      await page.waitForFunction(() => (window as any).__quarterClient?.getSnapshot().state &&
        (window as any).__quarter.scene.isActive("hud"));
    },
    /** Replays the overnight shift up to 02:13. */
    startShift() {
      openLateShift(store);
      mock.timers.setTime(clockAt("02:13"));
      store.insertEvents(lateShift);
    },
    async check(title: string, run: () => Promise<void>) {
      try {
        await run();
        console.log("PASS " + title);
      } catch (error) {
        failures++;
        console.log("FAIL " + title + "\n" + (error as Error).message);
        await page.screenshot({ path: `screenshots/${name}-failure-${failures}.png` });
      }
    },
    checkQuiet() {
      assert.deepEqual(errors, []);
      assert.deepEqual(outside, []);
      return Promise.resolve();
    },
    async close() {
      await browser.close();
      await application.close();
      mock.timers.reset();
      rmSync(dataDirectory, { recursive: true, force: true });
      if (failures) process.exitCode = 1;
    },
  };
}
