import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { eventSchema, projectSchema, stableId, type Event } from "../server/domain";
import { providerConfigSchema } from "../server/guide-provider";
import { clockAt, shiftEvent } from "../tests/fixtures/late-shift";
import { openOffice } from "./support/office";

const asked: string[] = [];
const config = providerConfigSchema.parse({
  version: 1, url: "http://127.0.0.1:9/v1/chat/completions", models: [{ id: "small", contextTokens: 8000 }],
  presets: { quick: { model: "small" }, standard: { model: "small" }, deep: { model: "small" } },
});
const { page, store, dataDirectory, room, pressInRoom, openPage, startShift, check, checkQuiet, close } = await openOffice("resilience", {
  config, complete: async ({ prompt, system }) => { asked.push(system + prompt); return { text: "Fine.", outputTokens: 1, truncated: false }; },
});
const heard: string[] = [];
page.on("websocket", (socket) => socket.on("framereceived", ({ payload }) => heard.push(String(payload))));
const crowdEvent = (name: string, id: string, type: Event["type"], extra: object = {}) => eventSchema.parse({
  id, type, version: 1, provider: "codex", instanceId: "crowd", sessionId: name, projectId: "crowd", provenance: "observed", turnId: "t",
  occurredAt: new Date(clockAt("02:13")).toISOString(), payload: { name, task: "Synthetic load" }, ...extra,
});
const refresh = async (wait = 300) => { await page.evaluate(() => (window as any).__quarterClient.refresh()); await page.waitForTimeout(wait); };
const enter = async (id: string, wait = 300) => { await page.evaluate((id) => (window as any).__quarterClient.enterProject(id), id); await page.waitForTimeout(wait); };
const control = (command: string) => page.evaluate((command) => (window as any).__quarter.events.emit("room-control", command), command);
const mutate = (path: string, body: unknown) => page.evaluate(([path, body]) => (window as any).__quarterClient.mutate(path, body, "PATCH"), [path, body] as const);
/** Proves the keys still move you, whatever just happened. */
async function canWalk() {
  const before = (await room()).visitors.visitor;
  for (const key of ["d", "s", "a", "w"]) {
    await page.keyboard.down(key);
    await page.waitForTimeout(350);
    await page.keyboard.up(key);
    const { visitor } = (await room()).visitors;
    if (Math.hypot(visitor.x - before.x, visitor.y - before.y) > 0.3) return true;
  }
  return false;
}
const setOff = () => page.evaluate(() => (window as any).__quarter.scene.getScene("office").visitors.walkToWorker((window as any).__quarter.scene.getScene("office").workers.at(-1).id));

