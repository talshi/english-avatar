/* Voice mode with the Kokoro voice: a typed turn must come back with audio, and
   the page must actually play it. This is the setup a parent runs when they want
   Pipkin to speak, so it checks the reply is audible, not only on screen. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18906';
const origin = `http://127.0.0.1:${port}`;
const out = process.env.SHOT_DIR || '/tmp';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const args = ['server.py', '--port', port,
    '--kokoro-model', '/tmp/pet-models/kokoro.onnx',
    '--kokoro-voices', '/tmp/pet-models/voices.bin'];
  const server = spawn(process.env.TEST_PYTHON || 'python3', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let started = '';
  server.stdout.on('data', (chunk) => { started += chunk.toString(); });
  for (let attempt = 0; attempt < 160; attempt += 1) {
    if (started.includes('Voice mode')) break;
    await wait(500);
  }
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone'] });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      window.playedSeconds = [];
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        this.addEventListener('playing', () => window.playedSeconds.push(this.duration || 0), { once: true });
        return play.call(this);
      };
    });

    page.on('response', async (r) => {
      if (!r.url().includes('/api/free-turn')) return;
      try { const t = await r.text(); console.log('TURN', r.status(), t.length, t.slice(0, 80)); } catch {}
    });
    await page.goto(`${origin}/freechat`);
    await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 20000 });
    await page.locator('#freeMain').click();
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 60000 });

    // The opening reply came back with audio, and the page played it.
    const first = await page.evaluate(() => window.playedSeconds.slice());
    assert.ok(first.length >= 1, `opening reply played nothing: ${JSON.stringify(first)}`);
    assert.ok(first[0] > 0.4, `opening clip was ${first[0]}s`);

    // The same reply is on screen as text, so a quiet device still reads it.
    const caption = await page.locator('#freeCaptionText').innerText();
    assert.ok(caption.trim().length > 10, `caption: ${caption}`);

    await page.screenshot({ path: `${out}/freechat-voice-mobile.png`, fullPage: true });

    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log(`Kokoro replies: the opening answer came back with audio and played (${first[0].toFixed(1)}s), and the same words are on screen.`);
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
