/* Checks the 3D Pipkin inside the lesson stage: it mounts over the drawn character,
   lines up at both breakpoints, and the plain page is untouched.
   Run with NODE_PATH pointing to an installed playwright and CHROME_BIN to Chromium. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = process.env.STAGE_PORT || '18863';
const address = `http://127.0.0.1:${port}`;
const out = process.env.SHOT_DIR || '/tmp';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const server = spawn(process.env.TEST_PYTHON || 'python3', ['server.py', '--port', port, '--mock'], {
    cwd: `${__dirname}/..`, stdio: ['ignore', 'ignore', 'inherit'],
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (let i = 0; i < 120; ++i) {
      try { if ((await fetch(`${address}/api/config`)).ok) break; } catch {}
      if (i === 119) throw new Error('server not ready');
      await wait(100);
    }

    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const external = [];
    const errors = [];
    page.on('request', (request) => {
      const url = request.url();
      if (!url.startsWith(address) && !url.startsWith('data:') && !url.startsWith('blob:')) external.push(url);
    });
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto(`${address}/?avatar=3d`);
    await page.waitForSelector('.stage[data-avatar="3d"] canvas', { timeout: 40000 });
    await wait(1200);

    const geometry = await page.evaluate(() => {
      const slot = document.querySelector('.pipkin3d-slot');
      const stage = document.querySelector('.stage');
      const pipkin = document.querySelector('svg.actors g.pipkin');
      const s = slot.getBoundingClientRect();
      const f = stage.getBoundingClientRect();
      return {
        slot: { w: Math.round(s.width), h: Math.round(s.height), left: Math.round(s.left - f.left), top: Math.round(s.top - f.top) },
        stage: { w: Math.round(f.width), h: Math.round(f.height) },
        canvas: { w: slot.querySelector('canvas').width, h: slot.querySelector('canvas').height },
        drawnHidden: getComputedStyle(pipkin).visibility === 'hidden',
        insideStage: s.left >= f.left - 2 && s.right <= f.right + 2 && s.top >= f.top - 2 && s.bottom <= f.bottom + 2,
      };
    });
    assert.ok(geometry.slot.w > 40 && geometry.slot.h > 40, `slot too small: ${JSON.stringify(geometry)}`);
    assert.ok(geometry.canvas.w > 40 && geometry.canvas.h > 40, `canvas not sized: ${JSON.stringify(geometry)}`);
    assert.equal(geometry.drawnHidden, true, 'the drawn Pipkin should be hidden when the 3D one is on');
    assert.equal(geometry.insideStage, true, `the 3D slot should sit inside the stage: ${JSON.stringify(geometry)}`);
    await page.screenshot({ path: `${out}/stage3d-mobile.png` });

    await page.setViewportSize({ width: 1050, height: 800 });
    await wait(900);
    const wide = await page.evaluate(() => {
      const slot = document.querySelector('.pipkin3d-slot').getBoundingClientRect();
      const stage = document.querySelector('.stage').getBoundingClientRect();
      return { w: Math.round(slot.width), h: Math.round(slot.height), inside: slot.left >= stage.left - 2 && slot.right <= stage.right + 2 };
    });
    assert.ok(wide.w > 60 && wide.inside, `wide layout broke: ${JSON.stringify(wide)}`);
    await page.screenshot({ path: `${out}/stage3d-wide.png` });

    const stats = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await stats.goto(`${address}/?avatar=3d&stats=1`);
    await stats.waitForSelector('.pipkin3d-stats', { timeout: 40000 });
    await wait(2200);
    const readout = await stats.evaluate(() => document.querySelector('.pipkin3d-stats').textContent);
    assert.match(readout, /ms median/, `readout missing: ${readout}`);
    await stats.screenshot({ path: `${out}/stage3d-stats.png` });
    await stats.close();

    // The character speaks: the page narrator must hand its mouth signal to the 3D jaw.
    const mouth = await page.evaluate(() => {
      const handle = window.__stage3d;
      handle.setMouth(0);
      const closed = handle.viewer.hasMouth;
      handle.setMouth(1);
      return { hasMouth: closed, wired: document.querySelector('.stage').dataset.mouth };
    });
    assert.equal(mouth.hasMouth, true, 'the model should expose a jaw');
    assert.equal(mouth.wired, '3d', 'the page narrator should hand its mouth signal to the 3D character');
    await wait(400);
    await page.screenshot({ path: `${out}/stage3d-mouth.png` });
    await page.evaluate(() => window.__stage3d.setMouth(0));

    const plain = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await plain.goto(`${address}/`);
    await wait(1200);
    const untouched = await plain.evaluate(() => ({
      canvas: !!document.querySelector('.stage canvas'),
      drawnVisible: getComputedStyle(document.querySelector('svg.actors g.pipkin')).visibility !== 'hidden',
      requests: performance.getEntriesByType('resource').filter((r) => /three|pipkin|glb/.test(r.name)).length,
    }));
    assert.equal(untouched.canvas, false, 'the plain page must not load the 3D avatar');
    assert.equal(untouched.drawnVisible, true, 'the plain page must keep the drawn Pipkin');
    assert.equal(untouched.requests, 0, 'the plain page must not fetch the model or three.js');
    await plain.close();

    assert.deepEqual(external, [], `external requests: ${external.join(', ')}`);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log(JSON.stringify({ ok: true, geometry, wide, mouth, untouched }, null, 2));
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
