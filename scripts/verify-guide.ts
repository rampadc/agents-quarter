import assert from "node:assert/strict";
import { providerConfigSchema, type Completion, type ModelRequest } from "../server/guide-provider";
import { shiftEvent } from "../tests/fixtures/late-shift";
import { openOffice } from "./support/office";

const sent: ModelRequest[] = [];
let reply: (signal: AbortSignal) => Promise<Completion> = async () => ({ text: "A is waiting for a reply [1].", outputTokens: 30, truncated: false });
const config = providerConfigSchema.parse({
  version: 1, url: "http://127.0.0.1:9/v1/chat/completions",
  models: [{ id: "small", contextTokens: 8000, efforts: ["low", "medium"] }, { id: "large", contextTokens: 32000, efforts: ["high"] }],
  presets: { quick: { model: "small", effort: "low" }, standard: { model: "small", effort: "medium" }, deep: { model: "large", effort: "high" } },
});
const { page, store, openPage, startShift, pressInRoom, room, check, checkQuiet, close } = await openOffice("guide", {
  config, complete: (request, signal) => { sent.push(request); return reply(signal); },
});
const dialog = page.locator("dialog.guide");
const chip = page.locator(".guide-chip");
const go = async (project: string | null) => {
  await page.evaluate((id) => { const client = (window as any).__quarterClient; return id ? client.enterProject(id) : client.enterLobby(); }, project);
  await page.waitForTimeout(150);
};
const open = async () => { await pressInRoom("g"); await dialog.waitFor(); };
const shut = async () => { await page.keyboard.press("Escape"); await dialog.waitFor({ state: "detached" }); };
const setMode = async (floor: string, mode: string) => {
  await go(floor);
  await open();
  await dialog.getByText(/^Settings for/).click();
  await dialog.getByLabel("This floor does").selectOption(mode);
  await shut();
};
const question = () => dialog.getByLabel(/^Your question/);

