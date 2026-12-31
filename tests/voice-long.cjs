/* A longer sentence must be captured whole: hold the button past the old eight
   seconds, tap Done, and the clip that reaches the server is longer than eight
   seconds and is accepted (it used to be cut at 8 s and rejected as too long). */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18908';
const origin = `http://127.0.0.1:${port}`;
const out = process.env.SHOT_DIR || '/tmp';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const server = spawn(process.env.TEST_PYTHON || 'python3', ['server.py', '--port', port],
    { stdio: ['ignore', 'pipe', 'pipe'] });
  let started = '';
  server.stdout.on('data', (chunk) => { started += chunk.toString(); });
  for (let attempt = 0; attempt < 160; attempt += 1) {
    if (started.includes('Voice mode')) break;
    await wait(500);
  }
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone'] });
    const page = await context.newPage();
    const errors = [], sizes = [], statuses = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (r.url().includes('/api/free-turn')) sizes.push((r.postDataBuffer() || { length: 0 }).length); });
    page.on('response', (r) => { if (r.url().includes('/api/free-turn')) statuses.push(r.status()); });

    await page.goto(`${origin}/freechat`);
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 20000 });
    await page.locator('#freeMain').click();
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 60000 });

    // Hold the turn for eleven seconds, then tap Done: past the old eight second cap.
    await page.locator('#freeMain').click();
    await page.waitForFunction(() => document.body.dataset.state === 'listening', null, { timeout: 20000 });
    await wait(9000);
    const bar = await page.evaluate(() => {
      const element = document.getElementById('freeMicBar');
      const span = element.firstElementChild;
      const cs = getComputedStyle(span);
      return { visible: !element.hidden, width: span.getBoundingClientRect().width,
        barWidth: element.getBoundingClientRect().width, display: cs.display,
        anim: cs.animationName, dur: cs.animationDuration, spanWidth: cs.width, parent: element.parentElement.className, parentDisplay: getComputedStyle(element.parentElement).display };
    });
    console.log('BAR', JSON.stringify(bar));
    assert.equal(bar.visible, true, 'the recording bar is not visible while recording');
    await wait(2500);
    const later = await page.evaluate(() => document.getElementById('freeMicBar').firstElementChild.getBoundingClientRect().width);
    assert.ok(later < bar.width, `the bar did not drain: ${bar.width} then ${later}`);
    await page.screenshot({ path: `${out}/voice-recording-bar-mobile.png`, fullPage: true });
    const stillListening = await page.evaluate(() => document.body.dataset.state);
    assert.equal(stillListening, 'listening', 'the turn was cut before eleven seconds');
    await page.locator('#freeMain').click();
    await page.waitForFunction(() => ['ready', 'end'].includes(document.body.dataset.state), null, { timeout: 60000 });
    await wait(2000);

    assert.equal(sizes.length, 2, `requests: ${sizes.join(', ')}`);
    // 11 s at 16 kHz, two bytes a sample: comfortably above the old 8 s limit.
    assert.ok(sizes[1] > 8 * 16000 * 2, `the turn sent ${sizes[1]} bytes, which is under eight seconds`);
    assert.deepEqual(statuses, [200, 200], `statuses: ${statuses.join(', ')}`);
    await page.screenshot({ path: `${out}/voice-long-turn-mobile.png`, fullPage: true });

    assert.equal(await page.evaluate(() => document.getElementById('freeMicBar').hidden), true,
      'the recording bar stayed on after the turn');
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log(`Long turn: eleven seconds were captured whole (${Math.round(sizes[1] / 32000)}s of audio) and the server accepted it.`);
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
