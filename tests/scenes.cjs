/* All seven A1 scenes in one run: the shared scene page is used by every scene,
   so this walks each one far enough to prove the page still works everywhere.
   Per scene: it opens, its own title is in the tab, the first line plays, one
   accepted turn moves it to the second beat, and nothing leaves the page. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const port = '18902';
const origin = `http://127.0.0.1:${port}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// route, scene id, and one turn the matcher should accept at the first beat
const scenes = [
  ['/cafe', 'cafe', 'can I have some water, please'],
  ['/map', 'map', "where's the bus stop"],
  ['/weather', 'weather', 'what is the weather like'],
  ['/ache', 'ache', "what's the matter"],
  ['/trip', 'trip', 'here it is cloudy'],
  ['/invite', 'invite', 'when is the picnic'],
  ['/day', 'day', 'first, she gets a bottle'],
];
const chain = ['/cafe', '/map', '/weather', '/ache', '/trip', '/invite', '/day'];

async function main() {
  const server = spawn(process.env.TEST_PYTHON || 'python3',
    ['server.py', '--mock', '--port', port], { stdio: ['ignore', 'inherit', 'inherit'] });
  await wait(1200);
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const outside = [], errors = [], failed = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (!r.url().startsWith(origin)) outside.push(r.url()); });
    page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });

    for (const [route, id, turn] of scenes) {
      const scene = await (await page.request.get(`${origin}/scene-${id}.json`)).json();
      const first = scene.beats[0].text;
      const second = scene.beats[1].text;

      await page.goto(`${origin}${route}`);
      await page.waitForFunction(() => document.body.dataset.state === 'intro', null, { timeout: 15000 });

      // The scene owns the tab title, and it is not another scene's title.
      const title = await page.title();
      assert.match(title, /פּוֹקֶט/, `${route} title: ${title}`);
      if (id !== 'cafe') assert.doesNotMatch(title, /בֵּית קָפֶה/, `${route} kept the cafe title`);

      await page.locator('#sceneMain').click();
      await page.waitForFunction((text) => document.getElementById('sceneCaptionText').innerText.includes(text),
        first, { timeout: 20000 });
      await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 20000 });
      assert.equal(await page.evaluate(() => document.body.dataset.scene), id);

      await page.fill('#sceneText', turn);
      const sent = page.waitForResponse((r) => r.url().endsWith('/api/scene-turn'));
      await page.locator('#sceneSend').click();
      const data = await (await sent).json();
      assert.notEqual(data.intent, 'other', `${route} did not accept "${turn}"`);
      await page.waitForFunction((text) => document.getElementById('sceneCaptionText').innerText.includes(text),
        second, { timeout: 20000 });
      await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 20000 });
      assert.equal(await page.evaluate(() => document.body.dataset.beat), scene.beats[1].id);
    }

    // The next-scene links form one path through the seven, ending back at the list.
    const path = [];
    for (const id of ['cafe', 'map', 'weather', 'ache', 'trip', 'invite', 'day']) {
      const scene = await (await page.request.get(`${origin}/scene-${id}.json`)).json();
      path.push(scene.next.href);
    }
    assert.deepEqual(path, [...chain.slice(1), '/']);

    assert.deepEqual(outside, [], `external requests: ${outside.join(', ')}`);
    assert.deepEqual(failed, [], `failed requests: ${failed.join(', ')}`);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log('All seven scenes: each opens with its own title and first line, one turn moves it on, next-scene path is whole, local-only.');
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
