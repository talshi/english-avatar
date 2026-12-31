/* The Done-speaking tap, with a real microphone stream (Chromium's fake device).
   Mock-mode tests cannot see this: they never open a mic. Both pages must stop
   the microphone, send the audio that was captured, and come back ready. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18905';
const origin = `http://127.0.0.1:${port}`;
const out = process.env.SHOT_DIR || '/tmp';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const server = spawn(process.env.TEST_PYTHON || 'python3', ['server.py', '--port', port],
    { stdio: ['ignore', 'pipe', 'pipe'] });
  let started = '';
  server.stdout.on('data', (chunk) => { started += chunk.toString(); });
  for (let attempt = 0; attempt < 120; attempt += 1) {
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
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    const watch = (path) => {
      const seen = [];
      page.on('request', (r) => {
        if (r.url().endsWith(path)) seen.push((r.postDataBuffer() || { length: 0 }).length);
      });
      const statuses = [];
      page.on('response', (r) => { if (r.url().endsWith(path)) statuses.push(r.status()); });
      return { seen, statuses };
    };

    // --- the free conversation
    const free = watch('/api/free-turn');
    await page.goto(`${origin}/freechat`);
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 20000 });
    await page.locator('#freeMain').click();
    await page.waitForFunction(() => document.getElementById('freeCaptionText').innerText.trim().length > 0, null, { timeout: 20000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 20000 });

    const talkLabel = await page.locator('#freeMain').innerText();
    await page.locator('#freeMain').click();
    await page.waitForFunction(() => document.body.dataset.state === 'listening', null, { timeout: 20000 });
    // the button now says "done speaking", not "press and talk"
    assert.notEqual(await page.locator('#freeMain').innerText(), talkLabel);
    await wait(1200);
    await page.locator('#freeMain').click();
    await page.waitForFunction(() => ['ready', 'end'].includes(document.body.dataset.state), null, { timeout: 20000 });

    // The turn that followed the tap carried real audio, not a placeholder.
    assert.equal(free.seen.length, 2, `free-chat requests: ${free.seen.join(', ')}`);
    assert.ok(free.seen[1] >= 6400, `audio turn was ${free.seen[1]} bytes`);
    assert.deepEqual(free.statuses, [200, 200]);
    assert.doesNotMatch(await page.locator('#freeNotice').innerText(), /אֵין קוֹל/);

    // --- a scene
    const scene = watch('/api/scene-turn');
    await page.goto(`${origin}/cafe`);
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 20000 });
    await page.locator('#sceneMain').click();
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 20000 });
    const sceneTalkLabel = await page.locator('#sceneMain').innerText();
    await page.locator('#sceneMain').click();
    await page.waitForFunction(() => document.body.dataset.state === 'listening', null, { timeout: 20000 });
    assert.notEqual(await page.locator('#sceneMain').innerText(), sceneTalkLabel);
    await wait(1200);
    await page.locator('#sceneMain').click();
    await page.waitForFunction(() => ['ready', 'speaking'].includes(document.body.dataset.state), null, { timeout: 20000 });
    await wait(1500);

    assert.equal(scene.seen.length, 1, `scene requests: ${scene.seen.join(', ')}`);
    assert.ok(scene.seen[0] >= 6400, `scene turn was ${scene.seen[0]} bytes`);
    assert.deepEqual(scene.statuses, [200]);
    await page.screenshot({ path: `${out}/voice-done-mobile.png`, fullPage: true });

    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log('Done speaking, real microphone: the tap stops the mic, the audio that was captured is sent (not a placeholder), and both pages come back ready.');
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
