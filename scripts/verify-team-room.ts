import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { Demo } from '../server/demo';
import { preferencesSchema } from '../server/domain';

// All API and websocket traffic is intercepted, so this cannot change live data.
const demo = new Demo();
const state: any = { ...demo.office(preferencesSchema.parse({ mode: 'real' })), preferences: preferencesSchema.parse({ mode: 'real' }), integrations: [], demo: demo.status() };
const template = state.workers.find((w: any) => w.name === 'Mara Chen');
assert.ok(template);
const root = { ...template, id: 'team-root', name: 'Team root', type: 'employee', parentId: null, provider: 'codex', sessionUrl: 'codex://threads/team-parent', status: 'analysing', departed: false, attention: null, completion: null };
const children = Array.from({ length: 10 }, (_, i) => ({ ...template, appearance: { ...template.appearance, seed: i + 11, skin: i % 8, hair: (i * 3) % 8, clothing: i % 8, palette: [] }, id: `team-child-${i}`, name: `Team child ${i}`, type: 'subagent', parentId: root.id, provider: 'codex', sessionUrl: null, status: 'analysing', departed: false, attention: null, completion: null }));
state.workers = [root, ...children];
state.events = [];
let socket: any;
let peopleRequests = 0;
let projectMutations = 0;
const errors: string[] = [];
const browser = await chromium.launch({ executablePath: process.env.AGENT_QUARTER_CHROME || (existsSync(chromium.executablePath()) ? chromium.executablePath() : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') });
const page = await browser.newPage({ baseURL: process.env.AGENT_QUARTER_UI_URL || 'http://127.0.0.1:5175', viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => errors.push(e.message));
await page.routeWebSocket('**/ws?*', ws => { socket = ws; });
await page.route('**/api/**', async route => {
  const url = new URL(route.request().url());
  const path = url.pathname;
  let response: any = {};
  if (path === '/api/state') response = state;
  else if (path === '/api/workers' && url.searchParams.has('includeHidden')) {
    peopleRequests++;
    if (peopleRequests === 1) return route.fulfill({ status: 200, body: '' });
    response = state.workers;
  } else if (path.endsWith('/history')) {
    const id = decodeURIComponent(path.split('/')[3]);
    response = { worker: state.workers.find((w: any) => w.id === id), events: [] };
  } else if (path.endsWith('/read')) {
    const id = decodeURIComponent(path.split('/')[3]);
    const worker = state.workers.find((w: any) => w.id === id);
    assert.ok(worker && worker.type === 'subagent');
    if (worker.completion) worker.completion.unread = false;
    worker.departed = true;
    response = { read: true, viewed: true };
    setTimeout(() => socket.send(JSON.stringify({ type: 'state', state })), 25);
  } else if (path.startsWith('/api/projects')) { projectMutations++; throw new Error(`Unexpected project mutation: ${path}`); }
  else throw new Error(`Unexpected API request: ${route.request().method()} ${path}`);
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(response) });
});
const send = () => socket.send(JSON.stringify({ type: 'state', state }));
const dialog = page.getByRole('dialog');
try {
  mkdirSync('screenshots', { recursive: true });
  await page.goto('/classic.html');
  await page.waitForFunction(() => (window as any).__quarter?.scene.getScene('office')?.roomPopulation === 11);
  await page.waitForTimeout(2500);
  const snapshot = await page.evaluate(() => (window as any).__quarter.scene.getScene('office').snapshot());
  console.log('TEAM SNAPSHOT', JSON.stringify({ population: snapshot.roomPopulation, pages: snapshot.pageCount, workstations: snapshot.workstations }));
  await page.screenshot({ path: 'screenshots/fixture-team-room.png' });
  assert.ok(snapshot.workstations.length < 11, `Expected shared desks for 11 people: ${snapshot.workstations.length}`);
  assert.equal(new Set(snapshot.workers.map((w: any) => w.id)).size, snapshot.workers.length);
  for (const id of [children[0].id, children[1].id]) {
    const point = await page.evaluate(id => {
      const office = (window as any).__quarter.scene.getScene('office');
      const sprite = office.sprites.get(id);
      const origin = office.cameras.main.getWorldPoint(0, 0);
      const zoom = office.cameras.main.zoom;
      return { x: (sprite.x - origin.x) * zoom, y: (sprite.y - 24 - origin.y) * zoom };
    }, id);
    await page.mouse.click(point.x, point.y);
    assert.equal(await page.evaluate(() => (window as any).__quarter.scene.getScene('hud').selected?.id), id, `Actor ${id} must be selectable`);
    await page.keyboard.press('Escape');
  }
  for (let index = 0; index < snapshot.pageCount; index++) {
    if (index) await page.keyboard.press('PageDown');
    await page.waitForTimeout(300);
    const ids = await page.evaluate(() => (window as any).__quarter.scene.getScene('office').snapshot().workers.map((w: any) => w.id));
    for (const id of ids) {
      await page.evaluate(id => (window as any).__quarter.events.emit('room-control', `inspect:${id}`), id);
      await dialog.getByRole('heading', { name: state.workers.find((w: any) => w.id === id).name }).waitFor();
      await dialog.getByRole('button', { name: 'Return to the office' }).click();
    }
  }
  await page.keyboard.press('PageUp');
  await page.waitForFunction(id => (window as any).__quarter.scene.getScene('office').actors.has(id), children[0].id);
  assert.ok(snapshot.workers.every((w: any) => !w.talking));
  state.events = [{ id: 'fixture-message', workerId: children[0].id, type: 'agent.message', provenance: 'observed', counterpartyWorkerId: children[1].id }];
  send();
  await page.waitForFunction(ids => {
    const workers = (window as any).__quarter.scene.getScene('office').snapshot().workers;
    return ids.every((id: string) => workers.find((w: any) => w.id === id)?.talking);
  }, [children[0].id, children[1].id]);
  await page.screenshot({ path: 'screenshots/fixture-team-conversation.png' });
  await page.waitForFunction(() => (window as any).__quarter.scene.getScene('office').snapshot().workers.every((w: any) => !w.talking), null, { timeout: 10000 });
  send();
  await page.waitForTimeout(500);
  assert.ok((await page.evaluate(() => (window as any).__quarter.scene.getScene('office').snapshot().workers)).every((w: any) => !w.talking));
  console.log('PASS grouped desks, individual inspector access, and observed conversation only');
  await page.evaluate(() => (window as any).__quarter.events.emit('room-control', 'floors'));
  await dialog.getByRole('button', { name: 'Crew & attention' }).click();
  await dialog.getByRole('button', { name: 'Manage hidden agents' }).click();
  await dialog.getByRole('alert').waitFor();
  assert.match(await dialog.getByRole('alert').innerText(), /try again/i);
  await page.screenshot({ path: 'screenshots/fixture-hidden-retry.png' });
  await dialog.getByRole('button', { name: 'Manage hidden agents' }).click();
  await dialog.getByRole('button', { name: 'Show visible agents only' }).waitFor();
  assert.equal(peopleRequests, 2);
  assert.equal(projectMutations, 0);
  await dialog.getByRole('button', { name: 'Show visible agents only' }).click();
  await dialog.getByRole('button', { name: 'Manage hidden agents' }).waitFor();
  await dialog.getByRole('button', { name: 'Return to the office' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.waitForTimeout(200);
  console.log('PASS hidden management reports an empty response and retry succeeds');
  assert.deepEqual(errors, []);
} finally { await browser.close(); demo.close(); }
