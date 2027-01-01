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
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (node, ...args) {
      if (node === this.context.destination && this instanceof GainNode) {
        const meter = this.context.createAnalyser();
        connect.call(this, meter);
        window.meter = meter;
      }
      return connect.call(this, node, ...args);
    };
  });
  await page.goto(process.env.AGENTS_URL);
  const button = name => page.getByRole("button", { name, exact: true });
  await button("Sound off").tap();
  await button("Sound on").waitFor();
  async function measure() {
    await page.waitForFunction(() => {
      const data = new Float32Array(window.meter.fftSize);
      window.meter.getFloatTimeDomainData(data);
      return data.some(value => Math.abs(value) > 0.0001);
    });
    const level = await page.evaluate(async () => {
      const data = new Float32Array(window.meter.fftSize);
      let sum = 0;
      for(let i=0;i<25;i++) {
        window.meter.getFloatTimeDomainData(data);
        for(const n of data) sum += n*n;
        await new Promise(resolve => setTimeout(resolve,40));
      }
      return 10*Math.log10(sum/(25*data.length));
    });
    console.log("Tower output dBFS",level);
    assert.ok(level > -55 && level < -36);
  }
  await measure();
  await page.evaluate(() => localStorage.setItem("tower.audio", "true"));
  await page.reload();
  await button("More").tap();
  await button("Less").tap();
  assert.equal(await page.evaluate(() => !!window.meter), false);
  await button("Sound off").tap();
  await button("Sound on").waitFor();
  await measure();
  await capture("sound");
  await page.evaluate(() => window.meter.context.suspend());
  await button("Sound off").tap();
  await button("Sound on").waitFor();
  await measure();
  await page.evaluate(() => window.meter.context.suspend());
  await button("Hide assistant").tap();
  await page.waitForFunction(() => window.meter.context.state === "running");
  await capture("assistant-off");
  await button("Show assistant").tap();
  await button("More").tap();
  await capture("more");
  await button("Less").tap();
  await button("Open tower").tap();
  await button("Close tower").waitFor();
  await page.waitForTimeout(1500);
  await measure();
  await button("Sound on").tap();
  await button("Sound off").waitFor();
  await page.route("**/office-ac.wav", route => route.fulfill({status:403}));
  await button("Sound off").tap();
  await page.locator(".sound-toggle:enabled[aria-pressed=false]").waitFor();
  await capture("off");
  await page.unroute("**/office-ac.wav");
  await button("Sound off").tap();
  await button("Sound on").waitFor();
  await measure();
  assert.deepEqual(errors, []);
  await page.close();
} finally { await browser.close(); }
