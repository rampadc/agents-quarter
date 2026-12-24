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
const pairs = Array.from({length: 4}, (_, i) => {
  const root = {...template, id:`island-root-${i}`, name:`Island root ${i}`, type:'employee', parentId:null, provider:'codex', sessionUrl:`codex://threads/island-${i}`, status:'analysing', departed:false, attention:null, completion:null};
  const child = {...root, appearance:{...root.appearance, seed:i+20, skin:i%8, hair:(i*3)%8, clothing:i%8, palette:[]}, id:`island-child-${i}`, name:`Island child ${i}`, type:'subagent', parentId:root.id, sessionUrl:null};
  return {root, child};
});
state.workers = pairs.flatMap(({root, child}) => [root, child]);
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
    assert.equal(decodeURIComponent(path.split('/')[3]), pairs[0].child.id);
    assert.equal(route.request().postDataJSON().id, 'island-completion');
    readRequests++;
    pairs[0].child.completion.unread = false;
    response = {read:true, viewed:true};
    setTimeout(() => socket.send(JSON.stringify({type:'state', state})), 25);
  } else throw new Error(`Unexpected API request: ${route.request().method()} ${path}`);
  await route.fulfill({status:200, contentType:'application/json', body:JSON.stringify(response)});
});
const send = () => socket.send(JSON.stringify({type:'state',state}));
try {
  mkdirSync('screenshots', {recursive:true});
  await page.goto('/classic.html');
  await page.waitForFunction(() => (window as any).__quarter?.scene.getScene('office')?.roomPopulation === 8);
  await page.waitForTimeout(3000);
  const scene = await page.evaluate(() => {
    const o = (window as any).__quarter.scene.getScene('office');
    return {snapshot:o.snapshot(), seats:[...o.actors.values()].map((a:any) => ({id:a.worker.id, workstation:a.reservation.workstation, seat:a.reservation.seat, point:a.reservation.desk.seat, pose:a.worker.pose, position:a.worker.position}))};
  });
  assert.equal(scene.snapshot.workers.length, 8);
  assert.equal(scene.snapshot.workstations.length, 4);
  assert.ok(scene.snapshot.workstations.every((s:any) => s.workers.length === 2));
  for (const {root, child} of pairs) {
    const a = scene.seats.find((s:any) => s.id === root.id);
    const b = scene.seats.find((s:any) => s.id === child.id);
    assert.ok(a && b);
    assert.equal(a.workstation, b.workstation, JSON.stringify({a,b}));
    assert.notDeepEqual(a.point, b.point);
  }
  await page.screenshot({path:'screenshots/fixture-desk-islands.png'});
  const clip = await page.evaluate((ids) => {
    const o = (window as any).__quarter.scene.getScene('office');
    const cam = o.cameras.main;
    const p = ids.map((id:string) => {const s=o.sprites.get(id); return cam.matrixCombined.transformPoint(s.x,s.y);});
    const x = Math.max(0, Math.floor(Math.min(...p.map((v:any)=>v.x)) - 125));
    const y = Math.max(0, Math.floor(Math.min(...p.map((v:any)=>v.y)) - 135));
    return {x,y,width:Math.min(320,1440-x),height:Math.min(270,900-y)};
  }, [pairs[0].root.id,pairs[0].child.id]);
  await page.screenshot({path:'screenshots/fixture-desk-island-closeup.png',clip});
  for (const id of [pairs[0].root.id,pairs[0].child.id]) {
    const point = await page.evaluate(id => {
      const o = (window as any).__quarter.scene.getScene('office');
      const s = o.sprites.get(id), cam = o.cameras.main;
      return cam.matrixCombined.transformPoint(s.x,s.y-24);
    }, id);
    await page.mouse.click(point.x, point.y);
    assert.equal(await page.evaluate(() => (window as any).__quarter.scene.getScene('hud').selected?.id), id, `Actor ${id} must be individually selectable`);
    await page.keyboard.press('Escape');
  }
  console.log('PASS four paired workstations, eight workers and pointer selection');
  state.events = [{id:'island-conversation', workerId:pairs[0].root.id, type:'agent.message', provenance:'observed', counterpartyWorkerId:pairs[0].child.id}];
  send();
  await page.waitForFunction(ids => {const workers=(window as any).__quarter.scene.getScene('office').snapshot().workers; return ids.every((id:string) => workers.find((w:any) => w.id===id)?.talking);}, [pairs[0].root.id,pairs[0].child.id]);
  await page.screenshot({path:'screenshots/fixture-desk-islands-conversation.png'});
  await page.waitForFunction(() => (window as any).__quarter.scene.getScene('office').snapshot().workers.every((w:any) => !w.talking), null, {timeout:10000});
  console.log('PASS observed conversation bubbles appear and clear');
  const child = pairs[0].child;
  child.status = 'planning'; send();
  await page.waitForFunction(id => (window as any).__quarter.scene.getScene('office').workers.some((w:any) => w.id === id && w.pose === 'plan'), child.id, {timeout:30000});
  child.status = 'analysing'; send();
  await page.waitForFunction(id => {const o=(window as any).__quarter.scene.getScene('office'), a=o.actors.get(id); return a && a.worker.position.x===a.reservation.desk.seat.x && a.worker.position.y===a.reservation.desk.seat.y && !a.worker.path.length;}, child.id, {timeout:30000});
  child.status='completed'; child.departed=true; child.completion={id:'island-completion',message:'Island fixture finished',unread:true}; send();
  await page.waitForFunction(id => (window as any).__quarter.scene.getScene('office').notices.get(id)?.visible, child.id);
  const childSeat = scene.seats.find((s:any) => s.id === child.id);
  assert.ok(childSeat);
  const station = childSeat.workstation;
  assert.equal(await page.evaluate(station => (window as any).__quarter.scene.getScene('office').desks.get(station)?.desk.alpha > 0, station), true);
  await page.evaluate(id => (window as any).__quarter.events.emit('room-control', `inspect:${id}`), child.id);
  const dialog=page.getByRole('dialog');
  await dialog.getByText('Island fixture finished').waitFor();
  assert.equal(readRequests,0);
  await dialog.getByRole('button',{name:'Dismiss subagent update'}).click();
  await page.waitForFunction(id => !(window as any).__quarter.scene.getScene('office').actors.has(id), child.id, {timeout:50000});
  assert.equal(readRequests,1);
  assert.equal(await page.evaluate(station => (window as any).__quarter.scene.getScene('office').desks.get(station)?.desk.alpha > 0, station), true);
  await dialog.getByRole('button',{name:'Return to the office'}).click();
  console.log('PASS planning and return route, completion read, departure and retained shared surface');
  assert.deepEqual(errors, []);
} finally { await browser.close(); demo.close(); }
