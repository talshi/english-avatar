/* The day scene, mock mode: typed turns through the real matcher.
   Three pictures, first, then, last - with the ordering words in the answer. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18900';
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

    await page.goto(`${origin}/day`);
    await page.locator('#sceneMain:enabled').waitFor({ timeout: 15000 });
    // wait for the page's first render, so the start button has its listener
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 15000 });
    await page.locator('#sceneMain').click();
    await page.waitForFunction(() => /Three pictures from our day/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    const say = async (text) => {
      await page.fill('#sceneText', text);
      const sent = page.waitForResponse((r) => r.url().endsWith('/api/scene-turn'));
      await page.locator('#sceneSend').click();
      const data = await (await sent).json();
      await page.waitForFunction(() => ['ready', 'end'].includes(document.body.dataset.state), null, { timeout: 20000 });
      return data;
    };

    // All three pictures are on screen and loaded.
    assert.equal(await page.locator('#scenePictures img').count(), 3);
    const loaded = await page.evaluate(() => Array.from(document.querySelectorAll('#scenePictures img'))
      .map((img) => img.complete && img.naturalWidth > 0));
    assert.deepEqual(loaded, [true, true, true]);
    await page.screenshot({ path: `${out}/day-pictures-mobile.png`, fullPage: true });

    // A turn with nothing in it asks again on the same beat.
    const wrong = await say('hello');
    assert.equal(wrong.intent, 'other');
    assert.equal(await page.evaluate(() => document.body.dataset.beat), 'first');
    await page.waitForFunction(() => /first, she gets a bottle/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });

    // Out of order is repaired: the picnic is not first.
    const outOfOrder = await say('then she goes to the picnic');
    assert.equal(outOfOrder.intent, 'other');

    const first = await say('first, she gets a bottle');
    assert.equal(first.intent, 'first'); assert.equal(first.item, 'bottle');
    await page.waitForFunction(() => /What happens then/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    const then = await say('then she goes to the picnic');
    assert.equal(then.intent, 'then'); assert.equal(then.item, 'picnic');
    await page.waitForFunction(() => /what happens last/i.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    const last = await say('last, she drinks the water');
    assert.equal(last.intent, 'last'); assert.equal(last.item, 'water');
    await page.locator('#sceneSummary').waitFor({ timeout: 20000 });
    const rows = await page.locator('#sceneResults .summary-row').allInnerTexts();
    assert.match(rows[0], /^3/);                 // three accepted turns
    assert.match(rows.join(' | '), /bottle/);
    assert.match(rows.join(' | '), /picnic/);
    // The last scene points back to the list of conversations.
    assert.equal(await page.locator('#sceneNext a.next-scene').getAttribute('href'), '/');
    const title = await page.title();
    assert.match(title, /פּוֹקֶט/);
    assert.doesNotMatch(title, /בֵּית קָפֶה/);   // not the old cafe title
    await page.screenshot({ path: `${out}/day-summary-mobile.png`, fullPage: true });

    await page.goto(`${origin}/`);
    await page.locator('a[href="/weather"]').waitFor();
    assert.deepEqual(outside, [], `external requests: ${outside.join(', ')}`);
    assert.deepEqual(failed, [], `failed requests: ${failed.join(', ')}`);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log('Day scene: three pictures, a wrong turn, out of order repaired, first, then, last, summary, local-only.');
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
