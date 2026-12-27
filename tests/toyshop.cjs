/* The toy shop lesson: hear a colour plus a toy, pick that exact combination out of four.
   Run with NODE_PATH pointing to an installed playwright and CHROME_BIN to Chromium. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const origin = 'http://127.0.0.1:18869';
const server = spawn(process.env.TEST_PYTHON || 'python3', ['server.py', '--mock', '--port', '18869'], { stdio: 'inherit' });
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
    try { if ((await fetch(`${origin}/toyshop`)).ok) return; } catch {}
    if (i === 59) throw Error('server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
}
const lastClip = (page) => page.evaluate(() => window.practicePlayed[window.practicePlayed.length - 1] || '');
const waitClip = (page, expected) => page.waitForFunction(
  (want) => (window.practicePlayed[window.practicePlayed.length - 1] || '') === want, expected, { timeout: 15000 });
const waitRequest = (page) => page.waitForFunction(
  () => /\/audio\/toyshop\/find-/.test(window.practicePlayed[window.practicePlayed.length - 1] || ''), null, { timeout: 15000 });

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
    await page.goto(`${origin}/toyshop`);
    await page.locator('#practiceMain:enabled').waitFor();
    assert.equal(await page.locator('#practiceTitle').innerText(), 'חֲנוּת הַצַּעֲצוּעִים');
    assert.equal(await page.locator('#heading').innerText(), 'אֵיזֶה צַעֲצוּעַ?');
    assert.equal(await page.locator('#subheading').innerText(), 'פִּיפְּקִין מְבַקֵּשׁ צֶבַע וְצַעֲצוּעַ. מַקְשִׁיבִים וְלוֹחֲצִים.');

    const main = page.locator('#practiceMain:enabled');
    const pictures = page.locator('.practice-picture');

    // Two demonstrations: one picture each, colour and toy together.
    await main.click();
    await page.locator('.practice-picture[data-action="blue-ball"]').waitFor();
    assert.equal(await pictures.count(), 1);
    assert.equal(await pictures.first().getAttribute('data-scene'), 'toyshop');
    assert.equal(await page.locator('#practiceStep').innerText(), '1 / 5');
    await waitClip(page, '/audio/toyshop/start-blue-ball.wav');
    await main.click();
    await page.locator('.practice-picture[data-action="red-kite"]').waitFor();
    assert.equal(await page.locator('#practiceStep').innerText(), '2 / 5');
    await waitClip(page, '/audio/toyshop/start-red-kite.wav');

    // First quiz round: all four combinations, no answer revealed in the page text.
    await main.click();
    await page.locator('.practice-picture:enabled').first().waitFor();
    assert.equal(await pictures.count(), 4);
    assert.deepEqual(
      (await pictures.evaluateAll((els) => els.map((el) => el.dataset.action))).slice().sort(),
      ['blue-ball', 'blue-kite', 'red-ball', 'red-kite'],
    );
    assert.deepEqual(await pictures.evaluateAll((els) => [...new Set(els.map((el) => el.dataset.scene))]), ['toyshop']);
    assert.equal(await page.locator('#practiceStep').innerText(), '3 / 5');
    assert.equal(await page.locator('[data-mark=true]').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    const ballArt = await page.locator('.practice-picture[data-action="blue-ball"]').innerHTML();
    const kiteArt = await page.locator('.practice-picture[data-action="blue-kite"]').innerHTML();
    const redArt = await page.locator('.practice-picture[data-action="red-ball"]').innerHTML();
    assert.ok(ballArt !== kiteArt, 'the ball and the kite should not look the same');
    assert.ok(ballArt !== redArt, 'the blue ball and the red ball should not look the same');
    await page.screenshot({ path: `${out}/toyshop-hebrew-mobile.png`, fullPage: true, animations: 'disabled' });

    // A wrong picture asks for another try, then the heard request decides.
    await waitRequest(page);
    const target = (await lastClip(page)).match(/find-(.+)\.wav$/)[1];
    assert.ok(['blue-ball', 'red-ball', 'blue-kite', 'red-kite'].includes(target), `unexpected request clip: ${target}`);
    const wrong = page.locator(`.practice-picture:not([data-action="${target}"])`).first();
    await wrong.click();
    assert.equal(await page.locator('#notice').innerText(), 'נִשְׁמַע שׁוּב?');
    await page.locator(`.practice-picture[data-action="${target}"]`).click();
    await main.waitFor();
    await waitClip(page, `/audio/toyshop/got-${target}.wav`);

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
    await page.screenshot({ path: `${out}/toyshop-english-desktop.png`, fullPage: true, animations: 'disabled' });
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
    await page.locator('a[href="/toyshop"]').waitFor();
    assert.deepEqual(outside, []); assert.deepEqual(posts, []); assert.deepEqual(errors, []);
    console.log('Toy shop lesson: colour plus toy requests, four combinations, retry, hint, report and local-only playback passed.');
  } finally { await browser.close(); }
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => server.kill());
