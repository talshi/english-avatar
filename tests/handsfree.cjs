const assert = require('node:assert/strict');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const voice = process.env.TEST_MODE === 'voice';
const port = voice ? 18873 : 18872;
const origin = `http://127.0.0.1:${port}`;
const args = ['server.py','--port',String(port)];
if (!voice) args.push('--mock');
else if (process.env.MODEL_DIR) args.push('--model-dir', process.env.MODEL_DIR);
const server = spawn(process.env.TEST_PYTHON || 'python3',args,{stdio:'inherit'});
const delay = (n) => new Promise(resolve=>setTimeout(resolve,n));
const wave = fs.readFileSync('benchmarks/fixtures/pet-dog.wav').toString('base64');
async function main() {
  for (let i=0;i<180;i++) {
    try { if ((await fetch(`${origin}/api/config`)).ok) break; } catch {}
    if(i===179) throw Error('missing local server');
    await delay(100);
  }
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport:{width:390,height:844} });
    const posts = [], errors = [], outside = [];
    page.on('request', r => { if(r.url().endsWith('/api/chat-turn')) posts.push(r); if(!r.url().startsWith(origin)) outside.push(r.url()); });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if(m.type()==='error') errors.push(m.text()); });
    await page.addInitScript(({wave,voice}) => {
      window.capture = []; window.testHidden = false; window.deny = false;
      Object.defineProperty(document,'hidden',{get:()=>window.testHidden});
      navigator.mediaDevices.getUserMedia = async () => {
        if (window.deny) throw new DOMException('test permission denial', 'NotAllowedError');
        const ctx = new AudioContext(); await ctx.resume();
        const dest = ctx.createMediaStreamDestination();
        const spoken = await ctx.decodeAudioData(Uint8Array.from(atob(wave),c=>c.charCodeAt(0)).buffer);
        window.capture.push({ctx,dest,spoken});
        dest.stream.getAudioTracks()[0].addEventListener('ended', () => ctx.close());
        return dest.stream;
      };
      window.emitFixture = (which = 'speech') => {
        const {ctx,dest,spoken} = window.capture.at(-1);
        if (which==='speech') { const source=ctx.createBufferSource(); source.buffer=spoken; source.connect(dest); source.start(); return; }
        const o=ctx.createOscillator(), g=ctx.createGain();
        g.gain.value=which==='knock' ? .16 : .001; o.connect(g).connect(dest);
        o.start(); o.stop(ctx.currentTime+(which==='knock' ? .027 : .5));
      };
      if (!voice) {
        const play=HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play=function(){this.playbackRate=1.8;return play.call(this);};
      }
    },{wave,voice});
    const state = p => page.locator(`body[data-state=${p}]`).waitFor();
    const primary = page.locator('#primary');
    const mode = page.locator('#micMode');
    const tracks = () => page.evaluate(() => window.capture.map(x=>x.dest.stream.getTracks()[0].readyState));
    await page.goto(origin);
    assert.equal(await mode.inputValue(),'ptt');
    assert.deepEqual(await tracks(),[]);
    await mode.selectOption('handsfree');
    assert.deepEqual(await tracks(),[]); // selecting a preference does not request the mic
    await primary.click();
    // P05: the chat opens with a greeting, then a name, before the questions.
    await page.getByText('Can you say hello',{exact:false}).last().waitFor();
    const interrupt = page.locator('#primary:enabled');
    assert.equal(await interrupt.isVisible(),true);
    if (!voice) {
      // Feed noise while Pipkin is speaking. No reply upload is allowed before 'ready'.
      await page.evaluate(()=>window.emitFixture('noise'));
      await delay(100);
      assert.equal(posts.length,0);
    }
    await interrupt.click(); await state('ready');
    // Answer the greeting and the name through the same automatic microphone.
    for (let i = 0; i < 2; ++i) {
      const opening = page.waitForResponse(r=>r.url().endsWith('/api/chat-turn'));
      await page.evaluate(()=>window.emitFixture());
      await opening; await state('ready');
    }
    await page.getByText('Cat or dog',{exact:false}).last().waitFor();
    await state('ready');
    assert.equal(await page.locator('#micStatus').isVisible(),true);
    assert.deepEqual(await tracks(),['live']);
    assert.equal(posts.length,2);
    if (process.env.SHOT_DIR) await page.screenshot({path:`${process.env.SHOT_DIR}/hands-free-hebrew.png`,fullPage:true,animations:'disabled'});
    if (!voice) {
      await page.evaluate(()=>window.emitFixture('knock')); await delay(300);
      await page.evaluate(()=>window.emitFixture('noise')); await delay(850);
      assert.equal(posts.length,2);
      await page.selectOption('#mockOption','dog');
    }
    const response = page.waitForResponse(r=>r.url().endsWith('/api/chat-turn'));
    await page.evaluate(()=>window.emitFixture());
    const heard = await response;
    const data = await heard.json();
    assert.equal(data.route,voice?'voice':'mock',JSON.stringify(data));
    if (voice && data.result === 'unclear') {
      assert.equal(data.option,null);
      await page.getByText('Pick one for me. Do you like cats or dogs?',{exact:true}).waitFor();
    } else {
      assert.equal(data.result,'correct',JSON.stringify(data)); assert.equal(data.option,'dog');
      await page.getByText('Can a dog run?',{exact:true}).waitFor();
    }
    await state('ready');
    assert.deepEqual(await tracks(),['live']); assert.equal(posts.length,3);
    if (!voice) {
      // No action between the two turns, and the single browser track remains open.
      const second = page.waitForResponse(r=>r.url().endsWith('/api/chat-turn'));
      await page.evaluate(()=>window.emitFixture());
      const followUp = await (await second).json();
      assert.deepEqual([followUp.result,followUp.option],['correct','yes']);
      await state('ready'); assert.deepEqual(await tracks(),['live']);
    }
    await page.locator('#pauseMic').click(); assert.deepEqual(await tracks(),['ended']);
    await primary.click(); await page.locator('#pauseMic:enabled').waitFor(); await delay(250);
    assert.deepEqual(await tracks(),['ended','live']);
    await page.evaluate(()=>{window.testHidden=true;document.dispatchEvent(new Event('visibilitychange'));});
    assert.deepEqual(await tracks(),['ended','ended']);
    await page.evaluate(()=>{window.testHidden=false;document.dispatchEvent(new Event('visibilitychange'));});
    assert.deepEqual(await tracks(),['ended','ended']);
    await primary.click(); await delay(450);
    assert.deepEqual(await tracks(),['ended','ended','live']);
    await page.locator('#endNow').click(); await state('end');
    assert.deepEqual(await tracks(),['ended','ended','ended']);
    assert.equal(posts.length,voice?3:4);
    await page.reload(); assert.equal(await mode.inputValue(),'handsfree'); assert.deepEqual(await tracks(),[]);
    if (!voice) {
      await page.evaluate(()=>{window.deny=true;}); await primary.click(); await state('ready');
      // P05 opens with two spoken-only turns. Without a microphone each attempt lands in
      // support mode and moves on, so click through until a question with pictures appears.
      for (let i = 0; i < 4; ++i) {
        if (await page.evaluate(() => document.querySelectorAll('#choices button').length > 0)) break;
        if (await page.evaluate(() => !document.getElementById('skip').disabled)) await page.locator('#skip').click();
        else await primary.click();
        await state('ready');
      }
      await page.waitForFunction(() => document.querySelectorAll('#choices button').length > 0, null, { timeout: 25000 });
      await state('ready');
      assert.equal(await page.locator('#choices').isVisible(),true);
      assert.deepEqual(await tracks(),[]);
      await page.reload();
    }
    await mode.selectOption('ptt'); assert.deepEqual(await tracks(),[]);
    assert.deepEqual(outside,[]); assert.deepEqual(errors,[]);
    console.log('Hands-free: default PTT, explicit opt-in, prompt interrupt, automatic turn with correct branch or safe repair, pause/hidden/end, no remote requests',data);
  } finally { await browser.close(); }
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.kill());
