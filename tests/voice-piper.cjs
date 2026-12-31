/* Piper voice: the alternative to Kokoro. A typed turn must come back spoken, and
   the timing line must show the first sound arriving quickly. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18916';
const origin = `http://127.0.0.1:${port}`;
const model = process.env.PIPER_MODEL || '/tmp/piper-voices/en_US-amy-medium.onnx';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  if (!fs.existsSync(model)) {
    console.log(`Skipped: no Piper voice at ${model}`);
    return;
  }
  const server = spawn(process.env.TEST_PYTHON || 'python3',
    ['server.py', '--port', port, '--tts-piper-model', model, '--turn-log'],
    { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  server.stdout.on('data', (chunk) => { out += chunk.toString(); });
  server.stderr.on('data', (chunk) => { out += chunk.toString(); });
  for (let attempt = 0; attempt < 160; attempt += 1) {
    if (out.includes('Voice mode')) break;
    await wait(500);
  }
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required',
      '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone'] });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      window.played = [];
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        this.addEventListener('playing', () => window.played.push(this.duration || 0), { once: true });
        return play.call(this);
      };
    });
    await page.goto(`${origin}/freechat`);
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 20000 });
    await page.locator('#freeMain').click();
    await page.waitForFunction(() => window.played.length >= 1, null, { timeout: 60000 });
    const played = await page.evaluate(() => window.played.slice());
    assert.ok(played[0] > 0.4, `first clip was ${played[0]}s`);
    const caption = await page.locator('#freeCaptionText').innerText();
    assert.ok(caption.trim().length > 10, `caption: ${caption}`);
    // The timing line is printed once the whole reply has been spoken, which can be a
    // moment after the first sound starts.
    for (let attempt = 0; attempt < 40 && !out.includes('first audio'); attempt += 1) await wait(100);
    const timing = out.split('\n').filter((row) => row.includes('[timing]')).pop() || '';
    const first = Number((timing.match(/first audio (\d+)ms/) || [])[1] || 0);
    assert.ok(first > 0 && first < 1500, `first audio ${first}ms in: ${timing}`);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log(`Piper voice: the reply was spoken and played (${played[0].toFixed(1)}s first clip); ${timing.trim()}`);
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
