/* The published lessons site: served from a subfolder the way GitHub Pages serves it.
   Checks the landing page, that every lesson opens, that the clips load from the
   subfolder, and that nothing is requested from outside the site. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18881';
const origin = `http://127.0.0.1:${port}`;
const live = process.env.SITE_BASE || '';
const base = live || `${origin}/english-avatar`;
const out = process.env.SHOT_DIR || '/tmp';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const locale = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'web', 'locale.js'), 'utf8');
const titleOf = (key) => locale.match(new RegExp(`${key}: \\['([^']*)'`))[1];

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
  const server = live ? null : spawn('python3', ['-m', 'http.server', port, '--directory', '/tmp/site'], { stdio: 'ignore' });
  if (!live) await wait(900);
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const outside = [], errors = [], failed = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (!r.url().startsWith(base)) outside.push(r.url()); });
    page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
    await page.addInitScript(stub);

    await page.goto(`${base}/`);
    await page.locator('li a').first().waitFor();
    const links = await page.locator('li a').evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    assert.deepEqual(links, [
      'practice.html?lesson=colors', 'practice.html?lesson=revisit',
      'practice.html?lesson=toyshop', 'practice.html?lesson=putaway',
      'practice.html?lesson=park', 'practice.html?lesson=zoo',
      'practice.html?lesson=birthday',
    ]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);

    // The seven A1 conversations are listed in curriculum order, as a list and not as links:
    // a scene needs the local server, so nothing here pretends to open one.
    const badges = await page.locator('.scene-card .scene-order').allInnerTexts();
    assert.deepEqual(badges, ['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07']);
    assert.equal(await page.locator('.scene-card a').count(), 0);
    assert.equal(await page.locator('a[href*="cafe"], a[href*="weather"], a[href*="invite"]').count(), 0);
    const sceneLead = await page.locator('.scenes .scene-lead').innerText();
    assert.match(sceneLead, /מִיקְרוֹפוֹן/);
    await page.screenshot({ path: `${out}/site-index-mobile.png`, fullPage: true });

    for (const [key, titleKey] of [['colors', 'colorLesson'], ['revisit', 'revisitLesson'], ['toyshop', 'toyshopLesson'], ['putaway', 'putawayLesson'], ['birthday', 'birthdayLesson'], ['zoo', 'zooLesson'], ['park', 'parkLesson']]) {
      await page.goto(`${base}/practice.html?lesson=${key}`);
      await page.locator('#practiceMain:enabled').waitFor({ timeout: 15000 });
      assert.equal(await page.locator('#practiceTitle').innerText(), titleOf(titleKey));
      await page.locator('#practiceMain').click();
      await page.waitForFunction(() => window.practicePlayed.length > 0, null, { timeout: 15000 });
      const played = await page.evaluate(() => window.practicePlayed[0]);
      assert.ok(played.startsWith(`${new URL(base).pathname}/audio/`), `clip should load from the site folder: ${played}`);
    }

    await page.goto(`${base}/practice.html?lesson=toyshop`);
    await page.locator('#practiceMain:enabled').waitFor();
    for (let step = 0; step < 3; ++step) {
      await page.locator('#practiceMain:enabled').waitFor({ timeout: 15000 });
      await page.locator('#practiceMain').click();
      await page.locator('.practice-picture').first().waitFor({ timeout: 15000 });
    }
    await page.locator('.practice-picture:enabled').first().waitFor({ timeout: 15000 });
    assert.equal(await page.locator('.practice-picture').count(), 4);
    await page.setViewportSize({ width: 900, height: 800 });
    await page.screenshot({ path: `${out}/site-lesson-desktop.png`, fullPage: true });

    assert.deepEqual(outside, [], `external requests: ${outside.join(', ')}`);
    assert.deepEqual(failed, [], `failed requests: ${failed.join(', ')}`);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log(`Published lessons site at ${base}: landing page, four lessons, clips from the site folder, no external requests.`);
  } finally {
    await browser.close();
    if (server) server.kill();
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
