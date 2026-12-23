import assert from "node:assert/strict";
import { mock } from "node:test";
import { clockAt, shiftEvent } from "../tests/fixtures/late-shift";
import { openOffice } from "./support/office";

const { page, store, openPage, startShift, check, checkQuiet, close } = await openOffice("desk");
const dialog = page.locator(".worker-journal");
const worker = (name: string) => store.office().workers.find((entry) => entry.name === name)!;
const text = () => dialog.innerText();
const setTime = async (time: string) => {
  mock.timers.setTime(clockAt(time));
  await page.clock.setFixedTime(clockAt(time));
};
const refresh = () => page.evaluate(() => (window as any).__quarterClient.loadConfig());
const setPrivacy = (privacyMode: boolean) =>
  page.evaluate((privacyMode) => (window as any).__quarterClient.mutate("preferences", { privacyMode }, "PATCH"), privacyMode);
async function inspect(name: string) {
  await page.evaluate((id) => (window as any).__quarter.events.emit("room-control", `inspect:${id}`), worker(name).id);
  await dialog.getByRole("heading", { name, exact: true }).waitFor();
  await page.waitForFunction(() => !document.querySelector(".worker-journal")?.textContent?.includes("Loading history"));
}
const leave = () => page.evaluate(() => (window as any).__quarter.events.emit("room-control", "menu-close"));

