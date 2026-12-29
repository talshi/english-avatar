/* The animal cafe scene, mock mode: typed turns through the real matcher.
   Plays the whole scene once, then checks that a wrong answer asks again. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18886';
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

    await page.goto(`${origin}/cafe`);
    await page.locator('#sceneMain:enabled').waitFor({ timeout: 15000 });
    // wait for the page's first render, so the start button has its listener
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 15000 });
    await page.locator('#sceneMain').click();
    await page.waitForFunction(() => /Welcome to the animal cafe/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    const say = async (text) => {
      await page.fill('#sceneText', text);
      const sent = page.waitForResponse((r) => r.url().endsWith('/api/scene-turn'));
      await page.locator('#sceneSend').click();
      const data = await (await sent).json();
      await page.waitForFunction(() => ['ready', 'end'].includes(document.body.dataset.state), null, { timeout: 20000 });
      return data;
    };

    // A turn that is not a request asks again on the same beat.
    const wrong = await say('hello');
    assert.equal(wrong.intent, 'other');
    assert.equal(await page.evaluate(() => document.body.dataset.beat), 'request');
    await page.waitForFunction(() => /can I have some water/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });

    const request = await say('Can I have some water, please');
    assert.equal(request.intent, 'request'); assert.equal(request.item, 'water'); assert.equal(request.polite, true);
    await page.waitForFunction(() => /A bottle or a cup/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    const clarify = await say('a bottle, please');
    assert.equal(clarify.intent, 'clarify'); assert.equal(clarify.container, 'bottle');
    await page.waitForFunction(() => /Do you want a sandwich too/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    const extra = await say('yes please');
    assert.equal(extra.intent, 'yes');
    await page.locator('#sceneSummary').waitFor({ timeout: 20000 });
    const rows = await page.locator('#sceneResults .summary-row').allInnerTexts();
    assert.match(rows[0], /^3/);              // three heard turns
    assert.match(rows[1], /כן/);              // polite request used
    assert.match(rows[2], /water/);
    assert.match(rows[3], /bottle/);
    assert.match(rows[4], /כן/);
    // The end of a scene offers the next one in curriculum order.
    const nextLink = await page.locator('#sceneNext a.next-scene').getAttribute('href');
    assert.equal(nextLink, '/map');
    assert.match(await page.locator('#sceneNext').innerText(), /A02/);
    await page.screenshot({ path: `${out}/cafe-summary-mobile.png`, fullPage: true });

    await page.goto(`${origin}/`);
    await page.locator('a[href="/cafe"]').waitFor();
    assert.deepEqual(outside, [], `external requests: ${outside.join(', ')}`);
    assert.deepEqual(failed, [], `failed requests: ${failed.join(', ')}`);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log('Cafe scene: repair on a wrong turn, request, container, offer, summary, local-only.');
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
