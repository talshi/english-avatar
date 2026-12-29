/* The invite scene, mock mode: typed turns through the real matcher.
   A message card, when the picnic is, the time said back, and the answer. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18899';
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

    await page.goto(`${origin}/invite`);
    await page.locator('#sceneMain:enabled').waitFor({ timeout: 15000 });
    // wait for the page's first render, so the start button has its listener
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 15000 });
    await page.locator('#sceneMain').click();
    await page.waitForFunction(() => /I have a message for you/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    const say = async (text) => {
      await page.fill('#sceneText', text);
      const sent = page.waitForResponse((r) => r.url().endsWith('/api/scene-turn'));
      await page.locator('#sceneSend').click();
      const data = await (await sent).json();
      await page.waitForFunction(() => ['ready', 'end'].includes(document.body.dataset.state), null, { timeout: 20000 });
      return data;
    };

    // The invitation card is on screen and says where and when.
    assert.equal(await page.locator('#sceneNote').isVisible(), true);
    const card = await page.locator('#sceneNote').innerText();
    assert.match(card, /Picnic with Pipkin/);
    assert.match(card, /after school/i);
    await page.screenshot({ path: `${out}/invite-card-mobile.png`, fullPage: true });

    // A turn that is not a when-question asks again on the same beat.
    const wrong = await say('hello');
    assert.equal(wrong.intent, 'other');
    assert.equal(await page.evaluate(() => document.body.dataset.beat), 'ask');
    await page.waitForFunction(() => /when is the picnic/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });

    const request = await say('when is the picnic');
    assert.equal(request.intent, 'ask');
    await page.waitForFunction(() => /after school, before dinner/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    // Saying the wrong time is repaired; the right one moves on.
    const wrongTime = await say('tomorrow morning');
    assert.equal(wrongTime.intent, 'other');
    await page.waitForFunction(() => /Say it with me: after school/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });

    const time = await say('after school');
    assert.equal(time.intent, 'time'); assert.equal(time.item, 'after school');
    await page.waitForFunction(() => /Do you want to come to the picnic/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    const answer = await say('yes please');
    assert.equal(answer.intent, 'yes');
    await page.locator('#sceneSummary').waitFor({ timeout: 20000 });
    const rows = await page.locator('#sceneResults .summary-row').allInnerTexts();
    assert.match(rows[0], /^3/);                 // three accepted turns
    assert.match(rows.join(' | '), /after school/);
    await page.screenshot({ path: `${out}/invite-summary-mobile.png`, fullPage: true });

    // Nothing left the page: the invitation is role play only.
    assert.deepEqual(outside, [], `external requests: ${outside.join(', ')}`);

    await page.goto(`${origin}/`);
    await page.locator('a[href="/weather"]').waitFor();
    assert.deepEqual(outside, [], `external requests: ${outside.join(', ')}`);
    assert.deepEqual(failed, [], `failed requests: ${failed.join(', ')}`);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log('Invite scene: the card, a wrong turn, when is the picnic, a wrong time repaired, after school, the answer, summary, local-only.');
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
