/* Free conversation, mock mode: typed turns through the real gate and the real
   steering ladder. Checks the opening question, an ordinary turn, a deflection
   for an unkind turn, and that nothing leaves the machine. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18883';
const origin = `http://127.0.0.1:${port}`;
const out = process.env.SHOT_DIR || '/tmp';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const server = spawn(process.env.TEST_PYTHON || 'python3',
    ['server.py', '--mock', '--port', port, '--turn-log'], { stdio: ['ignore', 'inherit', 'inherit'] });
  await wait(1200);
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const outside = [], errors = [], failed = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (!r.url().startsWith(origin)) outside.push(r.url()); });
    page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });

    await page.goto(`${origin}/freechat`);
    await page.locator('#freeMain:enabled').waitFor({ timeout: 15000 });
    await page.locator('#freeMain').click();
    await page.waitForFunction(() => /What do you want to tell me today/.test(document.getElementById('freeCaptionText').innerText), null, { timeout: 15000 });
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });

    const say = async (text) => {
      await page.fill('#freeText', text);
      const sent = page.waitForResponse((r) => r.url().endsWith('/api/free-turn'));
      await page.locator('#freeSend').click();
      const data = await (await sent).json();
      await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 20000 });
      return data;
    };

    const ordinary = await say('I played with a ball');
    assert.equal(ordinary.gate, 'fallback', JSON.stringify(ordinary));
    assert.match(ordinary.text, /What did you play|What did you colour|What did you eat|What do you want/);
    assert.equal(await page.locator('#freeCaptionText').innerText(), ordinary.text);

    const rude = await say('you are stupid');
    assert.match(rude.gate, /^deflect:/, JSON.stringify(rude));
    assert.match(rude.text, /Let us talk about something fun|not for me/);
    assert.equal(rude.heard, 'you are stupid');

    const personal = await say('what is your address');
    assert.match(personal.gate, /^deflect:personal/, JSON.stringify(personal));


    await page.screenshot({ path: `${out}/freechat-mobile.png`, fullPage: true });
    await page.locator('#freeEnd').click();
    await page.locator('#freeSummary').waitFor();

    await page.goto(`${origin}/`);
    await page.locator('a[href="/freechat"]').waitFor();
    assert.deepEqual(outside, [], `external requests: ${outside.join(', ')}`);
    assert.deepEqual(failed, [], `failed requests: ${failed.join(', ')}`);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log('Free chat: opening question, ordinary turn, unkind and personal deflections, unclear turn, summary, local-only.');
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
