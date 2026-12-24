import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { Demo } from '../server/demo';
import { preferencesSchema } from '../server/domain';

// All API and WebSocket traffic is intercepted; no live data is changed.
const demo = new Demo();
const preferences = preferencesSchema.parse({ mode: 'real' });
const state: any = { ...demo.office(preferences), preferences, integrations: [], demo: demo.status(), events: [] };
const template = state.workers.find((w: any) => w.name === 'Mara Chen');
assert.ok(template);
function family(prefix: string, count: number) {
  const root = {...template, id:`${prefix}-root`, name:`${prefix} root`, type:'employee', parentId:null, provider:'codex', sessionUrl:`codex://threads/${prefix}`, status:'analysing', departed:false, attention:null, completion:null};
  const children = Array.from({length: count - 1}, (_, i) => ({...root, appearance:{...root.appearance, seed:i+20, skin:i%8, hair:(i*3)%8, clothing:i%8, palette:[]}, id:`${prefix}-child-${i}`, name:`${prefix} child ${i}`, type:'subagent', parentId:root.id, sessionUrl:null}));
  return [root, ...children];
}
const families = [family('alpha', 4), family('beta', 4), family('gamma', 4), family('delta', 4)];
// Interleave families, with children arriving before their roots.
state.workers = [1,2,3,0].flatMap(i => families.map(f => f[i]));
let socket: any;
let readRequests = 0;
const errors: string[] = [];
const browser = await chromium.launch({executablePath:process.env.AGENT_QUARTER_CHROME || (existsSync(chromium.executablePath()) ? chromium.executablePath() : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')});
const page = await browser.newPage({baseURL:process.env.AGENT_QUARTER_UI_URL || 'http://127.0.0.1:5175', viewport:{width:1440,height:900}});
page.on('pageerror', e => errors.push(e.message));
await page.routeWebSocket('**/ws?*', ws => { socket = ws; });
await page.route('**/api/**', async route => {
  const path = new URL(route.request().url()).pathname;
  let response: any;
  if (path === '/api/state') response = state;
  else if (path.endsWith('/history')) response = {worker:state.workers.find((w:any) => w.id === decodeURIComponent(path.split('/')[3])), events:[]};
  else if (path.endsWith('/read')) {
    assert.equal(decodeURIComponent(path.split('/')[3]), families[0][1].id);
    assert.equal(route.request().postDataJSON().id, 'island-completion');
    readRequests++;
    families[0][1].completion.unread = false;
    response = {read:true, viewed:true};
    setTimeout(() => socket.send(JSON.stringify({type:'state', state})), 25);
  } else throw new Error(`Unexpected API request: ${route.request().method()} ${path}`);
  await route.fulfill({status:200, contentType:'application/json', body:JSON.stringify(response)});
});
const send = () => socket.send(JSON.stringify({type:'state',state}));
const seats = () => page.evaluate(() => {
  const o = (window as any).__quarter.scene.getScene('office');
  return {snapshot:o.snapshot(), seats:[...o.actors.values()].map((a:any) => ({id:a.worker.id, workstation:a.reservation.workstation, seat:a.reservation.seat, point:a.reservation.desk.seat}))};
});
try {
  mkdirSync('screenshots', {recursive:true});
  await page.goto('/classic.html');
  await page.waitForFunction(() => (window as any).__quarter?.scene.getScene('office')?.roomPopulation === 16);
  await page.waitForTimeout(3000);
  const initial = await seats();
  assert.equal(initial.snapshot.workers.length, 16);
  assert.equal(initial.snapshot.workstations.length, 4);
  for (const family of families) {
    const found = family.map(w => initial.seats.find((s:any) => s.id === w.id));
    assert.ok(found.every(Boolean));
    assert.equal(new Set(found.map((s:any) => s.workstation)).size, 1, JSON.stringify(found));
    assert.equal(new Set(found.map((s:any) => s.seat)).size, 4);
  }
  await page.screenshot({path:'screenshots/fixture-four-seat-islands.png'});
  const ids = families[0].map(w => w.id);
  const clip = await page.evaluate(ids => {
    const o = (window as any).__quarter.scene.getScene('office'), cam = o.cameras.main;
    const p = ids.map((id:string) => {const s=o.sprites.get(id); return cam.matrixCombined.transformPoint(s.x,s.y);});
    const x = Math.max(0, Math.floor(Math.min(...p.map((v:any)=>v.x)) - 125));
    const y = Math.max(0, Math.floor(Math.min(...p.map((v:any)=>v.y)) - 135));
    return {x,y,width:Math.min(400,1440-x),height:Math.min(320,900-y)};
  }, ids);
  await page.screenshot({path:'screenshots/fixture-four-seat-island-closeup.png',clip});
  for (const id of ids) {
    const point = await page.evaluate(id => {
      const o = (window as any).__quarter.scene.getScene('office');
      const s = o.sprites.get(id), cam = o.cameras.main;
      return cam.matrixCombined.transformPoint(s.x,s.y-24);
    }, id);
    await page.mouse.click(point.x, point.y);
    assert.equal(await page.evaluate(() => (window as any).__quarter.scene.getScene('hud').selected?.id), id, `Actor ${id} must be individually selectable`);
    await page.keyboard.press('Escape');
  }
  state.workers.reverse(); send();
  await page.waitForTimeout(400);
  const updated = await seats();
  for (const s of initial.seats) assert.deepEqual(updated.seats.find((v:any) => v.id === s.id), s, `Seat changed on update for ${s.id}`);
  await page.reload();
  await page.waitForFunction(() => (window as any).__quarter?.scene.getScene('office')?.roomPopulation === 16);
  const reconnected = await seats();
  for (const s of initial.seats) assert.deepEqual(reconnected.seats.find((v:any) => v.id === s.id), s, `Seat changed on reconnect for ${s.id}`);
  for (const family of families) assert.equal(new Set(family.map(w => reconnected.seats.find((s:any) => s.id === w.id)?.workstation)).size, 1, 'Family grouping must survive reconnect');
  console.log('PASS interleaved four-person families, physical selection, update stability and reconnect grouping');
  state.events = [{id:'island-conversation', workerId:ids[0], type:'agent.message', provenance:'observed', counterpartyWorkerId:ids[1]}]; send();
  await page.waitForFunction(ids => {const workers=(window as any).__quarter.scene.getScene('office').snapshot().workers; return ids.every((id:string) => workers.find((w:any) => w.id===id)?.talking);}, ids.slice(0,2));
  await page.waitForFunction(() => (window as any).__quarter.scene.getScene('office').snapshot().workers.every((w:any) => !w.talking), null, {timeout:10000});
  const child = families[0][1];
  child.status = 'planning'; send();
  await page.waitForFunction(id => (window as any).__quarter.scene.getScene('office').workers.some((w:any) => w.id === id && w.pose === 'plan'), child.id, {timeout:30000});
  child.status = 'analysing'; send();
  await page.waitForFunction(id => {const o=(window as any).__quarter.scene.getScene('office'), a=o.actors.get(id); return a && a.worker.position.x===a.reservation.desk.seat.x && a.worker.position.y===a.reservation.desk.seat.y && !a.worker.path.length;}, child.id, {timeout:30000});
  child.status='completed'; child.departed=true; child.completion={id:'island-completion',message:'Island fixture finished',unread:true}; send();
  await page.waitForFunction(id => (window as any).__quarter.scene.getScene('office').notices.get(id)?.visible, child.id);
  const childSeat = (await seats()).seats.find((s:any) => s.id === child.id);
  assert.ok(childSeat);
  const station = childSeat.workstation;
  await page.evaluate(id => (window as any).__quarter.events.emit('room-control', `inspect:${id}`), child.id);
  const dialog=page.getByRole('dialog');
  await dialog.getByText('Island fixture finished').waitFor();
  await dialog.getByRole('button',{name:'Dismiss subagent update'}).click();
  await page.waitForFunction(id => !(window as any).__quarter.scene.getScene('office').actors.has(id), child.id, {timeout:50000});
  assert.equal(readRequests,1);
  const after = await seats();
  assert.ok(after.snapshot.workstations.find((s:any) => s.index === station)?.desk > 0);
  for (const id of [ids[0],ids[2],ids[3]]) assert.equal(after.seats.find((s:any) => s.id === id)?.workstation, station);
  assert.deepEqual(new Set(after.snapshot.workstations.find((s:any) => s.index === station).workers), new Set([ids[0],ids[2],ids[3]]));
  await dialog.getByRole('button',{name:'Return to the office'}).click();
  families[0][0].status = 'completed';
  families[0][0].completion = {id:'root-done',message:'Previous task finished',unread:true,current:true};
  send();
  await page.waitForFunction(id => (window as any).__quarter.scene.getScene('office').snapshot().workers.find((w:any) => w.id === id)?.notice === 'completed', ids[0]);
  families[0][0].status = 'analysing';
  families[0][0].completion.current = false;
  families[0][0].task = 'A fresh task';
  send();
  await page.waitForFunction(id => (window as any).__quarter.scene.getScene('office').snapshot().workers.find((w:any) => w.id === id)?.task === 'A fresh task', ids[0]);
  assert.ok(!(await seats()).snapshot.workers.find((w:any) => w.id === ids[0])?.notice, 'Continued work must not retain a Done notice');
  console.log('PASS observed messages, planning, dismiss, continued work and shared desk retained');
  const large = family('large', 7);
  state.workers = large; state.events = []; send();
  await page.waitForFunction(() => (window as any).__quarter.scene.getScene('office').roomPopulation === 7);
  const expanded = await seats();
  const stations = [...new Set(expanded.seats.filter((s:any) => s.id.startsWith('large-')).map((s:any) => s.workstation))] as number[];
  assert.equal(stations.length, 2, JSON.stringify(expanded));
  stations.sort((a,b) => a-b);
  assert.equal(stations[1], stations[0]+1, 'Large family must use adjacent islands');
  assert.equal(expanded.snapshot.pageCount, 1, 'Large family should fit before overflow');
  assert.ok(expanded.snapshot.workers.every((w:any) => !w.notice || !JSON.stringify(w.notice).includes('Island fixture finished')));
  assert.deepEqual(errors, []);
  console.log('PASS seven-person family uses adjacent islands without stale completion');
} finally { await browser.close(); demo.close(); }
