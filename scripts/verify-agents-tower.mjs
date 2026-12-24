import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 1180, height: 820 } });
p.setDefaultTimeout(35000);
const state = {
  groups: [],
  projects: [
    "Han River",
    "Jongno",
    "Changwon",
    "Yongsan",
    "Private",
    ...Array.from({ length: 17 }, (_, i) => "Studio " + (i + 1)),
  ].map((name, i) => ({
    name,
    id: String(i),
    visibility: i === 4 ? "hidden" : "visible",
  })),
  workers: Array.from({ length: 7 }, (_, i) => ({
    name: "Agent " + (i + 1),
    provider: "codex",
    model: i === 1 ? null : "test-model",
    reasoning: i === 1 ? null : "high",
    status:
      i === 2 ? "waiting for human input" : i === 4 ? "planning" : "testing",
    id: "worker" + i,
    projectId: "1",
    type: "employee",
    task: "Testing the floor transition",
  })),
  preferences: { privacyMode: false },
};
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
await p.route("**/api/state*", (r) => r.fulfill({ json: state }));
await p.route("**/api/workers/*/history*", (r) =>
  r.fulfill({
    json: {
      events: [
        {
          type: "tool.completed",
          occurredAt: new Date().toISOString(),
          payload: { tool: "Search" },
        },
      ],
    },
  }),
);
let socket;
await p.routeWebSocket(/\/ws/, (s) => {
  socket = s;
});
const reads = [];
await p.route("**/api/workers/*/read*", (r) => {
  const { id } = r.request().postDataJSON();
  reads.push(id);
  state.workers.find((w) => w.completion?.id === id).completion.unread = false;
  return r.fulfill({ json: { read: true, viewed: true } });
});
function publish() {
  socket.send(JSON.stringify({ type: "state", state }));
}
try {
  await p.goto(process.env.AGENTS_URL ?? "http://127.0.0.1:5175/");
  await p.locator(".directory button", { hasText: "Jongno" }).waitFor();
  assert.equal(
    await p.locator(".directory button", { hasText: "Private" }).count(),
    0,
  );
  const click = async (name) =>
    p.getByRole("button", { name, exact: true }).click();
  await click("Avatars");
  await p.getByLabel("Gender").selectOption({ label: "Man" });
  await p.getByLabel("Outfit").selectOption({ label: "Long coat" });
  if (process.env.TOWER_CAPTURE)
    await p.screenshot({ path: "test-results/tower/wardrobe.jpg" });
  await click("Assistant");
  await p.getByLabel("Gender").selectOption({ label: "Woman" });
  await p
    .getByRole("combobox", { name: "Hair", exact: true })
    .selectOption({ label: "Bob" });
  await p.getByLabel("Outfit").selectOption({ label: "Dress" });
  await click("Save avatars");
  await click("Hide assistant");
  await p.reload();
  await click("Show assistant");
  await click("Avatars");
  assert.equal(await p.getByLabel("Gender").inputValue(), "Man");
  await click("Assistant");
  assert.equal(await p.getByLabel("Outfit").inputValue(), "Dress");
  await click("Cancel");
  await click("Hide HUD");
  assert.equal(await p.locator(".directory").isVisible(), false);
  await p.keyboard.press("h");
  await click("Zoom in");
  await click("Zoom out");
  await p.evaluate(() => {
    window.loopStarts = 0;
    window.buses = {};
    const connect = AudioBufferSourceNode.prototype.connect;
    AudioBufferSourceNode.prototype.connect = function (node, ...args) {
      if (this.loop)
        window.buses[this.buffer.duration > 25 ? "city" : "office"] = node.gain;
      return connect.call(this, node, ...args);
    };
    window.actionStarts = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop) window.loopStarts++;
      else window.actionStarts++;
      return start.apply(this, args);
    };
  });
  await click("Sound off");
  await p.waitForFunction(() => window.loopStarts === 2);
  await p.getByText("Sound on", { exact: true }).waitFor();
  await p.waitForFunction(
    () => window.buses.city.value === 1 && window.buses.office.value === 0,
  );
  const lighting = p.getByLabel("Time of day");
  await lighting.selectOption("Day");
  if (process.env.TOWER_CAPTURE)
    await p.screenshot({ path: "test-results/tower/daytower.jpg" });
  await lighting.selectOption("Night");
  if (process.env.TOWER_CAPTURE)
    await p.screenshot({ path: "test-results/tower/nighttower.jpg" });
  const floorOf = (project) =>
    p
      .locator(".directory button", { hasText: project })
      .locator("i")
      .innerText();
  assert.equal(await floorOf("Han River"), "05F");
  assert.equal(await floorOf("Jongno"), "06F");
  assert.equal(await floorOf("Studio 12"), "20F");
  await p.getByLabel("Next projects").click();
  await p.locator(".directory button", { hasText: "Studio 17" }).waitFor();
  assert.equal(await floorOf("Studio 13"), "05F");
  await p.getByLabel("Previous projects").click();
  await p.getByLabel("Find a project").fill("Jong");
  assert.equal(await p.locator(".directory button:visible").count(), 1);
  await p.getByLabel("Find a project").fill("");
  await p.evaluate(() => {
    document.addEventListener(
      "click",
      () => {
        window.ts = [performance.now()];
        const sample = () => {
          if (
            !window.ready &&
            document.querySelector(".cutaway canvas").getAnimations().length
          ) {
            window.ready = performance.now() - window.ts[0];
            window.ts = [];
          }
          window.ts.push(performance.now());
          if (document.body.classList.contains("sky"))
            requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      },
      { once: true, capture: true },
    );
  });
  await p.locator(".directory button", { hasText: "Jongno" }).click();
  await p.waitForSelector("nav button");
  console.log(
    await p.evaluate(() => {
      const t = window.ts;
      return {
        count: t.length,
        preparation: Math.round(window.ready),
        maxGap: Math.round(Math.max(...t.slice(1).map((v, i) => v - t[i]))),
        duration: t.at(-1) - t[0],
      };
    }),
  );
  assert.equal(await p.locator(".roster [data-worker]").count(), 7);
  await p.waitForFunction(
    () => window.buses.city.value === 0 && window.buses.office.value === 1,
  );
  await click("Tea room");
  if (process.env.TOWER_CAPTURE)
    await p.screenshot({ path: "test-results/tower/nightoffice.jpg" });
  await lighting.selectOption("Day");
  if (process.env.TOWER_CAPTURE)
    await p.screenshot({ path: "test-results/tower/dayoffice.jpg" });
  await p.evaluate(() => {
    window.actionStarts = 0;
  });
  await p.waitForTimeout(650);
  assert.equal(await p.evaluate(() => window.actionStarts), 0);
  await click("Desk");
  await p.waitForFunction(() => window.actionStarts > 0);
  assert.equal(await p.evaluate(() => window.loopStarts), 2);
  await click("Find us");
  await click("Hide assistant");
  await p.getByText("Find me", { exact: true }).waitFor();
  if (process.env.TOWER_CAPTURE)
    await p.screenshot({ path: "test-results/tower/solo.jpg" });
  await click("Show assistant");
  if (process.env.TOWER_CAPTURE)
    await p.screenshot({ path: "test-results/tower/visitors.jpg" });
  await click("Zoom in");
  await click("Zoom out");
  await p.keyboard.press("h");
  assert.equal(await p.locator(".roster").isVisible(), false);
  await click("Show HUD");

  await p.locator(".roster summary").click();
  const metadata = p.locator(".roster .agent-model");
  assert.equal(
    await metadata.nth(0).textContent(),
    "test-model · Reasoning: high",
  );
  assert.equal(
    await metadata.nth(1).textContent(),
    "Model not reported · Reasoning: not reported",
  );
  assert.ok(
    await metadata.evaluateAll((rows) =>
      rows.every((row) => {
        const bounds = row.getBoundingClientRect();
        const parent = row.parentElement.getBoundingClientRect();
        return (
          bounds.top >=
            row.parentElement.querySelector("strong").getBoundingClientRect()
              .bottom &&
          bounds.bottom <= parent.bottom &&
          bounds.left >= parent.left &&
          bounds.right <= parent.right
        );
      }),
    ),
  );
  await p.locator(".roster button").first().click();
  await p.getByText("Testing the floor transition").waitFor();
  if (process.env.TOWER_CAPTURE)
    await p.screenshot({ path: "test-results/tower/typing.jpg" });
  const handle = p.locator(".roster summary");
  const box = await handle.boundingBox();
  await p.mouse.move(box.x + 40, box.y + 12);
  await p.mouse.down();
  await p.mouse.move(105, 180, { steps: 5 });
  await p.mouse.up();
  assert.ok((await handle.boundingBox()).x < 120);
  await handle.click();
  const floor = await p.locator("main canvas").first().boundingBox();
  await p.mouse.click(
    floor.x + floor.width / 2,
    floor.y + floor.height / 2 - floor.height * 0.06,
  );
  await click("Inspect agent");
  await p.getByText("Finished Search", { exact: false }).waitFor();
  if (process.env.TOWER_CAPTURE)
    await p.screenshot({ path: "test-results/tower/laptop.jpg" });
  assert.ok(
    await p
      .locator(".agent-laptop")
      .evaluate(
        (panel) =>
          panel.querySelector("header").getBoundingClientRect().bottom <=
          panel.querySelector("h2").getBoundingClientRect().top,
      ),
  );
  const journal = p.locator(".agent-laptop .agent-model");
  assert.equal(
    await journal.textContent(),
    "Agent · test-model · Reasoning: high",
  );
  state.workers[0].reasoning = "medium";
  publish();
  await journal.filter({ hasText: "Reasoning: medium" }).waitFor();
  const dismiss = p.getByRole("button", { name: "Dismiss update", exact: true });
  assert.equal(await dismiss.count(), 0);
  const original = state.workers[0];
  state.workers[0] = {
    ...original, provider: "claude-code", status: "completed",
    since: new Date().toISOString(),
    completion: { id: "claude-result", current: true, unread: true, message: "Review complete." },
  };
  publish();
  await dismiss.waitFor();
  if (process.env.TOWER_CAPTURE)
    await p.screenshot({ path: "test-results/tower/claude.jpg" });
  await dismiss.click();
  await dismiss.waitFor({ state: "hidden" });
  assert.deepEqual(reads.splice(0), ["claude-result"]);
  state.workers[0] = original;
  publish();
  await click("Close");
  state.workers.push({
    ...state.workers[0],
    id: "new",
    name: "New arrival",
    type: "subagent",
  });
  publish();
  await p.locator('[data-worker="new"]').waitFor();
  for (const [i, w] of state.workers.slice(0, 3).entries()) {
    w.status = "completed";
    w.since = new Date().toISOString();
    if (i) w.type = "subagent";
    w.completion = { id: "result" + i, unread: true, current: true };
  }
  publish();
  await p.locator('[data-worker="worker0"]').getByText("On break").waitFor();
  assert.equal(await p.getByText("On break", { exact: true }).count(), 1);
  const bulk = p.getByRole("button", {
    name: "Dismiss finished subagent updates (2)",
  });
  await bulk.click();
  await p.getByRole("dialog", { name: "Clear 2 notifications?" }).waitFor();
  if (process.env.TOWER_CAPTURE)
    await p.screenshot({ path: "test-results/tower/clear.jpg" });
  await p.keyboard.press("Escape");
  assert.deepEqual(reads, []);
  await bulk.click();
  await click("Clear notifications");
  await p.locator('[data-worker="worker1"]').waitFor({ state: "detached" });
  assert.deepEqual(reads, ["result1", "result2"]);
  assert.equal(await p.locator('[data-worker="worker0"]').count(), 1);
  await p.keyboard.press("Escape");
  await p.waitForSelector(".directory button:visible");
  await p.waitForFunction(
    () => window.buses.city.value === 1 && window.buses.office.value === 0,
  );
  await click("Sound on");
  await p.reload();
  assert.equal(await lighting.inputValue(), "Day");
  await p.locator(".directory button", { hasText: "Jongno" }).click();
  await handle.waitFor();
  await p.waitForFunction(
    () => document.querySelector(".roster").getBoundingClientRect().left < 120,
  );
  assert.deepEqual(errors, []);
  console.log("passed");
} finally {
  await b.close();
}
