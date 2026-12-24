import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const baseURL = process.env.AGENT_QUARTER_UI_URL;
assert.ok(baseURL, 'Set AGENT_QUARTER_UI_URL to an isolated instance seeded with Example Office and Example Projects One and Two.');
const browser = await chromium.launch({ executablePath: process.env.AGENT_QUARTER_CHROME ?? (existsSync(chromium.executablePath()) ? chromium.executablePath() : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') });
const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(5000);
const errors: string[] = [];
page.on('pageerror', error => errors.push(error.message));
let failures = 0;
async function check(name: string, action: () => Promise<void>) { try { await action(); console.log(`PASS ${name}`); } catch (error) { failures++; console.error(`FAIL ${name}`, error); } }
async function hudClick(text: string) {
  const pos = await page.evaluate((label) => { const hud = (window as any).__quarter.scene.getScene('hud'); const item = hud.ui.list.find((o: any) => o.type === 'Text' && o.text === label); return item ? {x:item.x,y:item.y-10} : null; }, text);
  assert.ok(pos, `Missing canvas label ${text}`); await page.mouse.click(pos.x + (text.startsWith("Example Project") ? 30 : 0), pos.y + (text.startsWith("Example Project") ? 15 : 0));
}
try {
  for (const id of ['qa-project-one', 'qa-project-two']) {
    const response = await page.request.patch(`/api/projects/${id}`, { headers: { Origin: new URL(baseURL).origin }, data: { visibility: 'visible' } });
    assert.ok(response.ok(), `Cannot reset fixture ${id}`);
  }
  await page.goto('/classic.html');
  await page.waitForFunction(() => (window as any).__quarter?.scene.getScene('office')?.scene.isActive());
  await check('Elevator chooses projects', async () => {
    await hudClick('Elevator'); await hudClick('Example Project Two');
    await page.waitForFunction(() => (window as any).__quarter.scene.getScene('office').selectedProjectId === 'qa-project-two');
    await hudClick('Elevator'); await hudClick('Example Project One');
    await page.waitForFunction(() => (window as any).__quarter.scene.getScene('office').selectedProjectId === 'qa-project-one');
  });
  await check('Selected project contains observed worker', async () => {
    await page.waitForFunction(() => (window as any).__quarter.scene.getScene('office').snapshot().roomPopulation === 1);
  });
  await check('Inspector shows reported task and raw model metadata', async () => {
    await page.mouse.click(58, 830);
    const texts = await page.evaluate(() => (window as any).__quarter.scene.getScene('hud').ui.list.filter((o: any) => o.type === 'Text').map((o: any) => o.text));
    assert.ok(texts.includes('Task · Inspect sample implementation'));
    assert.ok(texts.includes('Model · gpt-6.2-sol'));
    assert.ok(texts.includes('Reasoning · high'));
    assert.ok(!texts.some((value: string) => /veteran|trained|unknown/i.test(value)));
    await page.keyboard.press('Escape');
  });
  await hudClick('Office menu');
  const dialog = page.getByRole('dialog'); await dialog.getByRole('heading', { name: 'Your quarter' }).waitFor();
  await check('Tree supports keyboard disclosure and mixed visibility', async () => {
    const branch = dialog.getByRole('button', {name: 'Example Office'});
    assert.equal(await branch.getAttribute('aria-expanded'), 'true');
    await branch.focus(); await page.keyboard.press('Enter'); assert.equal(await branch.getAttribute('aria-expanded'), 'false');
    await page.keyboard.press('Space'); assert.equal(await branch.getAttribute('aria-expanded'), 'true');
    const all = dialog.getByLabel('Show all projects in Example Office');
    const one = dialog.getByLabel('Show Example Project One');
    await one.click(); await page.waitForFunction(() => !(document.querySelector('[aria-label="Show Example Project One"]') as HTMLInputElement)?.checked && (document.querySelector('[aria-label="Show all projects in Example Office"]') as HTMLInputElement)?.indeterminate);
    assert.equal(await all.isChecked(), false); await one.click();
    await page.waitForFunction(() => {const el = document.querySelector('[aria-label="Show all projects in Example Office"]') as HTMLInputElement; return el?.checked && !el.indeterminate;});
  });
  await check('Removed controls are absent', async () => {
    for (const label of [/demo workforce/i, /create.*employee/i, /classify.*model/i, /wardrobe/i, /trained/i, /veteran/i]) assert.equal(await dialog.getByText(label).count(), 0, String(label));
    for (const tab of ['Projects & inbox', 'Crew & attention', 'Models', 'Settings']) {
      await dialog.getByRole('button', {name: tab, exact: true}).click();
      for (const label of [/demo workforce/i, /create.*employee/i, /classify.*model/i, /wardrobe/i, /trained/i, /veteran/i]) assert.equal(await dialog.getByText(label).count(), 0, `${tab}: ${label}`);
    }
  });
  await check('Select labels have room for caret', async () => {
    const selects = await dialog.locator('select:not([multiple])').evaluateAll(items => items.map(el => parseFloat(getComputedStyle(el).paddingRight)));
    assert.ok(selects.every(value => value >= 32), JSON.stringify(selects));
  });
  await dialog.getByRole('button', {name: 'Offices', exact: true}).click();
  mkdirSync('screenshots', {recursive:true});
  await check('Responsive screenshots and no document overflow', async () => {
    for (const [width,height] of [[1440,900],[1920,1080],[390,844]]) {
      await page.setViewportSize({width,height}); await page.waitForTimeout(250);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({path:`screenshots/observer-tree-${width}x${height}.png`});
    }
  });
  await check('Offline state contains no invented workers', async () => {
    const offline = await browser.newPage({baseURL});
    try {
      await offline.route('**/api/**', route => route.abort());
      await offline.routeWebSocket('**/ws**', socket => socket.close());
      await offline.goto('/classic.html');
      await offline.waitForFunction(() => (window as any).__quarter?.scene.getScene('office')?.scene.isActive());
      const state = await offline.evaluate(() => (window as any).__quarter.scene.getScene('office').snapshot());
      assert.equal(state.roomPopulation, 0); assert.equal(state.connection, false);
    } finally { await offline.close(); }
  });
  await check('No uncaught browser errors', async () => assert.deepEqual(errors, []));
} finally { await browser.close(); }
if (failures) process.exitCode = 1;
