import jsQR from "jsqr";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { createApplication } from "../server/index.ts";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "quarter-access-"));
const tls = join(dir, "tower-https");
mkdirSync(tls);
const name = "tower-fixture.local";
writeFileSync(join(tls, "hostname"), name);
writeFileSync(join(tls, "address"), "127.0.0.1");
execFileSync(
  "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "1",
    "-subj",
    "/CN=" + name,
    "-addext",
    "subjectAltName=DNS:" + name + ",IP:127.0.0.1",
    "-keyout",
    join(tls, "key.pem"),
    "-out",
    join(tls, "cert.pem"),
  ],
  { stdio: "ignore" },
);
let sync;
async function start() {
  const { application, listenDesktop, syncLan } = await createApplication({
    privateAddress: name,
    lanAddress: "127.0.0.1",
    port: 4457,
    dataDirectory: dir,
    providerPolling: false,
  });
  await listenDesktop(4458);
  sync = syncLan;
  assert.deepEqual(await sync(["127.0.0.1"]), ["127.0.0.1"]);
  return application;
}
let application = await start();
const base = "https://" + name + ":4457";
const browser = await chromium.launch({
  args: [
    "--enable-unsafe-swiftshader",
    "--host-resolver-rules=MAP " + name + " 127.0.0.1",
  ],
});
try {
  const context = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
    ignoreHTTPSErrors: true,
  });
  const p = await context.newPage();
  const review = process.env.AUTH_CAPTURE;
  async function shot(page, name) {
    if (review) await page.screenshot({ path: join(review, name + ".png") });
  }
  p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => console.log(e.message.slice(0, 90)));
  const cdp = await context.newCDPSession(p);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send(
    "WebAuthn.addVirtualAuthenticator",
    {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    },
  );
  const status = () =>
    p.evaluate(async () => (await fetch("/api/state")).status);
  await p.goto(base);
  assert.equal(await status(), 401);
  for (const url of [
    "/invite",
    "/invite/status",
    "/passkey/register/options",
    "/passkey/register/verify",
  ]) {
    assert.equal(
      await p.evaluate(
        async (path) => (await fetch(path, { method: "POST" })).status,
        url,
      ),
      401,
    );
  }
  await p.getByText("Tower locked").waitFor();
  await shot(p, "lock");
  const socket = () =>
    p.evaluate(
      () =>
        new Promise((resolve) => {
          const ws = (window.testSocket = new WebSocket(
            "wss://" + location.host + "/ws",
          ));
          ws.onopen = () => resolve(true);
          ws.onerror = () => resolve(false);
        }),
    );
  assert.equal(await socket(), false);
  execFileSync(
    process.execPath,
    ["--import", "tsx", "scripts/tower-invite.mjs"],
    {
      env: {
        ...process.env,
        AGENT_QUARTER_DATA_DIR: dir,
        AGENT_QUARTER_PORT: "4457",
      },
    },
  );
  await p.goto(pathToFileURL(dir + "/tower-https/Sign in.html").href);
  const link = await p.locator("a").getAttribute("href");
  await p.locator("a").click();
  await p.waitForURL(base + "/passkey");
  await p.getByText("Create passkey").waitFor();
  await shot(p, "setup");
  await p.getByText("Create passkey").click();
  await p.waitForURL(base + "/");
  await p.locator(".tower-tools").waitFor();
  assert.equal(await status(), 200);
  for (const path of ["/city-air.wav", "/office-ac.wav"]) {
    assert.equal(
      await p.evaluate(
        async (path) => (await fetch(path)).headers.get("content-type"),
        path,
      ),
      "audio/wav",
    );
  }
  assert.equal(await socket(), true);
  const repeat = await p.evaluate(
    async (code) =>
      (
        await fetch("/unlock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code }),
        })
      ).status,
    link.split("#")[1],
  );
  assert.equal(repeat, 401);
  await p.goto("about:blank");
  await application.close();
  application = await start();
  await p.goto(base);
  await p.locator(".tower-tools").waitFor();
  assert.equal(await status(), 200);
  await sync([]);
  await assert.rejects(
    p.request.get("https://127.0.0.1:4457/", { timeout: 1500 }),
  );
  assert.deepEqual(await sync(["::1"]), ["::1"]);
  assert.equal(
    (
      await p.request.get("https://[::1]:4457/api/state", {
        headers: { Host: name + ":4457" },
      })
    ).status(),
    401,
  );
  assert.deepEqual(await sync(["127.0.0.1"]), ["127.0.0.1"]);
  await p.reload();
  await p.locator(".tower-tools").waitFor();
  assert.equal(await status(), 200);
  const desktop = await browser.newContext({ ignoreHTTPSErrors: true });
  const desk = await desktop.newPage();
  const local = "http://localhost:4458";
  const loopbackTLS = await desk.request.get(
    "https://127.0.0.1:4458/api/state",
    { headers: { Host: name + ":4457" }, timeout: 3000 },
  );
  assert.equal(loopbackTLS.status(), 401);
  await desk.goto(local);
  assert.equal(await desk.getByText("Tower locked").count(), 0);
  assert.equal((await desk.request.get(local + "/api/state")).status(), 200);
  assert.equal(
    (
      await desk.request.get(local + "/api/state", {
        headers: { "X-Forwarded-For": "127.0.0.1" },
      })
    ).status(),
    403,
  );
  assert.equal(
    (
      await desk.request.post(local + "/invite", { headers: { Origin: base } })
    ).status(),
    403,
  );
  assert.equal(
    await desk.evaluate(
      () =>
        new Promise((resolve) => {
          const ws = new WebSocket("ws://localhost:4458/ws");
          ws.onmessage = () => {
            ws.close();
            resolve(true);
          };
          ws.onerror = () => resolve(false);
        }),
    ),
    true,
  );
  await desk.getByText("Pair device").waitFor();
  await shot(desk, "desktop");
  async function readCode(direct = false) {
    await desk.getByText("Pair device", { exact: true }).click();
    if (direct) await desk.getByText("Use direct IP").click();
    if (review) {
      const img = desk.locator(".pairing img");
      await img.evaluate(async (img) => {
        await img.decode();
        img.style.visibility = "hidden";
      });
      await shot(desk, direct ? "fallback" : "hostname");
      await img.evaluate((img) => (img.style.visibility = ""));
    }
    const pixels = await desk.locator(".pairing img").evaluate(async (img) => {
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = img.naturalWidth;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return Array.from(
        ctx.getImageData(0, 0, canvas.width, canvas.height).data,
      );
    });
    const code = jsQR(Uint8ClampedArray.from(pixels), 360, 360);
    assert.ok(code);
    const url = new URL(code.data);
    assert.equal(url.origin, direct ? "https://127.0.0.1:4457" : base);
    assert.equal(url.pathname, "/signin");
    return code.data;
  }
  const cancelled = await readCode();
  await desk.getByRole("button", { name: "Cancel", exact: true }).click();
  await desk.locator(".pairing").waitFor({ state: "detached" });
  const phone = await browser.newContext({
    ignoreHTTPSErrors: true,
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });
  const scan = await phone.newPage();
  await scan.goto("https://127.0.0.1:4457/");
  assert.equal(
    await scan.evaluate(async () => (await fetch("/api/state")).status),
    401,
  );
  await scan.goto(cancelled);
  await scan.getByText(/Invitation expired/).waitFor();
  await scan.goto(await readCode());
  await scan.waitForURL(base + "/passkey");
  await desk.getByText("Device paired").waitFor();
  await desk.locator(".pairing button").click();
  const qrLink = await readCode(true);
  if (review) {
    await desk
      .locator(".pairing img")
      .evaluate((img) => (img.style.visibility = "hidden"));
    await shot(desk, "pair-redacted");
  }
  await scan.goto(qrLink);
  await desk.getByText("Device paired").waitFor();
  assert.equal(await desk.locator(".pairing img").count(), 0);
  await shot(desk, "paired");
  await scan.waitForURL("https://127.0.0.1:4457/");
  await scan.getByText("● Local service").waitFor();
  assert.equal(await scan.getByText("Add passkey").count(), 0);
  await scan.locator(".tower-tools").waitFor();
  await scan.reload();
  await scan.locator(".tower-tools").waitFor();
  await phone.close();
  await desktop.close();
  await p.getByRole("button", { name: "Hide HUD" }).tap();
  await p.getByRole("button", { name: "Show HUD" }).waitFor();
  await p.reload();
  await p.getByRole("button", { name: "Show HUD" }).tap();
  await p.getByText("More", { exact: true }).tap();
  const other = await p.context().newPage();
  await other.goto(base);
  await other.waitForFunction(() => document.querySelector(".tower-tools"));
  await p.getByText("Sign out", { exact: true }).tap();
  await p.getByText("Tower locked").waitFor();
  assert.equal(await status(), 401);
  await other.getByText("Tower locked").waitFor();
  // Only record the passkey journey, never the invitation or QR material.
  if (review) {
    const reviewContext = await browser.newContext({
      ignoreHTTPSErrors: true,
      isMobile: true,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
      recordVideo: { dir: review, size: { width: 390, height: 844 } },
    });
    const phone = await reviewContext.newPage();
    const auth = await reviewContext.newCDPSession(phone);
    await auth.send("WebAuthn.enable");
    const { authenticatorId: target } = await auth.send(
      "WebAuthn.addVirtualAuthenticator",
      {
        options: {
          protocol: "ctap2",
          transport: "internal",
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
          automaticPresenceSimulation: true,
        },
      },
    );
    const { credentials } = await cdp.send("WebAuthn.getCredentials", {
      authenticatorId,
    });
    await auth.send("WebAuthn.addCredential", {
      authenticatorId: target,
      credential: credentials[0],
    });
    await phone.goto(base);
    await phone.waitForTimeout(4500);
    await phone.getByText("Unlock Tower").tap();
    await phone.locator(".tower-tools").waitFor();
    await phone.waitForTimeout(5000);
    await phone.getByText("More", { exact: true }).tap();
    await phone.waitForTimeout(5000);
    await phone.getByText("Add passkey", { exact: true }).tap();
    await phone.waitForTimeout(4000);
    await phone.getByText("Continue to Tower").tap();
    await phone.getByText("More", { exact: true }).tap();
    await phone.waitForTimeout(4000);
    await phone.getByText("Sign out", { exact: true }).tap();
    await phone.getByText("Tower locked").waitFor();
    await phone.waitForTimeout(4000);
    const { credentials: updated } = await auth.send(
      "WebAuthn.getCredentials",
      { authenticatorId: target },
    );
    await cdp.send("WebAuthn.clearCredentials", { authenticatorId });
    await cdp.send("WebAuthn.addCredential", {
      authenticatorId,
      credential: updated[0],
    });
    await reviewContext.close();
  }
  await p.getByText("Unlock Tower").click();
  await p.locator(".tower-tools").waitFor();
  assert.equal(await status(), 200);
  console.log(
    "Registration, passkey sign-in, restart, QR, WebSocket, replay, HUD and sign out passed",
  );
} finally {
  await browser.close();
  await application.close();
  rmSync(dir, { recursive: true });
}
