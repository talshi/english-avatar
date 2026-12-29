/* The ache scene, mock mode: typed turns through the real matcher.
   Ask what the matter is, say what hurts, answer one question about the doctor. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18897';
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

    await page.goto(`${origin}/ache`);
    await page.locator('#sceneMain:enabled').waitFor({ timeout: 15000 });
    // wait for the page's first render, so the start button has its listener
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 15000 });
    await page.locator('#sceneMain').click();
    await page.waitForFunction(() => /I am not feeling well today/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    const say = async (text) => {
      await page.fill('#sceneText', text);
      const sent = page.waitForResponse((r) => r.url().endsWith('/api/scene-turn'));
      await page.locator('#sceneSend').click();
      const data = await (await sent).json();
      await page.waitForFunction(() => ['ready', 'end'].includes(document.body.dataset.state), null, { timeout: 20000 });
      return data;
    };

    // No map on this scene.
    assert.equal(await page.locator('#sceneMap').isVisible(), false);

    // A turn that is not the question asks again on the same beat.
    const wrong = await say('hello');
    assert.equal(wrong.intent, 'other');
    assert.equal(await page.evaluate(() => document.body.dataset.beat), 'ask');
    await page.waitForFunction(() => /what is the matter/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });

    const request = await say("what's the matter");
    assert.equal(request.intent, 'ask');
    await page.waitForFunction(() => /I have a headache/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    const symptom = await say("I've got a headache");
    assert.equal(symptom.intent, 'symptom'); assert.equal(symptom.item, 'headache');
    await page.waitForFunction(() => /Should I go to the doctor/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    // A turn that is neither yes nor no is repaired.
    const unsure = await say('maybe later');
    assert.equal(unsure.intent, 'other');
    await page.waitForFunction(() => /You can say yes or no/.test(document.getElementById('sceneCaptionText').innerText), null, { timeout: 15000 });

    const advice = await say('yes please');
    assert.equal(advice.intent, 'yes');
    await page.locator('#sceneSummary').waitFor({ timeout: 20000 });
    const rows = await page.locator('#sceneResults .summary-row').allInnerTexts();
    assert.match(rows[0], /^3/);                 // three accepted turns
    assert.match(rows[2], /headache/);
    assert.match(rows.join(' | '), /כן/);          // the yes to the doctor
    await page.screenshot({ path: `${out}/ache-summary-mobile.png`, fullPage: true });

    // The scene never gives medical advice: it points at a grown-up and a doctor.
    const scene = await (await page.request.get(`${origin}/scene-ache.json`)).json();
    const lines = [scene.closing, scene.afterYes, scene.afterNo, ...scene.beats]
      .flatMap((item) => [item.text, item.repairText].filter(Boolean)).join(' ');
    assert.match(scene.afterYes.text + scene.afterNo.text, /doctor/);
    assert.doesNotMatch(lines, /take a pill|medicine|painkiller|syrup|antibiotic/i);

    await page.goto(`${origin}/`);
    await page.locator('a[href="/weather"]').waitFor();
    assert.deepEqual(outside, [], `external requests: ${outside.join(', ')}`);
    assert.deepEqual(failed, [], `failed requests: ${failed.join(', ')}`);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log('Ache scene: repair on a wrong turn, the matter, what hurts, the doctor question, summary, no medical advice, local-only.');
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
