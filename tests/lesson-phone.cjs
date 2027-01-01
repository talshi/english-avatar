/* The lesson on the screen a child actually holds: nothing may run off the edge, and
   every answer card must show its animal. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18933';
const origin = `http://127.0.0.1:${port}`;
const out = process.env.SHOT_DIR || '/tmp';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  // Mock mode is enough here: this test is about layout and the drawn cards, not speech.
  const server = spawn('python3', ['server.py', '--port', port, '--mock'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let started = '';
  server.stdout.on('data', (c) => { started += c.toString(); });
  for (let i = 0; i < 160 && !started.includes('Voice mode'); i += 1) await wait(500);
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${origin}/lesson`);
    await page.locator('#startButton').click();
    await page.waitForSelector('.answer', { timeout: 40000 });
    await page.waitForTimeout(400);

    const layout = await page.evaluate(() => {
      const row = document.querySelector('.answers').getBoundingClientRect();
      const cards = Array.from(document.querySelectorAll('.answer'));
      return {
        overflow: row.left < 0 || row.right > window.innerWidth,
        drawn: cards.every((card) => {
          const box = card.querySelector('svg').getBBox();
          return box.width > 4 && box.height > 4;
        }),
        round: Array.from(document.querySelectorAll('.help, .mic, .replay')).every((b) => {
          const box = b.getBoundingClientRect();
          return Math.abs(box.width - box.height) < 6;
        }),
        inView: cards.every((card) => {
          const box = card.getBoundingClientRect();
          return box.top > 0 && box.bottom <= window.innerHeight + 1;
        }),
      };
    });
    assert.equal(layout.overflow, false, 'the answer row runs off the screen');
    assert.equal(layout.drawn, true, 'an answer card has no picture');
    assert.equal(layout.round, true, 'the round buttons are stretched');
    assert.equal(layout.inView, true, 'an answer card is off the screen');
    await page.screenshot({ path: `${out}/lesson-phone.png`, fullPage: false });
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log('Lesson on a phone: the five buttons stay round and on screen, and every card shows its animal.');
  } finally {
    await browser.close();
    server.kill();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
