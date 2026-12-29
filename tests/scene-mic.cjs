/* A device with no microphone: the scene explains in Hebrew what the browser is
   about to ask, then says plainly that the mic is unavailable and lets the
   answer be typed, so the lesson is not a dead end. Runs the server in voice
   mode, with getUserMedia refusing like a tablet that has no mic permission. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18903';
const origin = `http://127.0.0.1:${port}`;
const out = process.env.SHOT_DIR || '/tmp';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  // no --mock: this is the real voice mode
  const server = spawn(process.env.TEST_PYTHON || 'python3',
    ['server.py', '--port', port], { stdio: ['ignore', 'inherit', 'inherit'] });
  // voice mode loads the speech model, so wait until the server answers
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const response = await fetch(`${origin}/api/config`);
      if (response.ok) break;
    } catch {}
    await wait(500);
  }
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
  const stub = () => {
    window.micCalls = 0;
    navigator.mediaDevices.getUserMedia = async () => { window.micCalls += 1; throw new Error('no microphone'); };
  };
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(stub);

    await page.goto(`${origin}/cafe`);
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 20000 });
    assert.equal(await page.locator('#sceneTyped').isVisible(), false);
    assert.equal(await page.locator('#sceneMicAsk').isVisible(), false);

    await page.locator('#sceneMain').click();
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 20000 });

    // Talking asks in Hebrew first: the browser prompt has not been triggered yet.
    await page.locator('#sceneMain').click();
    await page.locator('#sceneMicAsk').waitFor({ timeout: 15000 });
    assert.equal(await page.evaluate(() => window.micCalls), 0);
    assert.match(await page.locator('#micAskTitle').innerText(), /מִיקְרוֹפוֹן/);
    await page.screenshot({ path: `${out}/scene-mic-ask-mobile.png`, fullPage: true });

    // Continue asks the browser, the mic refuses, and typing opens.
    await page.locator('#micAskGo').click();
    await page.waitForFunction(() => /מִּיקְרוֹפוֹן|מִיקְרוֹפוֹן/.test(document.getElementById('sceneNotice').innerText), null, { timeout: 15000 });
    assert.equal(await page.evaluate(() => window.micCalls), 1);
    assert.equal(await page.locator('#sceneTyped').isVisible(), true);
    assert.equal(await page.locator('#sceneMicAsk').isVisible(), false);
    await page.screenshot({ path: `${out}/scene-no-mic-mobile.png`, fullPage: true });

    // A typed answer still moves the scene on, in voice mode.
    await page.fill('#sceneText', 'can I have some water, please');
    const sent = page.waitForResponse((r) => r.url().endsWith('/api/scene-turn'));
    await page.locator('#sceneSend').click();
    const response = await sent;
    assert.equal(response.status(), 200);
    const data = await response.json();
    assert.equal(data.intent, 'request');
    await page.waitForFunction(() => /Which|cup|bottle/i.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 20000 });

    // The "without a microphone" button skips the browser prompt entirely.
    const second = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await second.addInitScript(stub);
    await second.goto(`${origin}/map`);
    await second.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 20000 });
    await second.locator('#sceneMain').click();
    await second.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 20000 });
    await second.locator('#sceneMain').click();
    await second.locator('#micAskSkip').click();
    await second.waitForFunction(() => /מִּיקְרוֹפוֹן|מִיקְרוֹפוֹן/.test(document.getElementById('sceneNotice').innerText), null, { timeout: 15000 });
    assert.equal(await second.evaluate(() => window.micCalls), 0);
    assert.equal(await second.locator('#sceneTyped').isVisible(), true);
    await second.close();

    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log('No microphone: the Hebrew ask comes first, the browser is asked only on Continue, the typed answer opens, a typed turn moves the scene on, and Skip asks the browser nothing.');
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
