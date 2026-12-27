const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
(async () => {
  const code = fs.readFileSync(path.join(__dirname, '../web/voice-activity.js')).toString('base64');
  const { VoiceActivity } = await import(`data:text/javascript;base64,${code}`);
  for (const rate of [16000, 44100, 48000]) {
    const detector = new VoiceActivity(rate);
    const block = (amplitude) => Float32Array.from({length: Math.round(rate * .02)}, (_, i) => amplitude * Math.sin(i * .17));
    const say = (n, amp) => Array.from({length:n}, () => detector.push(block(amp)));
    assert.ok(say(100,.002).every(x=>!x));
    assert.ok(say(2,.08).every(x=>!x)); // isolated knock
    assert.ok(say(80,.001).every(x=>!x));
    assert.ok(say(4,.05).every(x=>!x));
    assert.ok(say(1,.002).every(x=>!x)); // a short gap within a syllable
    assert.ok(say(5,.05).every(x=>!x));
    assert.ok(say(23,.001).every(x=>!x)); // child's brief pause, not an endpoint
    assert.ok(say(9,.05).every(x=>!x));
    assert.ok(say(37,.001).every(x=>!x));
    const [completed] = say(1,.001);
    assert.ok(completed?.length > 35 && completed.length < 80);
    assert.ok(say(100,.05).every(x=>!x)); // cannot submit a second turn on same gate
    detector.reset();
    let limit = null;
    for (let i=0;i<420 && !limit;i++) limit=detector.push(block(.04));
    assert.ok(limit.length <= 400);
  }
  console.log('Voice activity: pauses, noise, minimum speech, one result and maximum clip length at 16/44.1/48 kHz');
})().catch(e=>{console.error(e);process.exitCode=1});
