/* Run with NODE_PATH pointing to an installed playwright and CHROME_BIN to Chromium. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const mode = process.env.TEST_MODE || 'mock';
const port = mode === 'mock' ? '18861' : '18862';
const address = `http://127.0.0.1:${port}`;
const out = process.env.SHOT_DIR || '/tmp';
const python = process.env.TEST_PYTHON || 'python3';
const args = ['server.py', '--port', port];
if (mode === 'mock') args.push('--mock');
else if (process.env.MODEL_DIR) args.push('--model-dir', process.env.MODEL_DIR);
const server = spawn(python, args, { stdio: ['ignore', 'inherit', 'inherit'] });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  for (let i = 0; i < 120; ++i) {
    try { if ((await fetch(`${address}/api/config`)).ok) break; } catch {}
    if (i === 119) throw new Error('server not ready');
    await wait(100);
  }
  const launch = { executablePath: process.env.CHROME_BIN || undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] };
  if (mode !== 'mock') launch.args.push('--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${process.env.MIC_WAV}`);
  const browser = await chromium.launch(launch);
  try {
    const page = await browser.newPage({ viewport: { width: 1170, height: 950 }, permissions: mode === 'mock' ? [] : ['microphone'] });
    const errors = [], outside = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', (request) => { if (!request.url().startsWith(address)) outside.push(request.url()); });
    await page.addInitScript(() => localStorage.setItem('pocket-english:language', 'en'));
    await page.goto(`${address}/shop`);
    await page.locator('#primary:enabled').waitFor();
    await page.evaluate(() => document.fonts.ready);
    if (mode === 'mock') await page.screenshot({ path: `${out}/pocket-shop-opening.png`, fullPage: true });
    const press = () => page.locator('#primary').click();
    const state = (phase) => page.locator(`body[data-state=${phase}]`).waitFor();
    if (mode === 'mock') {
      // Test transitions quickly, while real narration still plays for the screenshots below.
      await page.evaluate(() => { for (const key of ['intro','carrot','carrotAsk','waterAsk','retry','look','hint0','carrotModel','carrotSuccess','waterSuccess','finish']) {
        const a = new Audio(`/audio/${key}.wav`); if (!a.src.includes(location.origin)) throw Error('unexpected origin');
      } });
    }
    await press(); await state('ready');
    assert.equal(await page.locator('#heading').innerText(), 'Try it with me');
    await press(); await state('listening');
    if (mode !== 'mock') {
      await wait(3900); const turn = page.waitForResponse(r => r.url().endsWith('/api/turn'));
      await press(); await state('thinking');
      const result = await (await turn).json();
      assert.equal(result.route, 'voice');
      assert.ok(['match', 'item_only'].includes(result.result), JSON.stringify(result));
      await state('ready');
      assert.equal(await page.locator('#heading').innerText(), 'What can Button eat?');
      await press(); await state('listening'); await wait(3900); await press(); await state('success');
      await press(); await state('ready');
      await page.getByRole('button', { name: 'water' }).click(); await state('success');
      await press(); await state('end');
      assert.match(await page.locator('#metrics').innerText(), /Done tap to audible reply: \d+\.\d+ s median across 2 measured turns/);
      assert.deepEqual(outside, []); assert.deepEqual(errors, []);
      console.log('Fake mic PCM worklet -> local Whisper -> authored reply:', JSON.stringify(result));
      console.log(await page.locator('#metrics').innerText());
      return;
    }
    await page.screenshot({ path: `${out}/pocket-shop-listening.png`, fullPage: true });
    await press(); await state('thinking'); await state('ready');
    assert.equal(await page.locator('#heading').innerText(), 'What can Button eat?');
    await page.selectOption('#mockCase', 'miss'); await press(); await press(); await state('thinking'); await state('ready');
    assert.equal(await page.locator('[data-highlight=true]').count(), 0);
    await page.selectOption('#mockCase', 'no_speech'); await press(); await press(); await state('thinking'); await state('ready');
    assert.equal(await page.locator('[data-highlight=true]').innerText(), 'carrot');
    await page.locator('#hint').click(); await state('speaking');
    assert.ok((await page.locator('#hintCard').innerText()).includes('גֶּזֶר'));
    await page.screenshot({ path: `${out}/pocket-shop-hint.png`, fullPage: true });
    await state('ready');
    await page.getByRole('button', { name: 'carrot' }).click(); await state('success');
    await press(); await state('ready');
    await page.selectOption('#mockCase', 'unavailable'); await press(); await press(); await state('thinking'); await state('ready');
    assert.match(await page.locator('#notice').innerText(), /unavailable/);
    await page.selectOption('#mockCase', 'item_only'); await press(); await press(); await state('thinking'); await state('success');
    await press(); await state('end');
    const summary = await page.locator('#summary').innerText();
    assert.match(summary, /Finished by choosing the picture/);
    assert.match(summary, /heard the item only/);
    assert.match(summary, /Hebrew hint, visual hint/);
    assert.match(summary, /No microphone or voice latency/);
    assert.ok((await page.evaluate(() => JSON.stringify(localStorage))).includes('last-summary'));
    await page.screenshot({ path: `${out}/pocket-shop-summary.png`, fullPage: true });
    await page.reload(); await page.locator('#primary:enabled').waitFor(); await page.locator('#summary').waitFor();
    await page.locator('#clearSummary').click(); assert.ok(await page.locator('#summary').isHidden());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${out}/pocket-shop-mobile.png`, fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.deepEqual(outside, []); assert.deepEqual(errors, []);
    const blocked = await fetch(`${address}/api/turn`, { method: 'POST', headers: { Origin: 'https://outside.invalid', 'X-Lesson-Item': 'carrot' } });
    assert.equal(blocked.status, 403);
    console.log('Mock browser flow, hint ladder, tap fallback, summary persistence/clear, mobile geometry and origin guard passed.');
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => server.kill());
