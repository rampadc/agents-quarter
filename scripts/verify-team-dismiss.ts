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
const root = { ...template, id: 'team-root', firstObservedAt: new Date(Date.parse(template.firstObservedAt) - 1000).toISOString(), name: 'Team root', type: 'employee', parentId: null, provider: 'codex', sessionUrl: 'codex://threads/team-parent', status: 'analysing', departed: false, attention: null, completion: null };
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
 await page.goto('/classic.html');
 await page.waitForFunction(() => (window as any).__quarter?.scene.getScene('office')?.roomPopulation === 11);
 await page.evaluate(() => { (window as any).__fixtureControls=[]; (window as any).__quarter.events.on('room-control',(key:string)=>(window as any).__fixtureControls.push(key)); });
 for(const [index,status] of ['completed','idle','interrupted'].entries()) {
  const child=children[index];child.status=status;child.completion={id:`done-${index}`,message:`Finished ${status}`,unread:true,current:true};send();
  await page.waitForFunction(id => (window as any).__quarter.scene.getScene('office').records.get(id)?.completion?.unread,child.id);
  await page.evaluate(id => {const o=(window as any).__quarter.scene.getScene('office');o.showPage(o.seats.get(id).page);}, child.id);
  await page.evaluate(id => (window as any).__quarter.events.emit('room-control',`inspect:${id}`),child.id);
  await dialog.getByRole('button',{name:'Dismiss subagent update'}).click();
  await page.waitForFunction(id => !(window as any).__quarter.scene.getScene('office').actors.has(id),child.id,{timeout:30000});
  assert.ok(await page.evaluate(id => (window as any).__quarter.scene.getScene('office').actors.has(id),root.id));
  console.log('PASS '+status+' child walks out; parent stays');
  await dialog.getByRole('button',{name:'Return to the office'}).click();await dialog.waitFor({state:'hidden'});await page.waitForTimeout(250);
 }
 await page.reload();await page.waitForFunction(() => (window as any).__quarter?.scene.getScene('office')?.roomPopulation===8);
 const remaining=await page.evaluate(()=>(window as any).__quarter.scene.getScene('office').snapshot().workers.map((w:any)=>w.id));
 for(const c of children.slice(0,3))assert.ok(!remaining.includes(c.id));
 assert.deepEqual(errors,[]);console.log('PASS dismissed children stay gone after reload');
} catch(e) { console.log(await page.evaluate(()=>(window as any).__fixtureControls));throw e; }
finally {await browser.close();demo.close();}
