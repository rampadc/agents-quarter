import { chromium } from "playwright";
import jsQR from "jsqr";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApplication } from "../server/index.ts";
const dir = mkdtempSync(join(tmpdir(), "quarter-lan-"));
const name = "tower-fixture.test";
const base = "http://" + name + ":4461";
const { application, listenDesktop, syncLan } = await createApplication({
  port: 4461,
  plainLan: true,
  privateAddress: name,
  dataDirectory: dir,
  providerPolling: false,
});
const browser = await chromium.launch({
  args: [
    "--enable-unsafe-swiftshader",
    "--host-resolver-rules=MAP " + name + " 127.0.0.1",
  ],
});
try {
  const local = await listenDesktop(4462);
  await syncLan(["127.0.0.1"]);
  const desktop = await browser.newPage();
  await desktop.goto(local);
  await desktop.getByText("Pair device", { exact: true }).click();
  const img = desktop.locator(".pairing img");
  await img.waitFor();
  const pixels = await img.evaluate(async (i) => {
    await i.decode();
    const c = document.createElement("canvas");
    c.width = c.height = i.naturalWidth;
    const ctx = c.getContext("2d");
    ctx.drawImage(i, 0, 0);
    return {
      width: c.width,
      data: Array.from(ctx.getImageData(0, 0, c.width, c.width).data),
    };
  });
  const url = jsQR(
    new Uint8ClampedArray(pixels.data),
    pixels.width,
    pixels.width,
  )?.data;
  assert.ok(url?.startsWith(base + "/signin#"));
  const phone = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const status = () =>
    phone.evaluate(async () => (await fetch("/api/state")).status);
  await phone.goto(base);
  assert.equal(await status(), 401);
  assert.equal(
    await phone.evaluate(async () => (await fetch("/passkey")).status),
    404,
  );
  const ws = phone.waitForEvent("websocket");
  await phone.goto(url);
  await ws;
  await phone.waitForSelector('meta[name="tower-lan"]', { state: "attached" });
  assert.equal(await status(), 200);
  await phone.reload();
  assert.equal(await status(), 200);
  assert.equal(
    await phone.evaluate(
      async () => (await fetch("/logout", { method: "POST" })).status,
    ),
    204,
  );
  assert.equal(await status(), 401);
  console.log(
    "HTTP QR pairing, WebSocket, reload, passkey exclusion and logout passed",
  );
} finally {
  await browser.close();
  await application.close();
  rmSync(dir, { recursive: true, force: true });
}
