/* The trip scene, mock mode: typed turns through the real matcher.
   Two pictures, what is different, where the lake is, and a question about the forest. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18898';
const origin = `http://127.0.0.1:${port}`;
const out = process.env.SHOT_DIR || '/tmp';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const server = spawn(process.env.TEST_PYTHON || 'python3',
    ['server.py', '--mock', '--port', port, '--turn-log'], { stdio: ['ignore', 'inherit', 'inherit'] });
  await wait(1200);
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const outside = [], errors = [], failed = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (!r.url().startsWith(origin)) outside.push(r.url()); });
    page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });

    await page.goto(`${origin}/trip`);
    await page.locator('#sceneMain:enabled').waitFor({ timeout: 15000 });
    // wait for the page's first render, so the start button has its listener
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 15000 });
    await page.locator('#sceneMain').click();
    await page.waitForFunction(() => /two pictures from our trip/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    const say = async (text) => {
      await page.fill('#sceneText', text);
      const sent = page.waitForResponse((r) => r.url().endsWith('/api/scene-turn'));
      await page.locator('#sceneSend').click();
      const data = await (await sent).json();
      await page.waitForFunction(() => ['ready', 'end'].includes(document.body.dataset.state), null, { timeout: 20000 });
      return data;
    };

    // Both pictures are on screen and actually loaded.
    assert.equal(await page.locator('#scenePictures').isVisible(), true);
    assert.equal(await page.locator('#scenePictures img').count(), 2);
    const loaded = await page.evaluate(() => Array.from(document.querySelectorAll('#scenePictures img'))
      .map((img) => img.complete && img.naturalWidth > 0));
    assert.deepEqual(loaded, [true, true]);

    await page.screenshot({ path: `${out}/trip-pictures-mobile.png`, fullPage: true });

    // A turn with no difference in it asks again on the same beat.
    const wrong = await say('hello');
    assert.equal(wrong.intent, 'other');
    assert.equal(await page.evaluate(() => document.body.dataset.beat), 'notice');
    await page.waitForFunction(() => /Say: here it is cloudy/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });

    const difference = await say('here it is cloudy');
    assert.equal(difference.intent, 'different'); assert.equal(difference.item, 'cloudy');
    await page.waitForFunction(() => /where is the lake/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    const place = await say('the lake is near the mountain');
    assert.equal(place.intent, 'where'); assert.equal(place.item, 'lake');
    await page.waitForFunction(() => /Ask me about the forest/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    // A statement is not a question: the beat asks for a question again.
    const statement = await say('the forest is big');
    assert.equal(statement.intent, 'other');
    await page.waitForFunction(() => /did you see the forest/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });

    const question = await say('did you see the forest');
    assert.equal(question.intent, 'ask');
    await page.locator('#sceneSummary').waitFor({ timeout: 20000 });
    const rows = await page.locator('#sceneResults .summary-row').allInnerTexts();
    assert.match(rows[0], /^3/);                 // three accepted turns
    assert.match(rows.join(' | '), /cloudy/);
    assert.match(rows.join(' | '), /lake/);
    await page.screenshot({ path: `${out}/trip-summary-mobile.png`, fullPage: true });

    await page.goto(`${origin}/`);
    await page.locator('a[href="/weather"]').waitFor();
    assert.deepEqual(outside, [], `external requests: ${outside.join(', ')}`);
    assert.deepEqual(failed, [], `failed requests: ${failed.join(', ')}`);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log('Trip scene: two pictures, a wrong turn, the difference, where the lake is, a statement repaired, the forest question, summary, local-only.');
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
