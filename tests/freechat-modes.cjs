/* Both microphone modes on the free conversation: press-and-talk stays the
   default, and open microphone keeps the mic connected and ends the turn itself.
   Uses Chromium's fake microphone so the real capture path runs. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18909';
const origin = `http://127.0.0.1:${port}`;
const out = process.env.SHOT_DIR || '/tmp';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const server = spawn(process.env.TEST_PYTHON || 'python3', ['server.py', '--port', port],
    { stdio: ['ignore', 'pipe', 'pipe'] });
  let started = '';
  server.stdout.on('data', (chunk) => { started += chunk.toString(); });
  for (let attempt = 0; attempt < 160; attempt += 1) {
    if (started.includes('Voice mode')) break;
    await wait(500);
  }
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone'] });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto(`${origin}/freechat`);
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 20000 });

    // Press and talk is the default and the switch offers both modes.
    assert.equal(await page.locator('#freeMicMode').inputValue(), 'ptt');
    const options = await page.locator('#freeMicMode option').evaluateAll((els) => els.map((el) => el.value));
    assert.deepEqual(options, ['ptt', 'handsfree']);

    // Switching to open microphone opens the mic and says so.
    await page.selectOption('#freeMicMode', 'handsfree');
    await page.waitForFunction(() => !document.getElementById('freeMicStatus').hidden, null, { timeout: 20000 });
    assert.equal(await page.evaluate(() => localStorage.getItem('pocket-english:mic-mode')), 'handsfree');
    // The status line does not repeat the option's words, and the footer no longer
    // claims there is no microphone.
    const status = await page.locator('#freeMicStatus').innerText();
    const option = await page.locator('#freeMicMode option[value="handsfree"]').innerText();
    assert.notEqual(status.trim(), option.trim(), 'the status repeats the option label');
    const footer = await page.locator('footer').innerText();
    assert.doesNotMatch(footer, /אֵין מִיקְרוֹפוֹן/, `footer: ${footer}`);

    // With headphones the gate stays armed while Pipkin speaks, so the child can interrupt.
    assert.equal(await page.evaluate(() => document.body.dataset.gate), 'off');
    await page.locator('#freeHeadphones').check();
    assert.equal(await page.evaluate(() => localStorage.getItem('pocket-english:barge-in')), '1');
    await page.screenshot({ path: `${out}/freechat-open-mic-mobile.png`, fullPage: true });

    // The opening turn still happens with the mic open.
    await page.locator('#freeMain').click();
    await page.waitForFunction(() => document.getElementById('freeCaptionText').innerText.trim().length > 0, null, { timeout: 60000 });

    // The choice is remembered on the next visit.
    await page.reload();
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 20000 });
    assert.equal(await page.locator('#freeMicMode').inputValue(), 'handsfree');

    // Back to press and talk closes the open microphone.
    await page.selectOption('#freeMicMode', 'ptt');
    await page.waitForFunction(() => document.getElementById('freeMicStatus').hidden, null, { timeout: 20000 });
    assert.equal(await page.evaluate(() => localStorage.getItem('pocket-english:mic-mode')), 'ptt');

    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log('Microphone modes: press-and-talk is the default, open microphone opens the mic and says so, the choice is remembered, and switching back closes it.');
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