try {
  startShift();
  await openPage();
  await check("A's desk shows the question, the age of the facts and what nobody reported", async () => {
    await inspect("A");
    const shown = await text();
    assert.match(shown, /\? Awaiting action\s+Which fixture should be retained\?/);
    assert.match(shown, /First visit to this desk/);
    assert.match(shown, /1 minute ago/);
    assert.match(shown, /Not reported\s+[^\n]*Model, Reasoning, Progress/);
    assert.doesNotMatch(shown, /0%|\bnull\b|undefined/);
    await page.screenshot({ path: "screenshots/desk-1440x900.png" });
  });
  await check("Family links go both ways", async () => {
    await dialog.getByRole("button", { name: /^B ·/ }).click();
    await dialog.getByRole("heading", { name: "B", exact: true }).waitFor();
    await dialog.getByRole("button", { name: "Parent · A" }).click();
    await dialog.getByRole("heading", { name: "A", exact: true }).waitFor();
  });
  await check("A and B worked together twice, with the event behind each, from either desk", async () => {
    for (const [name, other] of [["A", "B"], ["B", "A"]]) {
      await inspect(name);
      const pair = dialog.locator(".desk-pair");
      assert.equal(await pair.count(), 1);
      assert.equal((await pair.locator("summary").innerText()).trim(), `Worked together 2 times · ${other}`);
      await pair.locator("summary").focus();
      await page.keyboard.press("Enter");
      assert.deepEqual(await pair.locator("li b").allInnerTexts(), ["B sent a message to A", "A delegated work to B"]);
      assert.deepEqual(await pair.locator("li small").allInnerTexts(), ["Observed · event 05", "Observed · event 02"]);
      await refresh();
      assert.ok(await pair.getByRole("button", { name: `Open ${other}` }).isVisible(), "a refresh keeps the list open");
    }
    await inspect("C");
    assert.equal(await dialog.locator(".desk-pair").count(), 0);
    await inspect("B");
  });
  await check("Opening A and B twice marks nothing as read", async () => {
    for (const name of ["A", "B", "A", "B"]) await inspect(name);
    assert.equal(worker("B").completion?.unread, true);
    assert.equal(worker("A").status, "waiting for human input");
  });
  await check("A second visit says nothing is new, and a new turn is marked as it arrives", async () => {
    await leave();
    await inspect("A");
    assert.match(await text(), /Nothing new since/);
    await leave();
    await setTime("02:15");
    store.insertEvents([
      shiftEvent("10", "02:14", "A", "task.started", { payload: { task: "New turn" } }),
    ]);
    await refresh();
    await inspect("A");
    assert.match(await text(), /1 new event since/);
    assert.doesNotMatch(await text(), /Awaiting action/);
    assert.equal(await dialog.locator(".desk-new").count(), 1);
    store.insertEvents([shiftEvent("11", "02:15", "A", "task.completed", { payload: { message: "Fixture checked" } })]);
    await refresh();
    await dialog.getByText("2 new events").waitFor();
    assert.equal(worker("A").completion?.unread, true);
  });
  await check("C's update waits for you to dismiss it", async () => {
    store.insertEvents([shiftEvent("c-done", "02:15", "C", "task.completed", { payload: { message: "Build fixed" } })]);
    await refresh();
    await inspect("C");
    await page.waitForTimeout(300);
    assert.equal(worker("C").completion?.unread, true);
    assert.doesNotMatch(await text(), /Codex/);
    await dialog.getByRole("button", { name: "Dismiss update" }).click();
    await dialog.getByRole("button", { name: "Dismiss update" }).waitFor({ state: "detached" });
    assert.equal(worker("C").completion?.unread, false);
    assert.equal(worker("B").completion?.unread, true);
  });
  await check("A long history loads page by page and keeps its place until you reach the last visit", async () => {
    await inspect("D");
    await leave();
    await setTime("02:20");
    store.insertEvents(Array.from({ length: 100 }, (_, i) => shiftEvent(`d-${i}`, "02:16", "D", "tool.started", { payload: { tool: "read" } })));
    store.insertEvents(Array.from({ length: 30 }, (_, i) => shiftEvent(`d2-${i}`, "02:17", "D", "tool.started", { payload: { tool: "read" } })));
    await refresh();
    await inspect("D");
    assert.match(await text(), /130 new events/);
    assert.match(await text(), /further back/);
    await leave();
    await inspect("D");
    assert.match(await text(), /130 new events[^]*further back/, "an unfinished visit must not move the mark");
    await dialog.getByRole("button", { name: "Load older events" }).click();
    await dialog.getByText("further back").waitFor({ state: "detached" });
    assert.equal(await dialog.locator(".desk-new").count(), 130);
    assert.equal(await dialog.getByRole("button", { name: "Load older events" }).count(), 0);
    await leave();
    await inspect("D");
    assert.match(await text(), /Nothing new since/);
  });
  await check("Privacy mode conceals the words but keeps the state", async () => {
    await inspect("A");
    await setPrivacy(true);
    await dialog.getByText("by privacy mode").waitFor();
    await page.waitForTimeout(300);
    assert.doesNotMatch(await text(), /New turn|Fixture|fixture/);
    await setPrivacy(false);
  });
  await check("A lost source is an overlay on the last known facts, not an ending", async () => {
    store.insertEvents([shiftEvent("lost", "02:18", "D", "provider.disconnected")]);
    await refresh();
    await inspect("D");
    await dialog.getByText("Codex is disconnected.").waitFor();
    assert.match(await text(), /Task\s+Review data flow/);
    store.insertEvents([shiftEvent("found", "02:19", "D", "provider.reconnected")]);
    await refresh();
    await dialog.getByText("Codex is disconnected.").waitFor({ state: "detached" });
  });
  await check("A worker filtered out of the office can still be dismissed", async () => {
    await page.evaluate(() => (window as any).__quarterClient.mutate("preferences", { hideCompleted: true }, "PATCH"));
    await page.evaluate((id) => (window as any).__quarter.events.emit("room-control", `inspect:${id}`),
      store.office(undefined, undefined, true).workers.find(({ name }) => name === "B")!.id);
    await dialog.getByText("not in the current office view").waitFor();
    await dialog.getByRole("button", { name: "Dismiss subagent update" }).click();
    await dialog.getByRole("button", { name: "Dismiss subagent update" }).waitFor({ state: "detached" });
    await page.evaluate(() => (window as any).__quarterClient.mutate("preferences", { hideCompleted: false }, "PATCH"));
  });
  await check("The desk fits a phone", async () => {
    await inspect("C");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const wide = await dialog.evaluate((node) => node.scrollWidth - node.clientWidth);
    assert.ok(wide <= 1, `${wide}px too wide`);
    await page.screenshot({ path: "screenshots/desk-390x844.png" });
  });
  await check("Expired events leave an open desk, however far back it was read", async () => {
    await inspect("C");
    await leave();
    await setTime("02:40");
    const insert = (name: string, count: number, time: string) =>
      store.insertEvents(Array.from({ length: count }, (_, i) => shiftEvent(`${name}-${i}`, time, "C", "tool.started", { payload: { tool: "read" } })));
    insert("old", 20, "02:37");
    insert("kept", 210, "02:39");
    await refresh();
    await inspect("C");
    assert.match(await text(), /230 new events/);
    const older = dialog.getByRole("button", { name: "Load older events" });
    for (const shown of [200, 230]) {
      await older.click();
      await page.waitForFunction((count) => document.querySelectorAll(".desk-new").length === count, shown);
    }
    assert.equal(await older.count(), 0);
    store.prune(0, clockAt("02:38"));
    await refresh();
    await page.waitForFunction(() => document.querySelectorAll(".desk-new").length === 210);
    assert.match(await text(), /210 new events/);
    assert.equal(await older.count(), 0);
    await leave();
  });
  await check("No browser errors and no outside requests", checkQuiet);
  // Last, because the refused history request is itself logged as a browser error.
  await check("Hiding the project clears an open desk", async () => {
    await inspect("A");
    const project = store.office().projects.find(({ id }) => id === "orchid")!;
    store.saveProject({ ...project, visibility: "hidden" });
    await refresh();
    await dialog.getByText("Worker not found.").waitFor();
    assert.doesNotMatch(await text(), /Fixture|New turn|Orchid/);
  });
} finally {
  await close();
}
