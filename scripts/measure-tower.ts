import { cpus, totalmem } from "node:os";
import { eventSchema, projectSchema } from "../server/domain";
import { clockAt } from "../tests/fixtures/late-shift";
import { openOffice } from "./support/office";

const floors = 60;
const workersOnFirst = 16;
const trips = 30;
const { page, store, openPage, startShift, room, close } = await openOffice("scale");
const start = (project: string, index: number, time: string) => eventSchema.parse({
  id: `${project}-${index}-${time}`, type: "task.started", version: 1, provider: "codex", instanceId: "scale", sessionId: `${project}-${index}`,
  projectId: project, provenance: "observed", turnId: "t", occurredAt: new Date(clockAt(time)).toISOString(),
  payload: { name: `Worker ${index + 1}`, task: "Synthetic load" },
});
const floorIds = Array.from({ length: floors }, (_, index) => `floor-${index}`);

startShift();
for (const [index, id] of floorIds.entries()) store.saveProject(projectSchema.parse({ id, name: `Floor ${index + 1}`, order: index + 10, groupId: "quarter" }));
store.insertEvents(floorIds.flatMap((id, floor) => Array.from({ length: floor ? 3 : workersOnFirst }, (_, index) => start(id, index, "02:12"))));
await page.addInitScript(() => { localStorage.setItem("quarter-tower-view", "on"); localStorage.setItem("quarter-light", "night"); });
// tsx wraps named functions in a helper that the page does not have.
await page.addInitScript("window.__name = (value) => value");
await openPage();
const devtools = await page.context().newCDPSession(page);
await devtools.send("Performance.enable");

const enter = async (id: string, wait: number) => {
  await page.evaluate((id) => (window as any).__quarterClient.enterProject(id), id);
  await page.waitForTimeout(wait);
};
const held = async () => {
  await devtools.send("HeapProfiler.collectGarbage");
  const { metrics } = await devtools.send("Performance.getMetrics");
  const metric = (name: string) => metrics.find((entry) => entry.name === name)!.value;
  const objects = await page.evaluate(() => {
    const scene = (window as any).__quarter.scene.getScene("office");
    return { sceneObjects: scene.children.length, textures: Object.keys(scene.textures.list).length };
  });
  return { heapMB: +(metric("JSHeapUsedSize") / 1048576).toFixed(1), domNodes: metric("Nodes"), listeners: metric("JSEventListeners"), ...objects };
};
const frames = (seconds: number) => page.evaluate((length) => new Promise<number[]>((done) => {
  const gaps: number[] = [];
  let last = 0;
  let first = 0;
  const tick = (now: number) => {
    if (last) gaps.push(now - last);
    first ||= now;
    last = now;
    if (now - first < length) requestAnimationFrame(tick);
    else done(gaps);
  };
  requestAnimationFrame(tick);
}), seconds * 1000);
const describe = (gaps: number[]) => {
  const sorted = [...gaps].sort((a, b) => a - b);
  const at = (share: number) => +sorted[Math.floor((sorted.length - 1) * share)].toFixed(1);
  return { fps: +(1000 / (gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length)).toFixed(1), medianMs: at(0.5), p95Ms: at(0.95), worstMs: at(1), over33Ms: gaps.filter((gap) => gap > 34).length, frames: gaps.length };
};

try {
  console.log({ machine: cpus()[0].model, cores: cpus().length, memoryGB: Math.round(totalmem() / 2 ** 30), browser: `headless Chrome ${page.context().browser()!.version()}` });
  await enter(floorIds[0], 5000);
  console.log("on the full floor", { workers: (await room()).roomPopulation, ...describe(await frames(8)) });
  // A first round fills caches, so what is still held afterwards is a leak and not a warm-up.
  const travel = async (count: number) => { for (let trip = 0; trip < count; trip++) await enter(floorIds[1 + (trip % 10)], 250); await enter(floorIds[0], 1500); };
  await travel(10);
  console.log("held after a warm-up", await held());
  const moving = frames(trips * 0.3);
  await travel(trips);
  console.log("while travelling", describe(await moving));
  console.log(`held after ${trips} trips`, await held());
  await travel(trips);
  console.log(`held after ${trips * 2} trips`, await held());
  await page.evaluate(() => (window as any).__quarter.events.emit("room-control", "tower"));
  await page.waitForTimeout(400);
  console.log("with the tower open", describe(await frames(4)));
} finally {
  await close();
}
