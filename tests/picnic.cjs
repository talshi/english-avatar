const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const origin = 'http://127.0.0.1:18868';
const server = spawn(process.env.TEST_PYTHON || 'python3', ['server.py', '--mock', '--port', '18868'], { stdio: 'inherit' });
const out = process.env.SHOT_DIR || '/tmp';
async function main() {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${origin}/picnic`)).ok) break; } catch {}
    if (i === 49) throw Error('server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [], outside = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', (r) => { if (!r.url().startsWith(origin)) outside.push(r.url()); });
    await page.addInitScript(() => {
      window.played = [];
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        this.playbackRate = 2.25;
        this.addEventListener('playing', () => window.played.push(new URL(this.src).pathname), { once: true });
        return play.call(this);
      };
    });
    const main = page.locator('#primary');
    const state = (s) => page.locator(`body[data-state=${s}]`).waitFor();
    const caption = () => page.locator('#captionText').innerText();
    const launch = async () => { await page.goto(`${origin}/picnic`); await main.click(); await state('ready'); };
    const mockTurn = async (value) => {
      await page.selectOption('#mockCase', value);
      await main.click(); await state('listening');
      const response = page.waitForResponse((r) => r.url().endsWith('/api/chat-turn'));
      await main.click(); return (await response).json();
    };
    await page.goto(origin);
    await page.locator('a[href="/picnic"]').click();
    await main.click(); await state('ready');
    assert.equal(await page.locator('html').getAttribute('lang'), 'he');
    assert.match(await caption(), /Apple or water/);
    assert.equal(await page.locator('#choices button').count(), 2);
    assert.equal(await page.locator('#choices').isVisible(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.screenshot({ path: `${out}/picnic-hebrew-mobile.png`, fullPage: true, animations: 'disabled' });
    await page.selectOption('#mockOption', 'water');
    const heardChoice = await mockTurn('correct');
    assert.equal(heardChoice.option, 'water');
    await state('ready');
    assert.equal(await page.locator('#visualIcon').getAttribute('href'), '#water');
    assert.match(await caption(), /Can you ask/);
    const heardShort = await mockTurn('short');
    assert.equal(heardShort.option, 'water'); assert.equal(heardShort.result,'short');
    await state('end'); assert.equal(await page.locator('#summary').isVisible(), true);
    const water = await page.evaluate(() => window.played);
    for (const name of ['picnic-welcome','picnic-pick-0','picnic-pick-water-ack','picnic-water-0','picnic-water-example','picnic-bye']) {
      assert.ok(water.includes(`/audio/talk/${name}.wav`), water.join(' '));
    }
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), []);
    await launch();
    await page.getByRole('button', { name: 'apple', exact: true }).click(); await state('ready');
    assert.equal(await page.locator('#visualIcon').getAttribute('href'), '#apple');
    await page.locator('#hint').click();
    await page.getByRole('button', { name: 'apple', exact: true }).click(); await state('end');
    const apple = await page.evaluate(() => window.played);
    assert.ok(apple.includes('/audio/talk/picnic-pick-apple-ack.wav'));
    assert.ok(apple.includes('/audio/talk/picnic-apple-ack.wav'));
    await launch(); await page.locator('#skip').click(); await state('end');
    assert.match(await page.locator('#heading').innerText(), /נִסִּינוּ/);
    assert.ok(!(await page.evaluate(() => window.played)).includes('/audio/talk/picnic-bye.wav'));
    await page.locator('#langToggle').click();
    assert.equal(await page.locator('html').getAttribute('lang'), 'en');
    await page.locator('#backToTalk').click(); await main.click(); await state('ready');
    // P05: the conversation opens with a greeting and a name before the questions.
    assert.match(await caption(), /Can you say hello/);
    for (let i = 0; i < 2; ++i) {
      await page.selectOption('#mockCase','correct');
      await main.click(); await state('listening'); await main.click(); await state('ready');
    }
    assert.match(await caption(), /Cat or dog/);
    const seen = await page.evaluate(() => Object.keys(localStorage));
    assert.deepEqual(seen,['pocket-english:language']);
    assert.deepEqual(outside, []); assert.deepEqual(errors, []);
    console.log('Picnic: localized entry, two response-specific branches, short/polite and picture paths, early skip, local-only assets, no saved picnic reports, and conversation-first home passed.');
  } finally { await browser.close(); }
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => server.kill());
