// Desktop alerts in the built tower. The browser's Notification is replaced by a recorder.
import { chromium } from "playwright";
import assert from "node:assert/strict";

const worker = (id, name, projectId, status, since) => ({
  id,
  name,
  projectId,
  status,
  since,
  provider: "codex",
  type: "employee",
  task: "Synthetic task",
  attention:
    status === "testing"
      ? null
      : { kind: "question", message: "Which fixture?", tool: null },
});
const asking = "waiting for human input";
const before = new Date(Date.now() - 60_000).toISOString();
const state = {
  groups: [],
  events: [],
  projects: ["Orchid", "Relay"].map((name, i) => ({
    id: "p" + i,
    name,
    visibility: "visible",
  })),
  workers: [
    worker("mara", "Mara", "p0", asking, before),
    worker("juno", "Juno", "p1", "testing", before),
  ],
  preferences: { privacyMode: false },
};
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const context = await b.newContext({
  viewport: { width: 1280, height: 720 },
});
const p = await context.newPage();
p.setDefaultTimeout(35000);
await p.addInitScript(() => {
  window.sent = [];
  window.answer = "denied";
  let permission = localStorage.getItem("test.permission") ?? "default";
  window.Notification = class {
    static get permission() {
      return permission;
    }
    static async requestPermission() {
      localStorage.setItem("test.permission", window.answer);
      return (permission = window.answer);
    }
    constructor(title, options) {
      window.sent.push({ title, body: options.body, click: () => this.onclick() });
    }
    close() {}
  };
  let hidden = sessionStorage.getItem("test.hidden") === "true";
  Object.defineProperty(document, "hidden", { get: () => hidden });
  window.setHidden = (value) => (hidden = value);
});
await p.route("**/api/state*", (r) => r.fulfill({ json: state }));
await p.route("**/api/workers/*/history*", (r) =>
  r.fulfill({ json: { events: [] } }),
);
let socket;
await p.routeWebSocket(/\/ws/, (s) => {
  socket = s;
});
const publish = async () => {
  socket.send(JSON.stringify({ type: "state", state }));
  await p.waitForTimeout(150);
};
const sent = () => p.evaluate(() => window.sent.map((n) => [n.title, n.body]));
const juno = state.workers[1];
const wait = async () => {
  Object.assign(
    juno,
    worker("juno", "Juno", "p1", asking, new Date().toISOString()),
  );
  await publish();
};
const alerts = (name) => p.getByRole("button", { name, exact: true });
try {
  juno.status = state.workers[0].status = "testing";
  await p.goto(process.env.AGENTS_URL ?? "http://127.0.0.1:5175/");
  await alerts("Alerts off").waitFor();
  await p.evaluate(() => window.setHidden(true));
  await wait();
  assert.deepEqual(await sent(), [], "nothing is sent while alerts are off");

  await alerts("Alerts off").click();
  await alerts("Alerts blocked").waitFor();
  await p.evaluate(() => (window.answer = "granted"));
  await alerts("Alerts blocked").click();
  await alerts("Alerts on").waitFor();

  await p.evaluate(() => sessionStorage.setItem("test.hidden", "true"));
  await p.reload();
  await alerts("Alerts on").waitFor();
  await publish();
  assert.deepEqual(await sent(), [], "waits from before the page opened");

  await p.evaluate(() => window.setHidden(false));
  await wait();
  assert.deepEqual(await sent(), [], "nothing is sent while visible");
  await p.evaluate(() => window.setHidden(true));
  await publish();
  assert.deepEqual(await sent(), [], "a wait already seen stays quiet");
  await wait();
  await publish();
  assert.deepEqual(await sent(), [["Juno needs you", "Question · Relay"]]);

  state.preferences.privacyMode = true;
  await wait();
  assert.deepEqual((await sent())[1], [
    "Agent 1 needs you",
    "Question · Project 2",
  ]);
  state.preferences.privacyMode = false;

  const other = await context.newPage();
  await other.route("**/*", (r) => r.fulfill({ body: "", contentType: "text/html" }));
  await other.goto(p.url());
  await other.evaluate(() => localStorage.setItem("tower.alerts", "false"));
  await alerts("Alerts off").waitFor();
  await wait();
  assert.equal((await sent()).length, 2, "turning off reaches other tabs");
  await other.close();

  await p.evaluate(() => {
    window.setHidden(false);
    window.focus = () => (window.focused = true);
    window.sent[0].click();
  });
  await p.locator(".roster .chosen", { hasText: "Juno" }).waitFor();
  assert.match(await p.locator("header small").textContent(), /Relay/);
  assert.equal(await p.evaluate(() => window.focused), true);
  console.log("alerts passed");
} finally {
  await b.close();
}
