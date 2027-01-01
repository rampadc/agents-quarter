import assert from "node:assert/strict";
import { chromium } from "playwright";
import { waitingFixture } from "./tower-waiting-fixture.mjs";
const state = waitingFixture();

const dir = process.env.TOWER_CAPTURE;
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  const viewport = { width: 390, height: 844 };
  const page = await browser.newPage({
    viewport, hasTouch: true, isMobile: true, reducedMotion: "reduce",
    ...(dir && { recordVideo: { dir, size: viewport } }),
  });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/api/**", r => r.fulfill({
    json: r.request().url().includes("/api/state") ? state : { events: [] },
  }));
  await page.routeWebSocket(/\/ws/, socket => socket.send(JSON.stringify({type:"state",state})));
  const capture = async name => {
    if (!dir) return;
    await page.waitForTimeout(2600);
    await page.screenshot({ path: dir + "/" + name + ".png" });
  };
  await page.goto(process.env.AGENTS_URL);
  const waiting = page.locator(".waiting summary");
  await waiting.waitFor();
  const button = name => page.getByRole("button", { name, exact: true });
  await button("Disable tower animation").waitFor();
  await capture("tower");
  await button("Hide assistant").tap();
  await button("Show assistant").tap();
  await button("Sound off").tap();
  await button("Sound on").tap();
  const transition = async (label, direction) => {
    await button(label).tap();
    await page.waitForFunction(dir => document.querySelector(".cutaway canvas")
      ?.getAnimations().some(a => a.effect.getTiming().duration >= 1000 &&
        a.effect.getTiming().direction === dir), direction);
    await page.locator("#maru.moving").waitFor({state:"hidden"});
  };
  await transition("Open tower", "normal");
  await button("Find us").tap();
  await capture("find");
  await transition("Close tower", "reverse");
  await page.getByRole("button", {name:"Hide HUD"}).tap();
  await page.getByRole("button", {name:"Show HUD"}).waitFor();
  assert.equal(await waiting.isVisible(), false);
  await capture("hidden");
  await page.getByRole("button", {name:"Show HUD"}).tap();
  await waiting.waitFor();
  const projects = page.locator(".projects-toggle");
  await projects.tap();
  await page.locator(".directory input").waitFor();
  await capture("projects");
  await projects.tap();
  await waiting.tap();
  await capture("waiting");
  await page.locator(".waiting button").filter({hasText:"Mara"}).tap();
  await page.locator(".roster .chosen").waitFor();
  await capture("agent");
  const client = await page.context().newCDPSession(page);
  for (const radius of [45, 50, 55, 60, 65]) {
    await client.send("Input.dispatchTouchEvent", {
      type: radius === 45 ? "touchStart" : "touchMove",
      touchPoints: [1, -1].map((sign,id) => ({id, x:195 + sign * radius, y:330})),
    });
  }
  await client.send("Input.dispatchTouchEvent", { type:"touchEnd", touchPoints:[] });
  await page.waitForFunction(() => Number(localStorage.getItem("tower.mobile.agentZoom")) > 1);
  await capture("zoom");
  await page.getByText("Inspect agent",{exact:true}).tap();
  await page.locator(".agent-laptop[open]").waitFor();
  await capture("journal");
  await page.locator(".agent-laptop header button").tap();
  await page.locator(".roster summary").tap();
  await page.locator(".roster details:not([open])").waitFor();
  await capture("desk");
  await transition("Close tower", "reverse");
  await projects.waitFor();
  await capture("return");
  await button("Disable tower animation").tap();
  await page.reload();
  await button("Enable tower animation").waitFor();
  await capture("reduced");
  await button("Enable tower animation").tap();
  await page.reload();
  await button("Disable tower animation").waitFor();
  assert.deepEqual(errors, []);
  await page.close();
} finally {
  await browser.close();
}
