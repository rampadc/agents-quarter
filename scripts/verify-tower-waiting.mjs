// The waiting list in the built tower, with synthetic state and no live service.
import { chromium } from "playwright";
import assert from "node:assert/strict";

const minutesAgo = (n) => new Date(Date.now() - n * 60_000).toISOString();
const worker = (id, name, projectId, status, minutes, kind) => ({
  id,
  name,
  projectId,
  status,
  provider: "codex",
  type: "employee",
  model: "test-model",
  reasoning: "high",
  task: "Synthetic task",
  since: minutesAgo(minutes),
  attention: kind ? { kind, message: "Which fixture?", tool: null } : null,
});
const asking = "waiting for human input";
const state = {
  groups: [],
  events: [],
  projects: [
    "Orchid",
    "Relay",
    "Vault",
    ...Array.from({ length: 16 }, (_, i) => "Studio " + (i + 1)),
    "Harbour",
  ].map((name, i) => ({
    id: "p" + i,
    name,
    visibility: name === "Vault" ? "hidden" : "visible",
  })),
  workers: [
    worker("mara", "Mara", "p0", asking, 4, "question"),
    worker("pip", "Pip", "p0", "testing", 1),
    worker("juno", "Juno", "p1", asking, 130, "approval"),
    worker("ines", "Ines", "p2", asking, 2, "question"),
    // A floor seats 72 to a page. These put Theo on the second one.
    ...Array.from({ length: 72 }, (_, i) =>
      worker("crew" + i, "Crew " + i, "p19", "testing", 1),
    ),
    worker("theo", "Theo", "p19", "blocked", 1),
  ],
  preferences: { privacyMode: false },
};
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.setDefaultTimeout(35000);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
let online = true,
  socket;
await p.route("**/api/state*", (r) =>
  online ? r.fulfill({ json: state }) : r.abort(),
);
await p.route("**/api/workers/*/history*", (r) =>
  r.fulfill({ json: { events: [] } }),
);
await p.routeWebSocket(/\/ws/, (s) => {
  if (!online) return void s.close();
  socket = s;
  publish();
});
const publish = () => socket.send(JSON.stringify({ type: "state", state }));
const summary = p.locator(".waiting summary"),
  rows = p.locator(".waiting button"),
  chosen = p.locator(".roster .chosen"),
  place = p.locator("header small");
const titled = (title) => p.waitForFunction((t) => document.title === t, title);
try {
  await p.clock.install();
  await p.goto(process.env.AGENTS_URL ?? "http://127.0.0.1:5175/");
  await titled("(3) Agents Quarter");
  assert.equal(await summary.textContent(), "3 waiting");

  await summary.focus();
  await p.keyboard.press("Enter");
  assert.deepEqual(await rows.allInnerTexts().then((all) => all.map((t) => t.split(/\s*\n\s*/))), [
    ["Theo", "Blocked · 1 min", "Harbour"],
    ["Mara", "Question · 4 min", "Orchid"],
    ["Juno", "Approval · 2 h", "Relay"],
  ]);
  await p.keyboard.press("Tab");
  publish();
  await p.waitForTimeout(200);
  assert.equal(
    await p.evaluate(() => document.activeElement.dataset.waiting),
    "theo",
    "an update keeps the focused row",
  );
  await p.keyboard.press("Escape");
  assert.equal(await rows.first().isVisible(), false);

  await summary.click();
  await rows.filter({ hasText: "Theo" }).click();
  await chosen.filter({ hasText: "Theo" }).waitFor();
  assert.match(await place.textContent(), /Harbour/);

  await summary.click();
  await p.keyboard.press("Tab");
  await p.keyboard.press("Escape");
  assert.match(
    await place.textContent(),
    /Harbour/,
    "Escape closes the list and stays on the floor",
  );

  const juno = state.workers.find((w) => w.id === "juno");
  await summary.click();
  await rows.filter({ hasText: "Juno" }).focus();
  juno.status = "testing";
  publish();
  await rows.filter({ hasText: "Juno" }).waitFor({ state: "detached" });
  assert.equal(
    await p.evaluate(() => document.activeElement.textContent),
    "2 waiting",
    "focus stays with the list when the focused agent resumes",
  );
  await p.locator("body").evaluate(() => document.activeElement.blur());
  await p.keyboard.press("Escape");
  assert.equal(await rows.first().isVisible(), false);
  assert.match(
    await place.textContent(),
    /Harbour/,
    "Escape closes the list even without focus in it",
  );
  juno.status = asking;
  publish();

  await summary.click();
  await rows.filter({ hasText: "Mara" }).click();
  // A project that sorts first moves every floor while the visitor travels.
  await p.waitForTimeout(300);
  state.projects.unshift({ id: "new", name: "Annex", visibility: "visible" });
  publish();
  await chosen.filter({ hasText: "Mara" }).waitFor();
  assert.match(await place.textContent(), /Orchid/);

  await summary.click();
  await rows.filter({ hasText: "Mara" }).click();
  assert.equal(
    await p.locator("body.sky").count(),
    0,
    "an agent on this floor is reached without leaving it",
  );

  state.preferences.privacyMode = true;
  publish();
  await summary.click();
  await rows.filter({ hasText: "Project" }).first().waitFor();
  assert.doesNotMatch(
    await p.locator(".waiting").innerText(),
    /Mara|Juno|Theo|Orchid|Relay|Harbour|fixture/,
  );
  state.preferences.privacyMode = false;

  await p.setViewportSize({ width: 390, height: 844 });
  publish();
  const box = await p.locator(".waiting > div").boundingBox();
  assert(box.x >= 0 && box.x + box.width <= 390 && box.y >= 0, "fits a phone");

  const theo = rows.filter({ hasText: "Theo" });
  await theo.focus();
  const minutes = async () =>
    Number((await theo.innerText()).match(/Blocked · (\d+) min/)[1]);
  const before = await minutes();
  // No state messages or reconnect events should be needed to advance ages.
  await p.clock.fastForward(60_000);
  assert.equal(await minutes(), before + 1);
  online = false;
  await socket.close();
  const notice = p.locator(".waiting p");
  await notice.waitFor();
  assert.equal(await notice.textContent(), "Disconnected · last snapshot");
  await p.clock.fastForward(60_000);
  await notice.waitFor();
  assert.equal(await minutes(), before + 2);
  assert.equal(await p.evaluate(() => document.activeElement.dataset.waiting), "theo");
  assert.equal(await rows.count(), 3);
  online = true;

  for (const w of state.workers) w.status = "testing";
  await titled("Agents Quarter");
  assert.equal(await summary.isVisible(), false);
  assert.deepEqual(errors, []);
  console.log("waiting list passed");
} finally {
  await b.close();
}
