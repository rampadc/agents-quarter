import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { Demo } from '../server/demo';
import { preferencesSchema, statuses } from '../server/domain';
import { displayWorkerState } from '../src/game/simulation';

// All API and WebSocket traffic is intercepted. This test never writes to the server.
const baseURL = process.env.AGENT_QUARTER_UI_URL || 'http://127.0.0.1:5175';
const labels = new Set(statuses.map(status => displayWorkerState({status, provider:'codex', attention:null, completion:null})));
assert.deepEqual([...labels].sort(), ['Awaiting action', 'Planning', 'Stopped', 'Working']);
console.log('PASS statuses map to four display states');
const demo = new Demo();
const state: any = { ...demo.office(preferencesSchema.parse({ mode: 'real' })), preferences: preferencesSchema.parse({ mode: 'real' }), integrations: [], demo: demo.status() };
const worker = state.workers.find((w: any) => w.name === 'Mara Chen');
assert.ok(worker);
worker.provider = 'codex';
worker.attention = { kind: 'approval', message: 'Approve the fixture command?', tool: 'fixture-tool' };
worker.completion = null;
const history = [{ id: 'fixture-history', workerId: worker.id, type: 'approval.requested', occurredAt: new Date().toISOString(), provenance: 'reported', payload: { task: 'Fixture request' } }];
const browser = await chromium.launch({ executablePath: process.env.AGENT_QUARTER_CHROME || (existsSync(chromium.executablePath()) ? chromium.executablePath() : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') });
const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 } });
const pageErrors: string[] = [];
page.on('pageerror', error => pageErrors.push(error.message));
let socket: any;
let readRequests = 0;
await page.routeWebSocket('**/ws?*', ws => { socket = ws; });
await page.route('**/api/**', async route => {
  const url = new URL(route.request().url());
  const path = url.pathname;
  const body = route.request().postDataJSON();
  let response: any = {};
  if (path === '/api/state') response = state;
  else if (path.endsWith('/history')) response = { worker, events: history };
  else if (path.endsWith('/read')) readRequests++;
  else if (path === '/api/projects/visibility') { await new Promise(resolve => setTimeout(resolve, 200)); for (const p of state.projects) if (body.ids.includes(p.id)) p.visibility = body.visibility; }
  else throw new Error(`Unexpected API request: ${route.request().method()} ${path}`);
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(response) });
});
const waitForPacked = () => page.waitForFunction(id => {
  const office = (window as any).__quarter?.scene.getScene('office');
  const actor = office?.actors.get(id);
  const seat = office?.seats.get(id)?.desk.seat;
  const notice = office?.notices.get(id);
  return actor && seat && actor.worker.pose === 'carry' && actor.worker.position.x === seat.x &&
    actor.worker.position.y === seat.y && !actor.worker.path.length && actor.departure.leaveAt === undefined &&
    office.desks.get(actor.reservation.workstation)?.seats.get(id)?.equipment.alpha === 0 && office.sprites.get(id).anims.isPaused &&
    notice.visible && notice.texture.key === 'notice-completed';
}, worker.id);
const assertRestoredPacked = async () => {
  const restored = await page.waitForFunction(id => {
    const departure = (window as any).__quarter?.scene.getScene('office')?.actors.get(id)?.departure;
    return departure && { packedOnEntry: departure.packAt < departure.readyAt };
  }, worker.id);
  assert.deepEqual(await restored.jsonValue(), { packedOnEntry: true });
  await waitForPacked();
};

