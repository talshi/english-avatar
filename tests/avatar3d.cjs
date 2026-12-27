/* Checks the 3D Pipkin preview: model loads, animation runs, no external requests.
   Run with NODE_PATH pointing to an installed playwright and CHROME_BIN to Chromium. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = process.env.PREVIEW_PORT || '18903';
const address = `http://127.0.0.1:${port}`;
const out = process.env.SHOT_DIR || '/tmp';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const server = spawn('python3', ['-m', 'http.server', port, '--bind', '127.0.0.1'], {
    cwd: `${__dirname}/../web`, stdio: ['ignore', 'ignore', 'inherit'],
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (let i = 0; i < 100; ++i) {
      try { if ((await fetch(`${address}/avatar3d.html`)).ok) break; } catch {}
      if (i === 99) throw new Error('preview server not ready');
      await wait(100);
    }
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const requests = [];
    page.on('request', (request) => requests.push(request.url()));
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto(`${address}/avatar3d.html`);
    await page.waitForFunction(() => window.__pipkinStats || window.__pipkinError, null, { timeout: 30000 });
    const failure = await page.evaluate(() => window.__pipkinError || null);
    assert.equal(failure, null, `preview failed: ${failure}`);
    await wait(3000);
    const stats = await page.evaluate(() => window.__pipkinStats);
    assert.ok(stats && stats.frames > 10, `too few frames: ${JSON.stringify(stats)}`);
    assert.ok(stats.triangles > 1000, `model looks empty: ${JSON.stringify(stats)}`);

    const external = requests.filter((url) => !url.startsWith(address) && !url.startsWith('data:') && !url.startsWith('blob:'));
    assert.deepEqual(external, [], `external requests: ${external.join(', ')}`);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);

    await page.screenshot({ path: `${out}/avatar3d-mobile.png` });
    await page.setViewportSize({ width: 1050, height: 800 });
    await wait(800);
    await page.screenshot({ path: `${out}/avatar3d-wide.png` });

    console.log(JSON.stringify({ ok: true, stats, requests: requests.length, external: external.length }, null, 2));
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
