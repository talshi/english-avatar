/* A child who says nothing: after a short wait the Hebrew line comes without being
   asked for, and the summary counts it as help. Mock mode, so no voice service needed. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18934';
const origin = `http://127.0.0.1:${port}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const server = spawn('python3', ['server.py', '--port', port, '--mock'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let started = '';
  server.stdout.on('data', (c) => { started += c.toString(); });
  for (let i = 0; i < 160 && !started.includes('Mock mode'); i += 1) await wait(500);
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${origin}/lesson`);
    await page.locator('#startButton').click();
    await page.waitForSelector('.answer', { timeout: 40000 });

    // Say nothing at all. The Hebrew line should arrive on its own.
    await page.waitForFunction(() => document.getElementById('heBubble').classList.contains('on'), null, { timeout: 25000 });
    const hebrew = await page.locator('#heBubble').innerText();
    assert.ok(hebrew.trim().length > 5, `hebrew bubble: ${hebrew}`);

    // Finish the lesson so the summary can be checked.
    const script = await (await page.request.get(`${origin}/lesson.json`)).json();
    for (const animal of script.animals) {
      await page.waitForFunction(() => window.lessonState.busy === false, null, { timeout: 40000 });
      await page.locator(`.answer[data-id="${animal.id}"]`).click();
      await page.waitForFunction(() => !document.getElementById('reveal').classList.contains('on'), null, { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(300);
    }
    await page.waitForSelector('#summary.on', { timeout: 40000 });
    const note = await page.locator('#summaryNote').innerText();
    assert.match(note, /תרגום/, `note: ${note}`);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log(`Patience: the Hebrew line came on its own after a pause (${hebrew.trim().slice(0, 24)}...), and the summary counted it: ${note}`);
  } finally {
    await browser.close();
    server.kill();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
