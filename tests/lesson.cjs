/* The animal guessing game, played the way a child would: start, ask for help once,
   then answer every round. Checks the flow, the reveal and the parent summary. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18920';
const origin = `http://127.0.0.1:${port}`;
const out = process.env.SHOT_DIR || '/tmp';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const server = spawn(process.env.TEST_PYTHON || 'python3', ['server.py', '--port', port], { stdio: ['ignore', 'pipe', 'pipe'] });
  let started = '';
  server.stdout.on('data', (c) => { started += c.toString(); });
  for (let i = 0; i < 160 && !started.includes('Voice mode'); i += 1) await wait(500);
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${origin}/lesson`);
    await page.locator('#startButton').click();
    const script = await (await page.request.get(`${origin}/lesson.json`)).json();

    for (let round = 0; round < script.animals.length; round += 1) {
      const animal = script.animals[round];
      // Wait for the answer buttons of this round.
      await page.waitForSelector('.answer', { timeout: 30000 });
      if (round === 0) {
        // Ask for help once: Nili translates, then Pipkin repeats the clue.
        await page.locator('.help').click();
        await page.waitForFunction(() => window.lessonState.busy === false, null, { timeout: 30000 });
        await page.screenshot({ path: `${out}/lesson-help.png` });
      }
      await page.waitForFunction(() => window.lessonState.busy === false, null, { timeout: 30000 });
      await page.locator(`.answer[data-id="${animal.id}"]`).click();
      await page.waitForSelector('#reveal.on', { timeout: 30000 });
      if (round === 0) await page.screenshot({ path: `${out}/lesson-reveal.png` });
      await page.waitForFunction(() => !document.getElementById('reveal').classList.contains('on'), null, { timeout: 20000 });
    }
    await page.waitForSelector('#summary.on', { timeout: 40000 });
    const summary = await page.locator('#summaryList').innerText();
    const note = await page.locator('#summaryNote').innerText();
    assert.match(summary, /cat/); assert.match(summary, /bird/);
    assert.ok(note.length > 5, `note: ${note}`);
    await page.screenshot({ path: `${out}/lesson-summary.png` });
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log(`Lesson: five rounds played, help used once, words in the summary: ${summary.replace(/\n/g, ', ')} | ${note}`);
  } finally {
    await browser.close();
    server.kill();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
