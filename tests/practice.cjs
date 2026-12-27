const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const origin = 'http://127.0.0.1:18867';
const server = spawn(process.env.TEST_PYTHON || 'python3', ['server.py', '--mock', '--port', '18867'], { stdio: 'inherit' });
const out = process.env.SHOT_DIR || '/tmp';
async function main() {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${origin}/practice`)).ok) break; } catch {}
    if (i === 49) throw Error('server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [], outside = [], posts = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (!request.url().startsWith(origin)) outside.push(request.url());
      if (request.method() !== 'GET') posts.push(request.method());
    });
    await page.addInitScript(() => {
      let draw = 0; Math.random = () => (++draw < 3 ? .1 : .9);
      navigator.mediaDevices.getUserMedia = async () => { throw new Error('Unexpected microphone'); };
      window.practicePlayed = [];
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        this.addEventListener('playing', () => window.practicePlayed.push(new URL(this.src).pathname), { once: true });
        return play.call(this);
      };
    });
    await page.goto(origin);
    await page.locator('a[href="/practice"]').click();
    const main = page.locator('#practiceMain:enabled');
    const pictures = page.locator('.practice-picture');
    assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
    await main.click();
    await page.locator('.practice-picture[data-action="jump"]').waitFor();
    assert.equal(await pictures.count(), 1);
    await main.click();
    await page.locator('.practice-picture[data-action="run"]').waitFor();
    assert.equal(await pictures.count(), 1);
    await main.click();
    await page.locator('.practice-picture:enabled').first().waitFor();
    assert.equal(await pictures.count(), 2);
    assert.equal(await pictures.first().getAttribute('data-action'), 'jump');
    assert.equal(await page.locator('[data-mark=true]').count(), 0);
    assert.ok(!(await page.locator('body').innerText()).includes('running'));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.screenshot({ path: `${out}/practice-hebrew-mobile.png`, fullPage: true, animations: 'disabled' });
    await pictures.last().click();
    assert.equal(await page.locator('#notice').innerText(), 'נִשְׁמַע שׁוּב?');
    await page.locator('#practiceReplay').click();
    await page.locator('#practiceHint:enabled').click();
    assert.equal(await pictures.first().getAttribute('data-mark'), 'true');
    await pictures.first().click(); await main.waitFor();
    await main.click();
    await page.locator('.practice-picture:enabled').first().waitFor();
    assert.equal(await pictures.first().getAttribute('data-action'), 'run');
    await page.locator('#langToggle').click();
    assert.equal(await page.locator('html').getAttribute('dir'), 'ltr');
    assert.equal(await page.locator('#heading').innerText(), 'Tap a picture');
    await page.setViewportSize({ width: 1050, height: 860 });
    await page.screenshot({ path: `${out}/practice-english-desktop.png`, fullPage: true, animations: 'disabled' });
    await pictures.first().click(); await main.waitFor();
    await main.click();
    await page.locator('#practiceReport').waitFor();
    assert.equal(await page.locator('#practiceResults p').nth(0).innerText(), 'Matching first picture choices after listening, without a hint: 1');
    assert.equal(await page.locator('#practiceResults p').nth(1).innerText(), 'Matching picture choices after a hint or another try: 1');
    assert.equal(await page.locator('#practiceResults p').nth(2).innerText(), 'Skipped turns: 0');
    assert.deepEqual(await page.evaluate(() => window.practicePlayed), ['start-jump','start-run','find-jump','find-jump','got-jump','find-run','got-run'].map((x) => `/audio/practice/${x}.wav`));
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), ['pocket-english:language']);
    await page.reload(); assert.ok(await page.locator('#practiceReport').isHidden());
    await main.click(); await main.waitFor(); await main.click(); await main.waitFor(); await main.click();
    await page.locator('#practiceSkip:enabled').click(); await page.locator('#practiceSkip:enabled').click();
    await page.locator('#practiceReport').waitFor();
    assert.equal(await page.locator('#practiceResults p').nth(2).innerText(), 'Skipped turns: 2');
    assert.deepEqual(outside, []); assert.deepEqual(posts, []); assert.deepEqual(errors, []);
    console.log('Listening lessons: audio, no answer cue, different scenes, wrong choice, replay, hint, independent/support summary, languages, and local-only playback passed.');
  } finally { await browser.close(); }
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => server.kill());
