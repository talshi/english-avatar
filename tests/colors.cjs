const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const origin = 'http://127.0.0.1:18868';
const server = spawn(process.env.TEST_PYTHON || 'python3', ['server.py', '--mock', '--port', '18868'], { stdio: 'inherit' });
const out = process.env.SHOT_DIR || '/tmp';
const stub = () => {
  let draw = 0; Math.random = () => (++draw < 3 ? .1 : .9);
  navigator.mediaDevices.getUserMedia = async () => { throw new Error('Unexpected microphone'); };
  window.practicePlayed = [];
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    this.addEventListener('playing', () => window.practicePlayed.push(new URL(this.src).pathname), { once: true });
    return play.call(this);
  };
};
async function ready() {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${origin}/colors`)).ok) return; } catch {}
    if (i === 49) throw Error('server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
}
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
    await page.goto(origin);
    await page.locator('a[href="/colors"]').click();
    assert.equal(new URL(page.url()).pathname, '/colors');
    await page.locator('#practiceMain:enabled').waitFor();
    assert.equal(await page.locator('#practiceTitle').innerText(), 'מַתָּנָה בְּצֶבַע');
    assert.equal(await page.locator('#heading').innerText(), 'אֵיזֶה צֶבַע?');
    const main = page.locator('#practiceMain:enabled');
    const pictures = page.locator('.practice-picture');
    await main.click();
    await page.locator('.practice-picture[data-action="red"]').waitFor();
    assert.equal(await pictures.count(), 1);
    assert.equal(await pictures.getAttribute('data-scene'), 'ball');
    assert.equal(await page.locator('#practiceStep').innerText(), '1 / 4');
    await main.click();
    await page.locator('.practice-picture[data-action="blue"]').waitFor();
    assert.equal(await pictures.count(), 1);
    await main.click();
    await page.locator('.practice-picture:enabled').first().waitFor();
    assert.equal(await pictures.count(), 2);
    assert.deepEqual(await pictures.evaluateAll((els) => els.map((el) => el.dataset.action)), ['red', 'blue']);
    assert.equal(await pictures.first().getAttribute('data-scene'), 'kite');
    assert.equal(await page.locator('#practiceStep').innerText(), '3 / 4');
    assert.equal(await page.locator('#practicePictures').getAttribute('dir'), 'ltr');
    assert.equal(await page.locator('[data-mark=true]').count(), 0);
    assert.ok(!(await page.locator('body').innerText()).includes('red'));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.screenshot({ path: `${out}/colors-hebrew-mobile.png`, fullPage: true, animations: 'disabled' });
    await pictures.last().click();
    assert.equal(await page.locator('#notice').innerText(), 'נִשְׁמַע שׁוּב?');
    await page.locator('#practiceReplay').click();
    await page.locator('#practiceHint:enabled').click();
    assert.equal(await pictures.first().getAttribute('data-mark'), 'true');
    await pictures.first().click(); await main.waitFor();
    await page.locator('#langToggle').click();
    assert.equal(await page.locator('html').getAttribute('dir'), 'ltr');
    assert.equal(await page.locator('#heading').innerText(), 'Tap a picture');
    await page.setViewportSize({ width: 1050, height: 860 });
    await page.screenshot({ path: `${out}/colors-english-desktop.png`, fullPage: true, animations: 'disabled' });
    await main.click();
    await page.locator('.practice-picture:enabled').first().waitFor();
    assert.equal(await page.locator('#practiceStep').innerText(), '4 / 4');
    assert.deepEqual(await pictures.evaluateAll((els) => els.map((el) => el.dataset.action)), ['blue', 'red']);
    assert.equal(await pictures.first().getAttribute('data-scene'), 'gift');
    await page.screenshot({ path: `${out}/colors-gift-desktop.png`, fullPage: true, animations: 'disabled' });
    await pictures.first().click(); await main.waitFor(); await main.click();
    await page.locator('#practiceReport').waitFor();
    assert.equal(await page.locator('#practiceResults p').nth(0).innerText(), 'Matching first picture choices after listening, without a hint: 1');
    assert.equal(await page.locator('#practiceResults p').nth(1).innerText(), 'Matching picture choices after a hint or another try: 1');
    assert.equal(await page.locator('#practiceResults p').nth(2).innerText(), 'Skipped turns: 0');
    assert.deepEqual(await page.evaluate(() => window.practicePlayed), ['start-red','start-blue','find-red','find-red','got-red','find-blue','got-blue'].map((x) => `/audio/colors/${x}.wav`));
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), ['pocket-english:language']);

    await page.goto(`${origin}/revisit`);
    await page.locator('#practiceMain:enabled').waitFor();
    assert.equal(await page.locator('#practiceTitle').innerText(), 'Pipkin remembers');
    await page.locator('#langToggle').click();
    assert.equal(await page.locator('#practiceTitle').innerText(), 'פִּיפְּקִין נִזְכָּר');
    assert.equal(await page.locator('#heading').innerText(), 'זוֹכְרִים יַחַד');
    await page.locator('#practiceMain:enabled').click();
    await page.locator('.practice-picture:enabled').first().waitFor();
    assert.equal(await page.locator('#practiceStep').innerText(), '1 / 3');
    assert.deepEqual(await pictures.evaluateAll((els) => els.map((el) => [el.dataset.scene, el.dataset.action])), [['basket','water'],['basket','apple']]);
    await page.screenshot({ path: `${out}/revisit-hebrew-mobile.png`, fullPage: true, animations: 'disabled' });
    await pictures.first().click(); await main.waitFor(); await main.click();
    await page.locator('.practice-picture:enabled').first().waitFor();
    assert.deepEqual(await pictures.evaluateAll((els) => els.map((el) => [el.dataset.scene, el.dataset.action])), [['rabbit','run'],['rabbit','jump']]);
    await pictures.first().click(); await main.waitFor(); await main.click();
    await page.locator('.practice-picture:enabled').first().waitFor();
    assert.deepEqual(await pictures.evaluateAll((els) => els.map((el) => [el.dataset.scene, el.dataset.action])), [['parcel','blue'],['parcel','red']]);
    await pictures.first().click(); await main.waitFor(); await main.click();
    await page.locator('#practiceReport').waitFor();
    assert.equal(await page.locator('#practiceResults p').nth(0).innerText(), 'בחירות מתאימות אחרי שמיעה, לפני ניסיון אחר או רמז: 3');
    assert.equal(await page.locator('#practiceResults p').nth(1).innerText(), 'בחירות מתאימות אחרי רמז או ניסיון נוסף: 0');
    assert.deepEqual(await page.evaluate(() => window.practicePlayed.slice(-6)), ['find-water','got-water','find-run','got-run','find-blue','got-blue'].map((x) => `/audio/revisit/${x}.wav`));
    await page.reload(); assert.ok(await page.locator('#practiceReport').isHidden());
    assert.deepEqual(outside, []); assert.deepEqual(posts, []); assert.deepEqual(errors, []);
    console.log('Colours and revisit lessons: authored clips, colour-only discrimination, new objects, cross-scene recall, hint/replay/skip, report, and local-only playback passed.');
  } finally { await browser.close(); }
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => server.kill());