try {
  await page.goto('/classic.html');
  await page.waitForFunction(() => (window as any).__quarter?.scene.getScene('office')?.workers.length > 0);
  await page.waitForFunction(id => (window as any).__quarter.scene.getScene('office').workers.some((w: any) => w.id === id), worker.id);
  await page.evaluate((id) => (window as any).__quarter.scene.getScene('office').select(id), worker.id);
  await page.waitForFunction(() => (window as any).__quarter?.scene.getScene('hud').ui.list.some((o: any) => o.type === 'Text' && o.text === 'View request'), null, {timeout: 5000});
  await page.waitForTimeout(350);
  mkdirSync('screenshots', { recursive: true });
  await page.screenshot({path:'screenshots/fixture-lifecycle-attention.png'});
  const point = await page.evaluate(() => { const h = (window as any).__quarter.scene.getScene('hud'); const l = h.ui.list.find((o: any) => o.type === 'Text' && o.text === 'View request'); return { x: l.x, y: l.y - 10 }; });
  await page.mouse.click(point.x, point.y);
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Approve the fixture command?').waitFor();
  await dialog.getByText('fixture-tool').waitFor();
  await dialog.getByText('approval requested', { exact: true }).waitFor();
  console.log('PASS canvas History opens actual attention request and retained history');
  await dialog.getByRole('button', { name: 'Return to the office' }).click();
  await page.evaluate(() => (window as any).__quarter.events.emit('room-control', 'floors'));
  const check = dialog.getByLabel('Show all projects in Example Studio');
  await check.waitFor();
  await check.evaluate((e: HTMLInputElement) => { (window as any).__fixtureCheckbox = e; });
  const samples: { checked: boolean; indeterminate: boolean; disabled: boolean; sameNode: boolean }[] = [];
  const sampler = setInterval(async () => { try { samples.push(await check.evaluate((e: HTMLInputElement) => ({ checked: e.checked, indeterminate: e.indeterminate, disabled: e.disabled, sameNode: e === (window as any).__fixtureCheckbox }))); } catch {} }, 20);
  await check.click();
  await page.waitForTimeout(700);
  clearInterval(sampler);
  assert.ok(samples.length > 3);
  assert.equal(await check.isChecked(), true);
  assert.ok(samples.every(s => !s.disabled && s.sameNode));
  const firstChecked = samples.findIndex(s => s.checked);
  assert.ok(firstChecked >= 0 && samples.slice(firstChecked).every(s => s.checked), JSON.stringify(samples));
  console.log(`PASS show-all checkbox: ${samples.length} samples, no disabled blink`);
  await dialog.getByRole('button', { name: 'Return to the office' }).click();
  worker.attention = null;
  worker.completion = { id: 'fixture-completion', message: 'Fixture work completed successfully.', unread: true, viewed: false };
  worker.status = 'completed';
  worker.departed = false;
  assert.ok(socket, 'Fixture websocket connected');
  socket.send(JSON.stringify({type: 'state', state}));
  await page.waitForFunction(() => (window as any).__quarter.scene.getScene('hud').ui.list.some((o: any) => o.type === 'Text' && o.text === '! 1 unread'));
  await page.waitForFunction(id => (window as any).__quarter.scene.getScene('office').workers.some((w: any) => w.id === id && w.pose === 'pack'), worker.id);
  await waitForPacked();
  const notice = await page.evaluate(() => { const h = (window as any).__quarter.scene.getScene('hud'); const l = h.ui.list.find((o: any) => o.type === 'Text' && o.text === '! 1 unread'); return {x:l.x, y:l.y + 6}; });
  await page.mouse.click(notice.x, notice.y);
  await dialog.getByText('! Unread completions').waitFor();
  await dialog.getByRole('button', { name: 'Return to the office' }).click();
  const blueNotice = await page.evaluate(id => {
    const office = (window as any).__quarter.scene.getScene('office');
    const bubble = office.notices.get(id);
    const cam = office.cameras.main;
    const point = cam.matrixCombined.transformPoint(bubble.x, bubble.y);
    return { x: point.x, y: point.y };
  }, worker.id);
  await page.mouse.click(blueNotice.x, blueNotice.y);
  await dialog.getByText('Fixture work completed successfully.').waitFor();
  assert.equal(readRequests, 0);
  await waitForPacked();
  console.log('PASS finished worker packs, stays at the desk, and opens History from the blue notice without acknowledging Codex');
  await dialog.getByRole('button', { name: 'Return to the office' }).click();
  worker.status = 'inactive';
  worker.departed = true;
  const previousSocket = socket;
  await previousSocket.close();
  await page.waitForFunction(() => !(window as any).__quarter.scene.getScene('office').connection);
  await waitForPacked();
  await page.waitForFunction(() => (window as any).__quarter.scene.getScene('office').connection);
  assert.notEqual(socket, previousSocket);
  socket.send(JSON.stringify({type: 'state', state}));
  await page.waitForFunction(id => (window as any).__quarter.scene.getScene('office').workers.some((w: any) => w.id === id && w.status === 'inactive'), worker.id);
  await waitForPacked();
  await page.reload();
  await assertRestoredPacked();
  assert.equal(readRequests, 0);
  console.log('PASS unread worker remains packed through reconnect and reload');
  await page.evaluate(() => (window as any).__quarter.events.emit('room-control', 'elevator'));
  const nav = await page.evaluate(() => { const h = (window as any).__quarter.scene.getScene('hud'); const p = h.navigation.offices.flatMap((o: any) => o.projects).find((p: any) => p.id === 'agent-platform'); const label = h.ui.list.find((o: any) => o.type === 'Text' && o.text === 'Agent Platform'); const count = h.ui.list.find((o: any) => o.type === 'Text' && o.text === String(p.agentCount) && o.x > label.x && Math.abs(o.y-label.y) < 3); return {count: p.agentCount, rendered: !!count}; });
  assert.deepEqual(nav, { count: 3, rendered: true });
  console.log('PASS elevator count includes the unread worker waiting in the office');
  await page.evaluate(() => (window as any).__quarter.events.emit('room-control', 'elevator'));
  const before = await page.evaluate(() => { const o = (window as any).__quarter.scene.getScene('office'); return {extent:o.extent, population:o.roomPopulation}; });
  const extra = Array.from({length: 10}, (_, i) => ({...state.workers.find((w: any) => w.name === 'Leslie'), id:`fixture-extra-${i}`, name:`Fixture ${i}`, type:'subagent', parentId:worker.id, status:'planning', projectId:'agent-platform', departed:false}));
  state.workers.push(...extra);
  socket.send(JSON.stringify({type:'state', state}));
  await page.waitForFunction(n => (window as any).__quarter.scene.getScene('office').roomPopulation === n, before.population + extra.length);
  const expanded = await page.evaluate(() => { const o = (window as any).__quarter.scene.getScene('office'); return {extent:o.extent, population:o.roomPopulation, desks:o.desks.size, actors:o.actors.size}; });
  assert.ok(expanded.extent > before.extent && expanded.desks === 4 && expanded.actors <= 8, JSON.stringify({before, expanded}));
  await page.waitForFunction(ids => (window as any).__quarter.scene.getScene('office').workers.some((w: any) => ids.includes(w.id) && w.pose === 'plan'), extra.map(w => w.id));
  await page.screenshot({path:'screenshots/fixture-lifecycle-expansion.png'});
  console.log('PASS explicit Plan-mode workers go to the planning board as additional desks open');
  await page.evaluate(() => (window as any).__quarter.events.emit('room-control', 'page-next'));
  await page.waitForFunction(() => (window as any).__quarter.scene.getScene('office').roomPage === 1);
  await page.evaluate(() => (window as any).__quarter.events.emit('room-control', 'page-prev'));
  await assertRestoredPacked();

  worker.completion.unread = false;
  socket.send(JSON.stringify({type:'state', state}));
  await page.waitForFunction(id => (window as any).__quarter.scene.getScene('office').snapshot().workers.some((w: any) => w.id === id && w.departing && w.notice === null), worker.id);
  await page.waitForFunction(id => !(window as any).__quarter.scene.getScene('office').actors.has(id), worker.id);
  console.log('PASS unread worker returns after paging and exits only once Codex reports a read');

  for (const w of extra) { w.status = 'completed'; w.departed = true; }
  socket.send(JSON.stringify({type:'state', state}));
  await page.waitForFunction(ids => { const o = (window as any).__quarter.scene.getScene('office'); return ids.every((id: string) => !o.actors.has(id)); }, extra.map(w => w.id), {timeout: 50000});
  const cleaned = await page.evaluate(() => { const o = (window as any).__quarter.scene.getScene('office'); return {population:o.roomPopulation, desks:o.desks.size, extent:o.extent}; });
  assert.equal(cleaned.population, 2);
  assert.ok(cleaned.desks <= cleaned.population && cleaned.extent <= expanded.extent, JSON.stringify(cleaned));
  console.log('PASS completed workers depart and their desks are removed');
  await page.reload();
  await page.waitForFunction(() => (window as any).__quarter.scene.getScene('office').roomPopulation === 2);
  assert.equal(readRequests, 0);
  console.log('PASS historical read completions stay absent when the office reloads');
  assert.deepEqual(pageErrors, []);
  console.log('PASS no browser page errors');

} finally { await browser.close(); demo.close(); }