try {
  startShift();
  await openPage();
  await check("The guide exists only with Tower view", async () => {
    assert.equal(await chip.count(), 0);
    await page.evaluate(() => (window as any).__quarterClient.setTowerEnabled(true));
    await chip.waitFor();
  });
  await check("One companion changes role by floor and never asks a model for it", async () => {
    await setMode("relay", "incident");
    await setMode("atlas", "architecture");
    const seen: string[] = [];
    for (const floor of ["orchid", "atlas", "relay", null]) {
      await go(floor);
      seen.push((await chip.innerText()).replace(/\s+/g, " "));
    }
    assert.deepEqual(seen, ["Pair reviewer · Standard", "Design reviewer · Deep", "Incident scribe · Deep", "Concierge · Quick"].map((role) => `Juno, your companion ${role}`));
    assert.equal(sent.length, 0);
  });
  await check("The three questions are answered from the records, with evidence", async () => {
    await open();
    await dialog.getByRole("button", { name: "Who needs me?" }).click();
    assert.match(await dialog.locator(".guide-answer").innerText(), /1 worker waiting for you in the building[^]*A · 02 Orchid[^]*Which fixture should be retained\?/);
    await dialog.getByRole("button", { name: "Who worked together?" }).click();
    await dialog.getByText(/and .* · 2 times/).waitFor();
    await dialog.getByRole("button", { name: "What changed?" }).click();
    await dialog.getByText(/5 changes in the last 24 hours/).waitFor();
    await dialog.getByRole("button", { name: "Evidence" }).first().click();
    await page.locator(".worker-journal").waitFor();
    assert.equal(await dialog.count(), 0);
    await page.evaluate(() => (window as any).__quarter.events.emit("room-control", "menu-close"));
    await go("relay");
    await open();
    await dialog.getByRole("button", { name: "Who worked together?" }).click();
    await dialog.getByText("No exchanges are recorded on Relay.").waitFor();
    await dialog.getByRole("button", { name: "Who needs me?" }).click();
    assert.match(await dialog.locator(".guide-answer").innerText(), /Nobody is waiting for you on Relay\.\s+1 more on other floors/);
    await shut();
    assert.equal(sent.length, 0);
  });
  await check("A model is asked only after permission and a press, and shows what it used", async () => {
    await go("orchid");
    await open();
    assert.match(await dialog.innerText(), /small, medium effort, up to 768 tokens/);
    assert.equal(await question().count(), 0);
    await dialog.getByLabel("Let the model read Orchid").click();
    await question().waitFor();
    await question().fill("Who is stuck?");
    await dialog.getByText("See what is sent with it").click();
    await dialog.getByText(/waiting for a reply: Which fixture/).waitFor();
    assert.equal(sent.length, 0);
    await dialog.getByRole("button", { name: "Ask with Standard" }).click();
    await dialog.getByText("A is waiting for a reply [1].").waitFor();
    assert.match(await dialog.locator(".guide-reply").innerText(), /Written by small, medium effort/);
    assert.deepEqual(sent.map(({ model, effort, maxOutputTokens }) => [model, effort, maxOutputTokens]), [["small", "medium", 768]]);
    await page.screenshot({ path: "screenshots/guide-1440x900.png" });
    await shut();
  });
  await check("Asking the same question again keeps an answer on screen", async () => {
    await go("orchid");
    await open();
    for (const [name, expected] of [["What changed?", /4 changes in the last 24 hours/], ["Who worked together?", /and .* · 2 times/]] as const) {
      const button = dialog.getByRole("button", { name });
      await button.click();
      await dialog.getByText(expected).waitFor();
      let reads = 0;
      const count = (request: { url(): string }) => { if (/guide\/(changed|together)/.test(request.url())) reads++; };
      page.on("request", count);
      await button.click();
      assert.match(await dialog.locator(".guide-answer").innerText(), expected);
      await page.waitForTimeout(400);
      page.off("request", count);
      assert.ok(reads > 0, "the second press read nothing");
      assert.match(await dialog.locator(".guide-answer").innerText(), expected);
    }
    await shut();
  });
  await check("Taking access away clears the answer, the records and the draft, and stops a waiting question", async () => {
    const access = dialog.getByLabel("Let the model read Orchid");
    const normal = reply;
    await go("orchid");
    await open();
    await question().fill("Who is stuck?");
    await dialog.getByText("See what is sent with it").click();
    await dialog.getByText(/waiting for a reply: Which fixture/).waitFor();
    await dialog.getByRole("button", { name: "Ask with Standard" }).click();
    await dialog.locator(".guide-reply").waitFor();
    await access.click();
    await question().waitFor({ state: "detached" });
    assert.doesNotMatch(await dialog.locator(".guide-model").innerText(), /waiting for a reply|Written by|Which fixture/);
    await access.click();
    await question().waitFor();
    assert.equal(await question().inputValue(), "");
    assert.equal(await dialog.locator(".guide-reply").count(), 0);

    let release!: (late: Completion) => void;
    let stopped = false;
    reply = (signal) => new Promise((done) => { release = done; signal.addEventListener("abort", () => { stopped = true; }); });
    await question().fill("Slow question");
    await dialog.getByRole("button", { name: "Ask with Standard" }).click();
    await page.waitForTimeout(200);
    await access.click();
    await question().waitFor({ state: "detached" });
    await access.click();
    await question().waitFor();
    release({ text: "WITHDRAWN ANSWER", outputTokens: 5, truncated: false });
    await page.waitForTimeout(400);
    assert.equal(stopped, true);
    assert.doesNotMatch(await dialog.innerText(), /WITHDRAWN|Slow question|cancelled/);
    reply = normal;
    await question().fill("Who is stuck?");
    await dialog.getByRole("button", { name: "Ask with Standard" }).click();
    await dialog.getByText("A is waiting for a reply [1].").waitFor();
    sent.length = 1;
    await shut();
  });
  await check("A failed question says so, and closing returns you to where you were", async () => {
    await page.route("**/api/guide/ask", (route) => route.fulfill({ body: "not an answer" }));
    await open();
    await question().fill("Will this fail?");
    await dialog.getByRole("button", { name: "Ask with Standard" }).click();
    await dialog.getByRole("alert").waitFor();
    await page.waitForTimeout(300);
    assert.equal(await dialog.getByRole("alert").count(), 1);
    await page.unroute("**/api/guide/ask");
    await shut();
    await chip.focus();
    await page.keyboard.press("Enter");
    await dialog.waitFor();
    await shut();
    assert.ok(await chip.evaluate((element) => element === document.activeElement));
    await chip.click();
    await shut();
    assert.ok(await chip.evaluate((element) => element !== document.activeElement), "the walking keys would not work");
  });
  await check("An answer that is late for one floor never appears on another", async () => {
    let release!: (late: Completion) => void;
    let stopped = false;
    reply = (signal) => new Promise((done) => { release = done; signal.addEventListener("abort", () => { stopped = true; }); });
    await open();
    await question().fill("Slow question");
    await dialog.getByRole("button", { name: "Ask with Standard" }).click();
    await page.waitForTimeout(200);
    assert.equal(sent.length, 2);
    await shut();
    await go("atlas");
    await open();
    release({ text: "LATE ORCHID ANSWER", outputTokens: 5, truncated: false });
    await page.waitForTimeout(400);
    assert.equal(stopped, true);
    assert.doesNotMatch(await dialog.innerText(), /LATE ORCHID|Slow question|Which fixture/);
    await shut();
  });
  await check("Hiding the floor clears an open guide at once", async () => {
    await go("orchid");
    await open();
    await dialog.getByRole("button", { name: "Who needs me?" }).click();
    await page.evaluate(() => (window as any).__quarterClient.mutate("projects/visibility", { ids: ["orchid"], visibility: "hidden" }, "PATCH"));
    await page.waitForTimeout(300);
    assert.doesNotMatch(await dialog.innerText(), /Orchid|fixture/);
    await shut();
    await page.evaluate(() => (window as any).__quarterClient.mutate("projects/visibility", { ids: ["orchid"], visibility: "visible" }, "PATCH"));
  });
  await check("Name, clothes and floor roles survive a restart, and typing never moves you", async () => {
    await go("relay");
    await open();
    await dialog.getByText(/^Settings for/).click();
    const before = (await room()).visitors.visitor;
    await dialog.getByLabel("Name").fill("");
    await page.keyboard.type("Wasd");
    await dialog.getByLabel("Clothes").selectOption("Amber");
    assert.deepEqual((await room()).visitors.visitor, before);
    await shut();
    await openPage();
    await go("relay");
    assert.match(await chip.innerText(), /Wasd, your companion\s+Incident scribe · Deep/);
  });
  await check("New work is counted since you last asked", async () => {
    await go(null);
    store.insertEvents([shiftEvent("g1", "02:13", "C", "task.completed", { payload: { message: "Build repaired" } })], "2030-01-01T00:00:00.000Z");
    await openPage();
    await go(null);
    await open();
    await dialog.getByRole("button", { name: "What changed?" }).click();
    await dialog.getByText(/^1 change since you last asked here/).waitFor();
    await dialog.getByText("Build repaired").waitFor();
    await shut();
  });
  await check("The guide fits a phone", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open();
    const overflow = await dialog.evaluate((element) => element.scrollWidth - element.clientWidth);
    assert.ok(overflow <= 0, `${overflow}px too wide`);
    await page.screenshot({ path: "screenshots/guide-390x844.png" });
    await shut();
    await page.setViewportSize({ width: 1440, height: 900 });
  });
  await check("No browser errors and no outside requests", checkQuiet);
} finally {
  await close();
}
