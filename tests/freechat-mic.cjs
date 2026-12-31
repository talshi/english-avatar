/* Free conversation in real voice mode: the opening turn must work, and a device
   without a microphone must get a plain Hebrew line and a typed answer instead of
   a dead end. The mic is stubbed to fail, like a tablet that refused permission. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18904';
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
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [], statuses = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => { if (r.url().includes('/api/free-turn')) statuses.push(r.status()); });
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => { throw new Error('no microphone'); };
    });

    await page.goto(`${origin}/freechat`);
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 20000 });
    assert.equal(await page.locator('#freeTyped').isVisible(), false);

    // The opening turn works in voice mode: it used to be rejected with 415.
    await page.locator('#freeMain').click();
    await page.waitForFunction(() => document.getElementById('freeCaptionText').innerText.trim().length > 0, null, { timeout: 20000 });
    assert.deepEqual(statuses, [200]);
    assert.doesNotMatch(await page.locator('#freeNotice').innerText(), /אֵין קוֹל/);
    const opening = await page.locator('#freeCaptionText').innerText();
    assert.ok(opening.trim().length > 3, `opening caption: ${opening}`);

    // Talking fails, and the page says so and offers typing.
    await page.locator('#freeMain').click();
    await page.waitForFunction(() => /מִּיקְרוֹפוֹן|מִיקְרוֹפוֹן/.test(document.getElementById('freeNotice').innerText), null, { timeout: 15000 });
    assert.equal(await page.locator('#freeTyped').isVisible(), true);
    await page.screenshot({ path: `${out}/freechat-no-mic-mobile.png`, fullPage: true });

    // A typed answer is accepted and Pipkin answers it.
    const before = await page.locator('#freeCaptionText').innerText();
    await page.fill('#freeText', 'I played with a ball');
    const sent = page.waitForResponse((r) => r.url().includes('/api/free-turn'));
    await page.locator('#freeSend').click();
    const response = await sent;
    assert.equal(response.status(), 200);
    await page.waitForFunction((previous) => {
      const text = document.getElementById('freeCaptionText').innerText;
      return text.trim().length > 0 && text !== previous;
    }, before, { timeout: 20000 });
    assert.deepEqual(statuses, [200, 200]);

    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log('Free chat, voice mode: the opening turn is accepted, a missing mic is explained in Hebrew, and a typed answer gets an answer.');
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
