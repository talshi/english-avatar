const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const voice = process.env.TEST_MODE === 'voice';
const port = voice ? 18864 : 18863;
const origin = `http://127.0.0.1:${port}`;
const args = ['server.py', '--port', String(port)];
if (!voice) args.push('--mock');
else {
  if (process.env.MODEL_DIR) args.push('--model-dir',process.env.MODEL_DIR);
  if (process.env.STT_WINDOW) args.push('--stt-window',process.env.STT_WINDOW);
}
const server = spawn(process.env.TEST_PYTHON || 'python3', args, { stdio:['ignore','inherit','inherit'] });
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  for(let i=0;i<180;i++) {
    try { if ((await fetch(`${origin}/api/config`)).ok) break; } catch {}
    if(i===179) throw Error('missing server');
    await wait(100);
  }
  const launch = { executablePath: process.env.CHROME_BIN, args:['--no-sandbox','--autoplay-policy=no-user-gesture-required'] };
  if (voice) launch.args.push('--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-audio-capture=${process.env.MIC_WAV}`);
  const browser = await chromium.launch(launch);
  try {
    const page = await browser.newPage({viewport:{width:1170,height:980}, permissions:voice?['microphone']:[]});
    const outside = [], errors = [];
    page.on('request',(r)=>{ if(!r.url().startsWith(origin)) outside.push(r.url()); });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if(m.type()==='error') errors.push(m.text()); });
    if(!voice) await page.addInitScript(() => {
      const original = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () { this.playbackRate = 2.5; return original.call(this); };
    });
    const state = (p) => page.locator(`body[data-state=${p}]`).waitFor();
    const press = () => page.locator('#primary').click();
    const ready = async () => { await state('ready'); return page.locator('#captionText').innerText(); };
    const launchChat = async () => { await page.goto(origin); await page.locator('#primary:enabled').waitFor(); await press(); assert.match(await ready(), /Can you say hello/); };
    // P05: the chat opens with a greeting and a name before the questions start.
    const openChat = async (mode) => {
      await launchChat();
      await answer(mode); assert.match(await ready(), /what is your name/);
      await answer(mode);
    };
    const answer = async (value = 'correct', option = '') => {
      if(!voice) { await page.selectOption('#mockCase', value); if(option) await page.selectOption('#mockOption',option); }
      await press(); await state('listening'); if(voice) await wait(Number(process.env.MIC_MS || 4300));
      const sent = page.waitForResponse(r=>r.url().endsWith('/api/chat-turn'));
      await press(); if (!voice) await state('thinking');
      const res = await sent;
      const data = await res.json();
      return data;
    };
    await page.goto(origin); await page.locator('#primary:enabled').waitFor();
    assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
    assert.equal(await page.locator('html').getAttribute('lang'),'he');
    if(!voice) {
      await page.screenshot({path:`${process.env.SHOT_DIR||'/tmp'}/chat-hebrew-opening.png`,fullPage:true});
      await page.locator('#langToggle').click();
      assert.equal(await page.locator('html').getAttribute('lang'),'en');
      assert.equal(await page.locator('#primaryText').innerText(),'Start a chat');
      await page.reload(); await page.locator('#primary:enabled').waitFor();
      assert.equal(await page.locator('html').getAttribute('lang'),'en');
      await page.locator('#langToggle').click();
    }
    await openChat('correct');
    if(voice) {
      const data = await answer();
      assert.equal(data.route,'voice');
      assert.equal(data.result, 'correct', JSON.stringify(data));
      assert.equal(data.option, 'dog', JSON.stringify(data));
      if (process.env.EXPECT_WINDOW) assert.equal(data.sttWindow, process.env.EXPECT_WINDOW, JSON.stringify(data));
      assert.deepEqual(Object.keys(data).sort(), ['clip','option','result','route','sttMs','sttWindow'].sort());
      await page.getByText('You like dogs! I like to watch them run.',{exact:true}).waitFor();
      assert.match(await ready(), /Can a dog run/);
      await page.locator('#endNow').click(); await state('end');
      assert.match(await page.locator('#metrics').innerText(), /חציון של \d+\.\d+ שניות/);
      console.log('Synthetic mic -> real Whisper -> named acknowledgement -> dog follow-up:', data, await page.locator('#metrics').innerText());
    } else {
      await page.screenshot({path:`${process.env.SHOT_DIR||'/tmp'}/chat-hebrew-first-question.png`,fullPage:true});
      let data = await answer('correct','dog');
      assert.equal(data.option,'dog');
      await page.getByText('You like dogs! I like to watch them run.',{exact:true}).waitFor();
      assert.match(await ready(), /Can a dog run/);
      await answer('correct');
      assert.match(await ready(), /What animal is this/); // two accepted voice turns -> word question
      await answer('other'); assert.equal(await ready(), 'What is this?');
      await answer('other'); await ready(); assert.equal(await page.locator('#choices').isVisible(), true);
      await page.locator('#hint').click(); assert.match(await page.locator('#hintCard').innerText(),/חַיָּה/);
      await page.getByRole('button',{name:'dog',exact:true}).click();
      assert.match(await ready(), /Look! Is this a cat/); // two known alternatives -> supported question
      await answer('unclear'); await ready(); assert.equal(await page.locator('#choices').isVisible(), false);
      await answer('unclear'); await ready(); assert.equal(await page.locator('#choices').isVisible(), true);
      await page.setViewportSize({width:390,height:844});
      await page.screenshot({path:`${process.env.SHOT_DIR||'/tmp'}/chat-hebrew-mobile.png`,fullPage:true});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
      await page.locator('#endNow').click(); await state('end');
      assert.ok((await page.evaluate(()=>JSON.stringify(localStorage))).includes('chat-summary'));
      assert.match(await page.locator('#metrics').innerText(),/לא הופעל מיקרופון/);
      await page.reload(); await page.locator('#summary').waitFor();
      await page.locator('#clearSummary').click(); assert.ok(await page.locator('#summary').isHidden());
      await openChat('correct');
      data = await answer('correct','cat'); assert.equal(data.option,'cat');
      await page.getByText('You like cats! I like how they jump.',{exact:true}).waitFor();
      assert.match(await ready(), /Can a cat jump/);
      await page.locator('a[href="/shop"]').click(); await page.locator('#primary:enabled').waitFor();
      assert.match(page.url(), /\/shop$/);
      assert.equal(await page.locator('html').getAttribute('lang'),'he');
      assert.equal(await page.locator('#primaryText').innerText(),'מַתְחִילִים');
      const tested = await fetch(`${origin}/api/next-question`,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({ids:['pet-pick','dog-phrase'],reason:'same'})});
      assert.equal(tested.status,400);
      console.log('Default Hebrew, language persistence, two branch answers, specific acknowledgments, up/down adaptation, hint, summary and secondary shop passed.');
    }
    assert.deepEqual(errors,[]); assert.deepEqual(outside,[]);
  } finally { await browser.close(); }
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.kill());
