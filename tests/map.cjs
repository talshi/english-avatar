/* The map scene, mock mode: typed turns through the real matcher, plus taps
   on the map. Ask where the bus stop is, find the market, ask about the station. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18894';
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

    await page.goto(`${origin}/map`);
    await page.locator('#sceneMain:enabled').waitFor({ timeout: 15000 });
    // wait for the page's first render, so the start button has its listener
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 15000 });
    await page.locator('#sceneMain').click();
    await page.waitForFunction(() => /We are going to the picnic/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    const say = async (text) => {
      await page.fill('#sceneText', text);
      const sent = page.waitForResponse((r) => r.url().endsWith('/api/scene-turn'));
      await page.locator('#sceneSend').click();
      const data = await (await sent).json();
      await page.waitForFunction(() => ['ready', 'end'].includes(document.body.dataset.state), null, { timeout: 20000 });
      return data;
    };
    const tap = async (place) => {
      const sent = page.waitForResponse((r) => r.url().endsWith('/api/scene-turn'));
      await page.locator(`.map-place[data-place="${place}"]`).click();
      const data = await (await sent).json();
      await page.waitForFunction(() => ['ready', 'end'].includes(document.body.dataset.state), null, { timeout: 20000 });
      return data;
    };

    // The map is on screen from the first beat, with its four places.
    assert.equal(await page.locator('#sceneMap').isVisible(), true);
    assert.equal(await page.locator('.map-place').count(), 4);

    // A turn that is not a question asks again on the same beat.
    const wrong = await say('hello');
    assert.equal(wrong.intent, 'other');
    assert.equal(await page.evaluate(() => document.body.dataset.beat), 'ask');
    await page.waitForFunction(() => /where is the bus stop/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });

    const request = await say("where's the bus stop");
    assert.equal(request.intent, 'ask');
    await page.waitForFunction(() => /Show me the market/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    await page.screenshot({ path: `${out}/map-screen-mobile.png`, fullPage: true });

    // Tapping the wrong place is repaired; tapping the market moves on.
    const wrongTap = await tap('town');
    assert.equal(wrongTap.intent, 'other');
    await page.waitForFunction(() => /Look for the market/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });

    const rightTap = await tap('market');
    assert.equal(rightTap.intent, 'place'); assert.equal(rightTap.item, 'market');
    await page.waitForFunction(() => /Ask me where the station is/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    const second = await say('where is the station');
    assert.equal(second.intent, 'second');
    await page.locator('#sceneSummary').waitFor({ timeout: 20000 });
    const rows = await page.locator('#sceneResults .summary-row').allInnerTexts();
    assert.match(rows[0], /^3/);                 // three accepted turns
    assert.match(rows[2], /bus stop/);
    assert.match(rows[3], /market/);
    await page.screenshot({ path: `${out}/map-summary-mobile.png`, fullPage: true });

    await page.goto(`${origin}/`);
    await page.locator('a[href="/weather"]').waitFor();
    assert.deepEqual(outside, [], `external requests: ${outside.join(', ')}`);
    assert.deepEqual(failed, [], `failed requests: ${failed.join(', ')}`);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log('Map scene: repair on a wrong turn, asking where, a wrong tap, the market, the station, summary, local-only.');
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
