import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 1140, height: 810 } });
const projects = Array.from({ length: 16 }, (_, i) => ({
  id: String(i),
  name: "Office " + i,
  visibility: "visible",
  groupId: "group",
  paths: [],
  rules: [],
  repositoryRoots: [],
}));
const state = {
  groups: [{ id: "group", name: "Team", kind: "organization" }],
  projects,
  models: [],
  preferences: { privacyMode: false },
  events: [],
  workers: [],
  integrations: [],
};
const errors = [];
p.on("pageerror", (e) => {
  console.log(e.message);
  errors.push(e.message);
});
await p.routeWebSocket(/\/ws/, () => {});
await p.route("**/api/**", async (r) => {
  if (r.request().url().includes("projects/visibility")) {
    const { ids, visibility } = r.request().postDataJSON();
    assert.deepEqual(ids, ["1", "2"]);
    projects
      .filter((x) => ids.includes(x.id))
      .forEach((x) => (x.visibility = visibility));
  }
  await r.fulfill({ json: state });
});
try {
  await p.goto(process.env.AGENTS_URL ?? "http://127.0.0.1:5175/");
  const click = async (name) =>
    p.getByRole("button", { name, exact: true }).click();
  await p.locator(".directory button:visible").first().waitFor();
  assert.equal(await p.locator(".directory button:visible").count(), 21);
  await click("Settings");
  await click("Projects & inbox");
  const field = p.getByLabel("Project name regex");
  await field.fill("[");
  await p.getByText("Invalid regular expression").waitFor();
  await field.fill("^office [12]$");
  await click("Hide matches");
  await p.waitForFunction(
    () =>
      document.querySelectorAll(".directory button:not([hidden])").length ===
      19,
  );
  await click("Show matches");
  await p.waitForFunction(
    () =>
      document.querySelectorAll(".directory button:not([hidden])").length ===
      21,
  );
  await p.keyboard.press("Escape");
  await click("Sound off");
  for (const name of [
    "Observatory",
    "Lobby & gallery",
    "Coffee hall",
    "Conference centre",
    "Staff lounge",
  ]) {
    await p.locator(".directory button", { hasText: name }).click();
    await p.locator("body:not(.sky) > header").waitFor();
    console.log(await p.locator("body > header small").textContent());
    if (process.env.TOWER_CAPTURE)
      await p.screenshot({ path: "test-results/tower/" + name.split(" ")[0] + ".jpg" });
    await p.keyboard.press("Escape");
    await p.locator(".directory button:visible").first().waitFor();
  }
  assert.deepEqual(errors, []);
  console.log("passed");
} finally {
  await b.close();
}
