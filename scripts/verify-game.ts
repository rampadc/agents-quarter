import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const baseURL = process.env.AGENT_QUARTER_UI_URL;
assert.ok(baseURL, 'Set AGENT_QUARTER_UI_URL to a local app using disposable data.');
const bundled = chromium.executablePath();
const executablePath = process.env.AGENT_QUARTER_CHROME ?? (existsSync(bundled) ? bundled : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
const browser = await chromium.launch({ executablePath });
const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 } });
await page.addInitScript(() => {
  const sockets: WebSocket[] = [];
  (window as any).__qaSockets = sockets;
  const Original = window.WebSocket;
  window.WebSocket = new Proxy(Original, { construct(target, args) {
    const socket = Reflect.construct(target, args) as WebSocket;
    if (String(args[0]).endsWith('/ws')) sockets.push(socket);
    return socket;
  } });
});
page.setDefaultTimeout(6000);
const errors: string[] = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', message => { if (message.type() === 'error') errors.push(`${message.text()} ${JSON.stringify(message.location())}`); });
let failures = 0;
async function check(name: string, fn: () => Promise<void>) {
  try { await fn(); console.log(`PASS ${name}`); }
  catch (error) { failures++; console.error(`FAIL ${name}`, error); }
}
const scene = async () => page.evaluate(() => {
  const game = (window as any).__quarter;
  const office = game?.scene.getScene('office');
  return office?.snapshot?.();
});
try {
  await page.request.patch('/api/preferences', { headers: { Origin: new URL(baseURL).origin }, data: { mode: 'demo', privacyMode: false } });
  await page.goto('/classic.html');
  await page.waitForFunction(() => (window as any).__quarter?.scene.getScene('office')?.scene.isActive());
  await check('Canvas controls pause, resume, zoom and fit', async () => {
    const before = await scene();
    await page.keyboard.press('Space');
    await page.waitForTimeout(80);
    assert.notEqual((await scene()).paused, before.paused);
    await page.keyboard.press('Space');
    await page.waitForTimeout(80);
    assert.equal((await scene()).paused, before.paused);
    await page.keyboard.press('Equal');
    await page.waitForTimeout(80);
    assert.ok((await scene()).zoom > before.zoom);
    await page.keyboard.press('KeyF');
    await page.waitForTimeout(80);
    assert.equal((await scene()).zoom, 1);
  });
  await check('Toolbar labels fit and canvas buttons work', async () => {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(250);
      const buttons = await page.evaluate(() => {
        const hud = (window as any).__quarter.scene.getScene('hud');
        const objects = hud.ui.list;
        return ['Pause', 'Zoom −', 'Zoom +', 'Fit', 'HUD', 'Full', 'Help'].map(name => {
          const label = objects.find((o: any) => o.type === 'Text' && o.text === name);
          if (!label) return { name, missing: true };
          const box = objects.find((o: any) => o.type === 'Rectangle' && o.input && label.x >= o.x && label.x <= o.x + o.width && label.y >= o.y && label.y <= o.y + o.height);
          if (!box) return { name, missing: true };
          const bounds = label.getBounds();
          return { name, x: box.x + box.width / 2, y: box.y + box.height / 2, centerError: Math.abs(label.x - (box.x + box.width / 2)), left: bounds.left - box.x, right: box.x + box.width - bounds.right, fontSize: parseFloat(label.style.fontSize) };
        });
      });
      for (const button of buttons) {
        assert.ok(!button.missing, JSON.stringify(button));
        assert.ok(button.centerError! < 1 && button.left! >= 0 && button.right! >= 0 && button.fontSize! >= 12, JSON.stringify(button));
      }
      const pause = buttons[0];
      const paused = (await scene()).paused;
      await page.mouse.click(pause.x!, pause.y!);
      await page.waitForTimeout(100);
      assert.notEqual((await scene()).paused, paused);
      await page.mouse.click(pause.x!, pause.y!);
      await page.waitForTimeout(100);
      assert.equal((await scene()).paused, paused);
    }
  });
  await check('Responsive canvas renders without document overflow', async () => {
    mkdirSync('screenshots', { recursive: true });
    for (const [width, height] of [[1440, 900], [1920, 1080], [2560, 1440], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      const geometry = await page.evaluate(() => {
        const canvas = document.querySelector('canvas')!;
        const rect = canvas.getBoundingClientRect();
        return { viewport: innerWidth, document: document.documentElement.scrollWidth, canvasWidth: rect.width, canvasHeight: rect.height };
      });
      assert.ok(geometry.document <= width, JSON.stringify(geometry));
      assert.equal(geometry.canvasWidth, width);
      assert.equal(geometry.canvasHeight, height);
      await page.screenshot({ path: `screenshots/game-${width}x${height}.png` });
    }
  });
  await check('Canvas worker inspector opens on click', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(250);
    const point = await page.evaluate(() => {
      const hud = (window as any).__quarter.scene.getScene('hud');
      const label = hud.ui.list.find((o: any) => o.type === 'Text' && o.text === 'Mara');
      return { x: label.x, y: label.y - 20 };
    });
    await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(200);
    const details = await page.evaluate(() => {
      const hud = (window as any).__quarter.scene.getScene('hud');
      return { selected: hud.selected?.name, texts: hud.ui.list.filter((o: any) => o.type === 'Text').map((o: any) => o.text) };
    });
    assert.match(details.selected, /Mara/i);
    assert.ok(details.texts.some((t: string) => /Mara/i.test(t)));
    await page.screenshot({ path: 'screenshots/game-inspector-1440x900.png' });
    const historyPoint = await page.evaluate(() => {
      const hud = (window as any).__quarter.scene.getScene('hud');
      const label = hud.ui.list.find((o: any) => o.type === 'Text' && o.text === 'History');
      return { x: label.x, y: label.y - 10 };
    });
    await page.mouse.click(historyPoint.x, historyPoint.y);
    const journal = page.getByRole('dialog');
    await journal.getByRole('heading', { name: 'Mara Chen' }).waitFor();
    await page.screenshot({ path: 'screenshots/game-history-1440x900.png' });
    await journal.getByRole('button', { name: 'Wardrobe' }).click();
    const sprites = journal.locator('.class-legend img');
    assert.equal(await sprites.count(), 5);
    assert.ok((await sprites.evaluateAll(images => images.map(image => image.getAttribute('src')))).every(src => src?.startsWith('data:image/')));
    await journal.getByLabel('Reasoning rank').selectOption('elite');
    assert.match((await sprites.first().getAttribute('alt'))!, /elite/);
    await page.screenshot({ path: 'screenshots/game-wardrobe-1440x900.png' });
    await journal.getByRole('button', { name: 'Return to the office' }).click();
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    const mobilePoint = await page.evaluate(() => {
      const office = (window as any).__quarter.scene.getScene('office');
      const sprite = [...office.sprites.values()].find((s: any) => s.active) as any;
      const origin = office.cameras.main.getWorldPoint(0, 0);
      const zoom = office.cameras.main.zoom;
      return { x: (sprite.x - origin.x) * zoom, y: (sprite.y - 24 - origin.y) * zoom };
    });
    await page.mouse.click(mobilePoint.x, mobilePoint.y);
    await page.waitForTimeout(200);
    assert.ok(await page.evaluate(() => !!(window as any).__quarter.scene.getScene('hud').selected));
    await page.screenshot({ path: 'screenshots/game-inspector-390x844.png' });
    await page.keyboard.press('Escape');
  });
  await check('Office menu creates and edits groups, projects and models', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(300);
    const menuPoint = await page.evaluate(() => {
      const hud = (window as any).__quarter.scene.getScene('hud');
      const label = hud.ui.list.find((o: any) => o.type === 'Text' && o.text === 'Office menu');
      return { x: label.x, y: label.y - 10 };
    });
    await page.mouse.click(menuPoint.x, menuPoint.y);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('heading', { name: 'Your quarter' }).waitFor();
    await dialog.getByRole('button', { name: 'Offices', exact: true }).click();
    const suffix = Date.now();
    const group = `QA office ${suffix}`, project = `QA project ${suffix}`, model = `qa-model-${suffix}`;
    await dialog.getByRole('button', { name: '+ New group' }).click();
    await dialog.getByLabel('Name', { exact: true }).fill(group);
    await dialog.getByRole('button', { name: 'Save group' }).click();
    await dialog.getByText(group, { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Projects & inbox' }).click();
    await dialog.getByRole('button', { name: '+ New project' }).click();
    await dialog.getByLabel('Name', { exact: true }).fill(project);
    await dialog.getByLabel('Assigned office / department').selectOption({ label: group });
    await dialog.getByRole('button', { name: 'Save project' }).click();
    await dialog.getByText(project, { exact: true }).waitFor();
    const visibility = dialog.getByLabel(`Visibility for ${project}`);
    await visibility.selectOption('hidden');
    await page.waitForTimeout(300);
    await visibility.selectOption('visible');
    await dialog.getByRole('button', { name: 'Wardrobe' }).click();
    await dialog.getByRole('button', { name: '+ Classify a model' }).click();
    await dialog.getByLabel('Model identifier / prefix').fill(model);
    await dialog.getByLabel('Uniform colours', { exact: false }).fill('#123456,#abcdef');
    await dialog.getByLabel('Reasoning rank overrides', { exact: false }).fill('{"high":"elite"}');
    await dialog.getByRole('button', { name: 'Save model' }).click();
    await dialog.getByText(model, { exact: true }).waitFor();
    const state = await (await page.request.get('/api/state?mode=real')).json();
    const savedGroup = state.groups.find((g: any) => g.name === group);
    assert.ok(savedGroup);
    assert.ok(state.projects.some((p: any) => p.name === project && p.groupId === savedGroup.id && p.visibility === 'visible'));
    assert.ok(state.models.some((m: any) => m.pattern === model && m.reasoningRanks.high === 'elite'));
    const modelRow = dialog.locator('.group-row').filter({ hasText: model });
    await modelRow.getByRole('button', { name: 'Remove' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
    await dialog.getByText(model, { exact: true }).waitFor({ state: 'hidden' });
    await dialog.getByRole('button', { name: 'Projects & inbox' }).click();
    await dialog.locator('.project-entry').filter({ hasText: project }).getByRole('button', { name: 'Remove project' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
    await dialog.getByText(project, { exact: true }).waitFor({ state: 'hidden' });
    await dialog.getByRole('button', { name: 'Offices', exact: true }).click();
    const groupRow = dialog.locator('.group-row').filter({ hasText: group });
    await groupRow.getByRole('button', { name: 'Enter' }).click();
    await page.waitForFunction(id => (window as any).__quarter.scene.getScene('office').snapshot().roomScopeId === id, savedGroup.id);
    const realSnapshot = await scene();
    assert.equal(realSnapshot.roomScopeId, savedGroup.id);
    assert.ok(!realSnapshot.workers.some((w: any) => /Mara/i.test(w.name)));
    await page.mouse.click(menuPoint.x, menuPoint.y);
    await dialog.getByRole('button', { name: `Remove ${group}` }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
    await dialog.getByText(group, { exact: true }).waitFor({ state: 'hidden' });
    await dialog.getByRole('button', { name: /Demo workforce/ }).click();
    await dialog.getByRole('button', { name: 'Return to the office' }).click();
  });
  await check('WebSocket reconnects after a real client close', async () => {
    await page.waitForFunction(() => (window as any).__qaSockets.some((s: WebSocket) => s.readyState === WebSocket.OPEN));
    const count = await page.evaluate(() => {
      const sockets = (window as any).__qaSockets as WebSocket[];
      sockets.find(s => s.readyState === WebSocket.OPEN)!.close();
      return sockets.length;
    });
    await page.waitForFunction(n => (window as any).__qaSockets.length > n && (window as any).__qaSockets.at(-1).readyState === WebSocket.OPEN, count, { timeout: 10000 });
  });
  if (process.env.AGENT_QUARTER_INGEST_TOKEN_FILE) await check('Thirteen real workers paginate and remain in their office', async () => {
    const stamp = Date.now();
    const groupId = `qa-room-${stamp}`, projectId = `qa-project-${stamp}`;
    const headers = { Origin: new URL(baseURL).origin };
    const group = await page.request.post('/api/groups', { headers, data: { id: groupId, name: `Pagination QA ${stamp}`, kind: 'workspace' } });
    assert.ok(group.ok(), await group.text());
    const project = await page.request.post('/api/projects', { headers, data: { id: projectId, name: `Pagination project ${stamp}`, groupId, paths: ['/tmp/quarter-qa'], repositoryRoots: ['/tmp/quarter-qa'], rules: [{ pattern: '/tmp/quarter-qa/**', field: 'cwd' }] } });
    assert.ok(project.ok(), await project.text());
    const token = readFileSync(process.env.AGENT_QUARTER_INGEST_TOKEN_FILE!, 'utf8').trim();
    const events = Array.from({ length: 13 }, (_, i) => ({ id: `${stamp}-${i}`, version: 1, provider: 'codex', instanceId: `qa-${stamp}`, sessionId: `session-${i}`, agentId: `agent-${i}`, projectId, type: 'agent.started', occurredAt: new Date().toISOString(), provenance: 'reported', payload: { name: `QA worker ${stamp}-${i}`, task: 'Fixture task' } }));
    const response = await page.request.post('/api/events', { headers: { Authorization: `Bearer ${token}` }, data: events });
    assert.ok(response.ok(), `Fixture event status ${response.status()}`);
    const mode = await page.request.patch('/api/preferences', { headers, data: { mode: 'real' } });
    assert.ok(mode.ok());
    await page.evaluate(id => localStorage.setItem('quarter-office-real', id), groupId);
    await page.reload();
    await page.waitForFunction(id => (window as any).__quarter?.scene.getScene('office')?.snapshot?.().roomScopeId === id, groupId);
    await page.waitForFunction(() => (window as any).__quarter.scene.getScene('office').snapshot().roomPopulation === 13);
    const first = await scene();
    assert.ok(first.pageCount >= 2, JSON.stringify(first));
    await page.keyboard.press('PageDown');
    await page.waitForTimeout(200);
    const second = await scene();
    assert.notDeepEqual(second.workers.map((w: any) => w.id), first.workers.map((w: any) => w.id));
    assert.equal(second.roomScopeId, groupId);
    await page.keyboard.press('PageUp');
    const menuPoint = await page.evaluate(() => {
      const hud = (window as any).__quarter.scene.getScene('hud');
      const label = hud.ui.list.find((o: any) => o.type === 'Text' && o.text === 'Office menu');
      return { x: label.x, y: label.y - 10 };
    });
    await page.mouse.click(menuPoint.x, menuPoint.y);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Crew & attention' }).click();
    const worker = dialog.locator('.crew-list > div').filter({ hasText: `QA worker ${stamp}-0` }).last();
    await worker.getByRole('button', { name: 'Hide worker' }).click();
    await worker.waitFor({ state: 'hidden' });
    await dialog.getByRole('button', { name: 'Reveal hidden workers for management' }).click();
    await worker.getByRole('button', { name: 'Restore worker' }).click();
    await worker.getByRole('button', { name: 'Hide worker' }).waitFor();
    await dialog.getByRole('button', { name: 'Projects & inbox' }).click();
    const projectIndex = await dialog.locator('.project-entry').evaluateAll((entries, name) => entries.findIndex(e => e.textContent?.includes(name)), `Pagination project ${stamp}`);
    assert.ok(projectIndex >= 0);
    await dialog.getByRole('button', { name: 'Settings', exact: true }).click();
    await dialog.getByLabel('Privacy mode', { exact: false }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('label')].find(e => e.textContent?.includes('Privacy mode'))?.querySelector('input')?.checked);
    await dialog.getByRole('button', { name: 'Projects & inbox' }).click();
    const privateProject = dialog.locator('.project-entry').nth(projectIndex);
    await privateProject.getByRole('button', { name: 'Edit project' }).click();
    await dialog.getByLabel('Display order').fill('7');
    await dialog.getByRole('button', { name: 'Save project' }).click();
    await dialog.getByRole('button', { name: 'Settings', exact: true }).click();
    await dialog.getByLabel('Privacy mode', { exact: false }).click();
    await page.waitForFunction(() => ![...document.querySelectorAll('label')].find(e => e.textContent?.includes('Privacy mode'))?.querySelector('input')?.checked);
    const state = await (await page.request.get('/api/state?mode=real')).json();
    const saved = state.projects.find((p: any) => p.id === projectId);
    assert.deepEqual(saved.paths, ['/tmp/quarter-qa']);
    assert.deepEqual(saved.repositoryRoots, ['/tmp/quarter-qa']);
    assert.deepEqual(saved.rules, [{ pattern: '/tmp/quarter-qa/**', field: 'cwd' }]);
    assert.equal(saved.order, 7);
    await dialog.getByRole('button', { name: 'Return to the office' }).click();
    await page.request.patch('/api/preferences' , { headers, data: { mode: 'demo' } });
    await page.waitForFunction(() => (window as any).__quarter.scene.getScene('office').mode === 'demo');
  });
  await check('No browser errors', async () => assert.deepEqual(errors, []));
} finally {
  await page.request.patch('/api/preferences', { headers: { Origin: new URL(baseURL).origin }, data: { mode: 'demo', privacyMode: false } }).catch(() => {});
  await browser.close();
}
if (failures) process.exitCode = 1;