try {
  startShift();
  store.saveProject(projectSchema.parse({ id: "crowd", name: "Crowd", order: 9, groupId: "quarter" }));
  const names = Array.from({ length: 17 }, (_, index) => (index < 12 ? `Solo ${index}` : `Family ${index - 12}`));
  store.insertEvents(names.map((name, index) => crowdEvent(name, `crowd${index}`, "task.started", index > 12 ? { parentAgentId: "Family 0" } : {})));
  await page.addInitScript(() => localStorage.setItem("quarter-tower-view", "on"));
  await openPage();
  await check("Worker 17 and a family of five are each seated once, and you can walk on every page", async () => {
    await enter("crowd", 3500);
    // Unrelated workers do not share an island, so 17 people need more than two pages.
    const { pageCount } = await room();
    assert.ok(pageCount > 1);
    const seated: string[] = [];
    for (let index = 0; index < pageCount; index++) {
      const { roomPage, workers } = await room();
      assert.equal(roomPage, index);
      seated.push(...workers.map(({ id }: { id: string }) => id));
      assert.ok(await canWalk());
      if (index < pageCount - 1) await control("page-next");
      await page.waitForTimeout(400);
    }
    const family = seated.filter((id) => names.slice(12).some((name) => stableId("codex", "crowd", name) === id));
    assert.equal(family.length, 5);
    assert.equal(new Set(seated).size, 17);
    assert.equal(seated.length, 17);
  });
  await check("Changing page during a walk leaves nobody stuck", async () => {
    const { roomPage } = await room();
    await setOff();
    await page.waitForTimeout(150);
    await control("page-prev");
    await page.waitForTimeout(300);
    assert.equal((await room()).roomPage, roomPage - 1);
    assert.ok(await canWalk());
    assert.equal(await page.locator(".worker-journal").count(), 0);
  });
  await check("A floor hidden mid-walk empties at once and leaves you able to move", async () => {
    await setOff();
    await page.waitForTimeout(150);
    await mutate("projects/visibility", { ids: ["crowd"], visibility: "hidden" });
    await page.waitForTimeout(600);
    assert.doesNotMatch(JSON.stringify(await room()), /Crowd|Synthetic load/);
    assert.ok(await canWalk());
  });
  await check("Sending your companion off while the lift moves does not lose either of you", async () => {
    await enter("orchid", 0);
    await page.keyboard.press("c");
    await enter("relay", 600);
    assert.equal((await room()).visitors.following, false);
    assert.ok(await canWalk());
    await pressInRoom("c");
    assert.equal((await room()).visitors.following, true);
  });
  await check("Pause freezes animation only", async () => {
    await enter("orchid", 1500);
    await control("pause");
    await page.waitForTimeout(100);
    const { elapsed, paused } = await room();
    assert.equal(paused, true);
    store.insertEvents([shiftEvent("answered", "02:13", "A", "approval.resolved", { turnId: "a2" })]);
    await refresh();
    const after = await room();
    assert.equal(after.elapsed, elapsed);
    assert.equal(after.workers.find(({ id }: { id: string }) => id === stableId("codex", "fixture", "A")).notice, null);
    assert.ok(await canWalk());
    await control("pause");
  });
  await check("A lost connection puts the lamps out and a new one lights them again", async () => {
    store.insertEvents([shiftEvent("again", "02:13", "A", "task.started", { turnId: "a3", payload: { task: "Check fixture" } })]);
    await refresh();
    assert.equal((await room()).atmosphere.lamps.length, 1);
    await page.evaluate(() => (window as any).__quarterClient.socket.close());
    await page.waitForFunction(() => !(window as any).__quarter.scene.getScene("office").snapshot().atmosphere.lamps.length);
    await page.waitForFunction(() => (window as any).__quarter.scene.getScene("office").snapshot().atmosphere.lamps.length === 1);
  });
  await check("Hiding a floor takes its desks, lamps and names with it", async () => {
    await mutate("projects/visibility", { ids: ["orchid"], visibility: "hidden" });
    await page.waitForTimeout(500);
    const seen = JSON.stringify([await room(), await page.evaluate(() => {
      const { workers, events } = (window as any).__quarterClient.getSnapshot().state;
      return { workers, events };
    })]);
    // Settings still lists the floor by name, so that it can be shown again.
    assert.doesNotMatch(seen, /Orchid|Check fixture|Parser fixture/);
    assert.ok(!(await page.locator("body").innerText()).includes("Orchid"));
    await mutate("projects/visibility", { ids: ["orchid"], visibility: "visible" });
  });
  await check("Planted secrets reach neither the database, the socket, the page nor the model", async () => {
    const planted = ["sk-proj-plantedplanted1", "ghp_plantedplantedplanted2", "plantedpassword3", "plantedrawoutput4", "plantedinstructions5"];
    const raw = { ...shiftEvent("planted", "02:13", "C", "task.completed"), toolOutput: planted[3], payload: {
      name: "C", message: `Done with ${planted[0]} and ${planted[1]} password=${planted[2]}`, tool_response: planted[3], instructions: planted[4],
    } };
    const parsed = eventSchema.safeParse(raw);
    if (parsed.success) store.insertEvents([parsed.data]);
    store.insertEvents([shiftEvent("planted2", "02:13", "C", "task.completed", { turnId: "c9", payload: { message: `Done with ${planted[0]} and ${planted[1]} password=${planted[2]}` } })]);
    await refresh();
    await enter("relay");
    await mutate("guide/grants", { scope: "relay", allowed: true });
    await pressInRoom("g");
    await page.locator("dialog.guide").getByLabel(/^Your question/).fill(`Is password=${planted[2]} safe?`);
    await page.locator("dialog.guide").getByRole("button", { name: /^Ask with/ }).click();
    await page.locator(".guide-reply").getByText("Fine.").waitFor();
    await page.getByLabel(/^Your question/).fill("");
    assert.equal(asked.length, 1);
    assert.match(asked[0], /\[redacted\]/);
    const files = readdirSync(dataDirectory).filter((name) => /sqlite|\.db/.test(name));
    assert.ok(files.length && heard.length);
    const places = {
      database: files.map((name) => readFileSync(join(dataDirectory, name), "latin1")).join(),
      socket: heard.join(), page: await page.content(), model: asked.join(),
    };
    for (const [place, text] of Object.entries(places)) for (const value of planted) assert.ok(!text.includes(value), `${value} in ${place}`);
  });
  await check("No browser errors and no outside requests", checkQuiet);
} finally {
  await close();
}
