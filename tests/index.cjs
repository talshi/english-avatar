/* The app's landing page: the seven A1 scenes listed in curriculum order,
   each one opening, and the practice lessons still there beside them. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18901';
const origin = `http://127.0.0.1:${port}`;
const out = process.env.SHOT_DIR || '/tmp';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const order = ['/cafe', '/map', '/weather', '/ache', '/trip', '/invite', '/day'];
const lessons = ['/practice', '/picnic', '/colors', '/toyshop', '/park', '/zoo', '/lesson', '/freechat', '/birthday', '/putaway', '/revisit'];

async function main() {
  const server = spawn(process.env.TEST_PYTHON || 'python3',
    ['server.py', '--mock', '--port', port], { stdio: ['ignore', 'inherit', 'inherit'] });
  await wait(1200);
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const outside = [], errors = [], failed = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (!r.url().startsWith(origin)) outside.push(r.url()); });
    page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });

    await page.goto(`${origin}/`);
    await page.locator('.scene-card').first().waitFor({ timeout: 15000 });

    // The seven scenes are on the page, in curriculum order, each exactly once.
    const hrefs = await page.locator('.scene-card').evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    assert.deepEqual(hrefs, order);
    const badges = await page.locator('.scene-card .scene-order').allInnerTexts();
    assert.deepEqual(badges, ['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07']);
    const names = await page.locator('.scene-card .scene-name').allInnerTexts();
    assert.equal(names.length, 7);
    assert.ok(names.every((name) => name.trim().length > 2), `scene names: ${names.join(' | ')}`);

    // The practice lessons are still reachable and no longer mixed in with the scenes.
    const other = await page.locator('#practiceEntry a').evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    assert.deepEqual(other, lessons);

    // Every scene card opens its scene.
    for (const href of order) {
      const response = await page.request.get(`${origin}${href}`);
      assert.equal(response.status(), 200, `${href} answered ${response.status()}`);
      const html = await response.text();
      assert.match(html, /scene\.js/, `${href} did not serve the scene page`);
    }

    await page.screenshot({ path: `${out}/index-scenes-mobile.png`, fullPage: true });

    // The group heading and the scene names follow the language toggle.
    await page.locator('#langToggle').click();
    await page.waitForFunction(() => /English conversations/.test(document.getElementById('sceneSetTitle').innerText), null, { timeout: 10000 });
    const english = await page.locator('.scene-card .scene-name').allInnerTexts();
    assert.ok(english.every((name) => /[A-Za-z]/.test(name)), `english names: ${english.join(' | ')}`);
    await page.screenshot({ path: `${out}/index-scenes-english.png`, fullPage: true });
    await page.locator('#langToggle').click();
    await page.setViewportSize({ width: 900, height: 900 });
    await page.screenshot({ path: `${out}/index-scenes-desktop.png`, fullPage: true });

    assert.deepEqual(outside, [], `external requests: ${outside.join(', ')}`);
    assert.deepEqual(failed, [], `failed requests: ${failed.join(', ')}`);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log('Index: seven A1 scenes in curriculum order, each opening, lessons still listed, local-only.');
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
