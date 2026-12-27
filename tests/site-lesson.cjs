/* Plays one published lesson from start to report on the live site.
   SITE_BASE defaults to the GitHub Pages address. */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const base = process.env.SITE_BASE || 'https://talshi.github.io/english-avatar';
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

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const outside = [], errors = [], failed = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', (r) => { if (!r.url().startsWith(base)) outside.push(r.url()); });
    page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
    await page.addInitScript(stub);

    await page.goto(`${base}/practice.html?lesson=toyshop`);
    await page.locator('#practiceMain:enabled').waitFor({ timeout: 20000 });
    const main = page.locator('#practiceMain:enabled');
    const lastClip = () => page.evaluate(() => window.practicePlayed[window.practicePlayed.length - 1] || '');
    const waitRequest = () => page.waitForFunction(
      () => /\/audio\/toyshop\/find-/.test(window.practicePlayed[window.practicePlayed.length - 1] || ''), null, { timeout: 20000 });

    // two demonstrations
    for (let step = 0; step < 2; ++step) {
      await main.click();
      await page.locator('.practice-picture').first().waitFor();
      await page.waitForFunction(() => window.practicePlayed.length > 0, null, { timeout: 20000 });
    }
    // three rounds, each answered from the clip that actually played
    for (let round = 0; round < 3; ++round) {
      await main.click();
      await page.locator('.practice-picture:enabled').first().waitFor({ timeout: 20000 });
      await waitRequest();
      const target = (await lastClip()).match(/find-(.+)\.wav$/)[1];
      await page.locator(`.practice-picture[data-action="${target}"]`).click();
      await main.waitFor();
    }
    await main.click();
    await page.locator('#practiceReport').waitFor({ timeout: 20000 });
    const rows = await page.locator('#practiceResults p').allInnerTexts();
    assert.equal(rows.length, 3, `report rows: ${JSON.stringify(rows)}`);
    assert.match(rows[0], /\d+/);
    // the published page writes nothing unless the child switches language
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), []);
    await page.screenshot({ path: `${out}/live-lesson-report.png`, fullPage: true });

    assert.deepEqual(outside, [], `external requests: ${outside.join(', ')}`);
    assert.deepEqual(failed, [], `failed requests: ${failed.join(', ')}`);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log(`Live lesson played to the report at ${base}: ${rows.join(' | ')}`);
  } finally {
    await browser.close();
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
