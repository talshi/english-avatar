const fs = require('node:fs');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
  const t0 = Date.now();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: '/tmp/proto/video2', size: { width: 1280, height: 720 } },
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('file:///tmp/proto/characters.html');
  await page.waitForTimeout(400);
  const tPlay = Date.now();
  await page.evaluate(() => window.playTimeline());
  await page.waitForTimeout(7600);
  await page.screenshot({ path: '/tmp/proto/still-speaking.png' });
  await context.close();
  await browser.close();
  fs.writeFileSync('/tmp/proto/timing.json', JSON.stringify({ t0, tPlay, offsetSeconds: (tPlay - t0) / 1000 }));
  console.log('errors:', errors.join(' | ') || 'none', 'offset', (tPlay - t0) / 1000);
})();
