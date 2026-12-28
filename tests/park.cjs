/* The park lesson: hear where the ball is, pick that exact combination out of four.
   Run with NODE_PATH pointing to an installed playwright and CHROME_BIN to Chromium. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const origin = 'http://127.0.0.1:18876';
const server = spawn(process.env.TEST_PYTHON || 'python3', ['server.py', '--mock', '--port', '18876'], { stdio: 'inherit' });
const out = process.env.SHOT_DIR || '/tmp';
const stub = () => {
  navigator.mediaDevices.getUserMedia = async () => { throw new Error('Unexpected microphone'); };
  window.practicePlayed = [];
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    this.addEventListener('playing', () => window.practicePlayed.push(new URL(this.src).pathname), { once: true });
    return play.call(this);
  };
};
async function ready() {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${origin}/park`)).ok) return; } catch {}
    if (i === 59) throw Error('server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
}
const lastClip = (page) => page.evaluate(() => window.practicePlayed[window.practicePlayed.length - 1] || '');
const waitClip = (page, expected) => page.waitForFunction(
  (want) => (window.practicePlayed[window.practicePlayed.length - 1] || '') === want, expected, { timeout: 15000 });
const waitRequest = (page) => page.waitForFunction(
  () => /\/audio\/park\/find-/.test(window.practicePlayed[window.practicePlayed.length - 1] || ''), null, { timeout: 15000 });

async function main() {
  await ready();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [], outside = [], posts = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (!request.url().startsWith(origin)) outside.push(request.url());
      if (request.method() !== 'GET') posts.push(request.method());
    });
    await page.addInitScript(stub);
    await page.goto(`${origin}/park`);
    await page.locator('#practiceMain:enabled').waitFor();
    assert.equal(await page.locator('#practiceTitle').innerText(), 'בַּפַּארְק');
    assert.equal(await page.locator('#heading').innerText(), 'אֵיפֹה הַכַּדּוּר?');
    assert.equal(await page.locator('#subheading').innerText(), 'פִּיפְּקִין אוֹמֵר אֵיפֹה הַכַּדּוּר. אוֹתָם דְּבָרִים בְּמָקוֹם חָדָשׁ. מַקְשִׁיבִים וְלוֹחֲצִים.');

    const main = page.locator('#practiceMain:enabled');
    const pictures = page.locator('.practice-picture');

    // Two demonstrations: one picture each, animal and action together.
    await main.click();
    await page.locator('.practice-picture[data-action="blue-tree"]').waitFor();
    assert.equal(await pictures.count(), 1);
    assert.equal(await pictures.first().getAttribute('data-scene'), 'park');
    assert.equal(await page.locator('#practiceStep').innerText(), '1 / 5');
    await waitClip(page, '/audio/park/start-blue-tree.wav');
    await main.click();
    await page.locator('.practice-picture[data-action="red-water"]').waitFor();
    assert.equal(await page.locator('#practiceStep').innerText(), '2 / 5');
    await waitClip(page, '/audio/park/start-red-water.wav');

    // First quiz round: all four combinations, no answer revealed in the page text.
    await main.click();
    await page.locator('.practice-picture:enabled').first().waitFor();
    assert.equal(await pictures.count(), 4);
    assert.deepEqual(
      (await pictures.evaluateAll((els) => els.map((el) => el.dataset.action))).slice().sort(),
      ['blue-tree', 'blue-water', 'red-tree', 'red-water'],
    );
    assert.deepEqual(await pictures.evaluateAll((els) => [...new Set(els.map((el) => el.dataset.scene))]), ['park']);
    assert.equal(await page.locator('#practiceStep').innerText(), '3 / 5');
    assert.equal(await page.locator('[data-mark=true]').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    const inBag = await page.locator('.practice-picture[data-action="blue-tree"]').innerHTML();
    const onDesk = await page.locator('.practice-picture[data-action="blue-water"]').innerHTML();
    const pencilBag = await page.locator('.practice-picture[data-action="red-water"]').innerHTML();
    assert.ok(inBag !== onDesk, 'the same ball under the tree and in the water should not look the same');
    assert.ok(inBag !== pencilBag, 'the blue ball and the red ball in the same place should not look the same');
    await page.screenshot({ path: `${out}/park-hebrew-mobile.png`, fullPage: true, animations: 'disabled' });

    // A wrong picture asks for another try, then the heard request decides.
    await waitRequest(page);
    const target = (await lastClip(page)).match(/find-(.+)\.wav$/)[1];
    assert.ok(['blue-tree', 'blue-water', 'red-water', 'red-tree'].includes(target), `unexpected request clip: ${target}`);
    const wrong = page.locator(`.practice-picture:not([data-action="${target}"])`).first();
    await wrong.click();
    assert.equal(await page.locator('#notice').innerText(), 'נִשְׁמַע שׁוּב?');
    await page.locator(`.practice-picture[data-action="${target}"]`).click();
    await main.waitFor();
    await waitClip(page, `/audio/park/got-${target}.wav`);

    // Second round, in English, using the hint to check the mark lands on the requested combination.
    await main.click();
    await page.locator('.practice-picture:enabled').first().waitFor();
    await page.locator('#langToggle').click();
    assert.equal(await page.locator('#heading').innerText(), 'Tap a picture');
    await waitRequest(page);
    const target2 = (await lastClip(page)).match(/find-(.+)\.wav$/)[1];
    await page.locator('#practiceHint:enabled').click();
    assert.equal(await page.locator(`.practice-picture[data-action="${target2}"]`).getAttribute('data-mark'), 'true');
    await page.setViewportSize({ width: 1050, height: 860 });
    await page.screenshot({ path: `${out}/park-english-desktop.png`, fullPage: true, animations: 'disabled' });
    await page.locator(`.practice-picture[data-action="${target2}"]`).click();
    await main.waitFor();

    // Third round straight through, then the report.
    await main.click();
    await page.locator('.practice-picture:enabled').first().waitFor();
    assert.equal(await page.locator('#practiceStep').innerText(), '5 / 5');
    await waitRequest(page);
    const target3 = (await lastClip(page)).match(/find-(.+)\.wav$/)[1];
    await page.locator(`.practice-picture[data-action="${target3}"]`).click();
    await main.waitFor();
    await main.click();
    await page.locator('#practiceReport').waitFor();
    assert.equal(await page.locator('#practiceResults p').nth(0).innerText(), 'Matching first picture choices after listening, without a hint: 1');
    assert.equal(await page.locator('#practiceResults p').nth(1).innerText(), 'Matching picture choices after a hint or another try: 2');
    assert.equal(await page.locator('#practiceResults p').nth(2).innerText(), 'Skipped turns: 0');
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), ['pocket-english:language']);

    await page.goto(`${origin}/`);
    await page.locator('a[href="/park"]').waitFor();
    assert.deepEqual(outside, []); assert.deepEqual(posts, []); assert.deepEqual(errors, []);
    console.log('Park lesson: place requests in a new scene, four combinations, retry, hint, report and local-only playback passed.');
  } finally { await browser.close(); }
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => server.kill());
