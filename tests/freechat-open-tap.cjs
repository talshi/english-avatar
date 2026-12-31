/* Open microphone, the way a child actually uses it: the button must not look
   like press-to-talk while the mic is already open, and tapping it must send the
   turn instead of quietly doing nothing. Real capture path, fake microphone. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18910';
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
    await context.addInitScript(() => localStorage.setItem('pocket-english:mic-mode', 'handsfree'));
    const page = await context.newPage();
    const errors = [], turns = [], statuses = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (r.url().includes('/api/free-turn')) turns.push((r.postDataBuffer() || { length: 0 }).length); });
    page.on('response', (r) => { if (r.url().includes('/api/free-turn')) statuses.push(r.status()); });

    await page.goto(`${origin}/freechat`);
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 20000 });
    assert.equal(await page.locator('#freeMicMode').inputValue(), 'handsfree');

    // Start: the mic opens and the button stops offering press-to-talk.
    await page.locator('#freeMain').click();
    await page.waitForFunction(() => !document.getElementById('freeMicStatus').hidden, null, { timeout: 20000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 60000 });
    // While the mic is open the button means "I am done", not "press and talk".
    const locale = await (await page.request.get(`${origin}/locale.js`)).text();
    const value = (key) => locale.match(new RegExp(`${key}: \\['([^']*)'`))[1];
    await page.waitForFunction((expected) => document.getElementById('freeMain').innerText.trim() === expected,
      value('doneSpeaking').trim(), { timeout: 30000 }).catch(() => {});
    const readyLabel = (await page.locator('#freeMain').innerText()).trim();
    assert.equal(readyLabel, value('doneSpeaking').trim(), 'the button still offers press-to-talk while the mic is open');
    assert.notEqual(readyLabel, value('talkButton').trim());
    await page.screenshot({ path: `${out}/freechat-open-mic-ready.png`, fullPage: true });

    // Tapping it with the mic open sends the turn: it must not be a dead button.
    await page.waitForFunction(() => document.body.dataset.state === 'ready' && document.body.dataset.gate === 'armed', null, { timeout: 60000 });
    await wait(1200);
    console.log('DBG', JSON.stringify(await page.evaluate(() => ({
      gate: document.body.dataset.gate, state: document.body.dataset.state,
      label: document.getElementById('freeMain').innerText.trim(),
      notice: document.getElementById('freeNotice').innerText,
      status: document.getElementById('freeMicStatus').innerText,
    }))));
    const before = turns.length;
    await page.locator('#freeMain').click();
    await page.waitForFunction(() => ['ready', 'end', 'thinking'].includes(document.body.dataset.state), null, { timeout: 30000 });
    await wait(2500);
    assert.ok(turns.length > before, 'tapping the button with the open mic sent nothing');
    assert.ok(turns[turns.length - 1] >= 6400, `the tapped turn was ${turns[turns.length - 1]} bytes`);
    assert.equal(statuses[statuses.length - 1], 200);
    assert.equal(await page.evaluate(() => document.getElementById('freeMicStatus').hidden), false);

    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log('Open microphone: the button reads "done speaking" while the mic is open, and tapping it sends the turn.');
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
