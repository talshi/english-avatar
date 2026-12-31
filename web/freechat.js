/* Free conversation with Pipkin: the child talks, Pipkin answers in one short
   sentence and asks one guiding question. Everything runs on the local machine.
   Nothing is saved, and no audio is ever stored. */
import { mountArt } from './art.js';
import { localize, tr } from './locale.js';
import { Mic } from './mic.js';
import { HandsFree, framesToPcm } from './handsfree.js';

const $ = (id) => document.getElementById(id);
const stage = document.querySelector('.talk-stage');
mountArt(stage);

const session = `s-${Math.random().toString(36).slice(2, 10)}`;
const view = { phase: 'intro', mode: '', mic: null, turns: 0, caption: '', notice: '', busy: false, typed: false,
  micMode: 'ptt', hands: null, handsOpening: null, armTimer: null, idleTimer: null, bargeIn: false };
let audioUrl = null;
let currentAudio = null;
let stopPlayback = null;
try { if (localStorage.getItem('pocket-english:mic-mode') === 'handsfree') view.micMode = 'handsfree'; } catch {}
const automatic = () => view.micMode === 'handsfree';
try { view.bargeIn = localStorage.getItem('pocket-english:barge-in') === '1'; } catch {}

function render() {
  const speaking = view.phase === 'speaking';
  $('freeHeading').textContent = tr(view.phase === 'intro' ? 'freeOpening' : speaking ? 'talkAsks' : 'talkReady');
  $('freeSubheading').textContent = tr(view.phase === 'intro' ? 'freeSub' : view.phase === 'end' ? 'talkEndSub' : 'talkReadyVoice');
  $('freeCaptionText').textContent = view.caption;
  $('freeNotice').textContent = view.notice ? tr(view.notice) : '';
  $('freeCount').textContent = view.turns ? `${view.turns}` : '';
  const main = $('freeMain');
  const micOpen = automatic() && view.hands?.active;
  main.textContent = tr(view.phase === 'intro' ? 'start'
    : view.phase === 'end' ? 'playAgain'
    : (view.phase === 'listening' || micOpen) ? 'doneSpeaking' : 'talkButton');
  main.disabled = view.busy || view.phase === 'speaking';
  $('freeSkip').hidden = view.phase === 'intro' || view.phase === 'end';
  $('freeMicMode').value = view.micMode;
  $('freeMicMode').disabled = view.phase === 'listening' || view.phase === 'thinking';
  $('freeMicStatus').hidden = !(automatic() && (view.hands?.active || view.handsOpening));
  $('freeMicStatus').textContent = tr(view.handsOpening ? 'micOpening' : 'micListening');
  $('freeHeadphonesLabel').hidden = !automatic();
  $('freeHeadphones').checked = view.bargeIn;
  document.body.dataset.gate = view.hands?.gate ? 'armed' : 'off';
  $('freeSkip').disabled = view.busy;
  $('freeEnd').hidden = view.phase === 'intro';
  $('freeSummary').hidden = view.phase !== 'end';
  // The typed answer is for testing, and for a device whose mic does not work.
  $('freeTyped').hidden = (view.mode !== 'mock' && !view.typed) || view.phase === 'end';
  document.body.dataset.state = view.phase;
}

function play(text, base64) {
  return new Promise((resolve) => {
    view.phase = 'speaking'; view.caption = text; render();
    let done = false;
    const finish = () => { if (!done) { done = true; stopPlayback = null; currentAudio = null; resolve(); } };
    stopPlayback = finish;
    if (!base64) { setTimeout(finish, Math.min(6000, 900 + text.length * 60)); return; }
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    audioUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
    const audio = new Audio(audioUrl);
    currentAudio = audio;
    audio.onended = finish;
    audio.onerror = () => setTimeout(finish, 1200);
    audio.play().catch(() => setTimeout(finish, 1200));
  });
}

/* Stop Pipkin mid-sentence: the child is talking over it. The rest of a
   streamed reply is dropped instead of played. */
function stopSpeaking() {
  view.interrupted = true;
  currentAudio?.pause();
  stopPlayback?.();
}

async function turn(payload, headers = {}) {
  view.busy = true; view.phase = 'thinking'; view.notice = ''; view.interrupted = false;
  const turnId = (view.turnId = (view.turnId || 0) + 1);
  let chain = Promise.resolve();
  let spoken = '';
  // A sentence is spoken the moment it arrives, in order, and only while this
  // turn is the current one: an interruption drops whatever is still queued.
  const say = (text, audio) => (view.interrupted || view.turnId !== turnId
    ? Promise.resolve() : play(text, audio));
  render();
  try {
    const response = await fetch('/api/free-turn', { method: 'POST', headers: { 'X-Session': session, ...headers }, body: payload });
    if (!response.ok) { view.notice = 'noSound'; return; }
    let final = null;
    const streamed = (response.headers.get('content-type') || '').includes('ndjson') && response.body;
    if (streamed) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let cut;
        while ((cut = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, cut).trim();
          buffer = buffer.slice(cut + 1);
          if (!line) continue;
          let item = null;
          try { item = JSON.parse(line); } catch { continue; }
          if (item.done) { final = item; continue; }
          if (!item.sentence) continue;
          spoken = `${spoken} ${item.sentence}`.trim();
          const so_far = spoken;
          const clip = item.audio;
          chain = chain.then(() => say(so_far, clip));
        }
      }
    } else {
      final = await response.json();
      spoken = final.text || '';
      if (spoken) chain = chain.then(() => say(spoken, final.audio));
    }
    if (!final) final = { text: spoken };
    if (final.gate === 'unclear') { view.notice = 'didNotHear'; }
    view.turns += final.gate === 'unclear' ? 0 : 1;
    if (automatic() && view.bargeIn && view.hands?.active) view.hands.arm();
    await chain;
    if (!view.caption && spoken) { view.caption = spoken; render(); }
  } catch {
    view.notice = 'noSound';
  } finally {
    view.busy = false; view.phase = view.phase === 'end' ? 'end' : 'ready'; render();
    // Open mic: listen again as soon as Pipkin has finished speaking.
    if (view.phase === 'ready') armHandsFree();
  }
}

async function start() {
  view.phase = 'ready'; view.turns = 0; view.caption = ''; view.typed = false; render();
  if (automatic()) await openHandsFree();
  await turn(JSON.stringify({ text: 'hello' }), { 'Content-Type': 'application/json' });
}

/* Stop the mic and send what it heard: used by the Done tap and by the time cap. */
async function finishTurn() {
  micBar(false);
  if (automatic()) { return; }   // open mic: the gate ends the turn, not a tap
  const wav = await view.mic?.stop();
  if (!wav) { view.phase = 'ready'; view.notice = 'didNotHear'; render(); return; }
  view.phase = 'thinking'; render();
  const pcm = wav instanceof Blob ? await wav.arrayBuffer() : wav;
  await turn(pcm, { 'Content-Type': 'application/octet-stream' });
}

/* A thin bar that drains while the child talks, so the recording limit is visible
   without any words. It only appears while the microphone is open. */
function micBar(listening) {
  const bar = $('freeMicBar');
  if (!bar) return;
  if (listening) {
    bar.hidden = false;
    bar.firstElementChild.style.animation = 'none';
    void bar.firstElementChild.offsetWidth;
    bar.firstElementChild.style.animation = '';
  } else {
    bar.hidden = true;
  }
}

/* Open microphone: the mic stays connected and the energy gate ends the turn
   after a short quiet, the same way the lesson conversation does it. */
function armHandsFree() {
  clearTimeout(view.armTimer); clearTimeout(view.idleTimer);
  if (!automatic() || !view.hands?.active || document.hidden) return;
  view.armTimer = setTimeout(() => { if (view.phase === 'ready' && !document.hidden) { view.hands.arm(); render(); } }, 160);
  view.idleTimer = setTimeout(() => { if (view.phase === 'ready') closeHandsFree('micPaused'); }, 60000);
}

function closeHandsFree(notice = '') {
  clearTimeout(view.armTimer); clearTimeout(view.idleTimer);
  view.hands?.close(); view.handsOpening = null;
  if (notice) view.notice = notice;
  render();
}

async function openHandsFree() {
  if (!automatic() || view.handsOpening || view.hands?.active || document.hidden) return false;
  const context = new AudioContext();
  view.hands ??= new HandsFree(context);
  const attempt = {};
  view.handsOpening = attempt;
  render();
  try {
    return await view.hands.open((frames, rate, quietMs) => {
      const interrupt = view.phase === 'speaking' && view.bargeIn;
      if ((view.phase === 'ready' || interrupt) && view.hands.active && !document.hidden) {
        if (interrupt) stopSpeaking();
        micBar(false);
        view.phase = 'thinking'; render();
        framesToPcm(frames, rate).then((pcm) => turn(pcm, { 'Content-Type': 'application/octet-stream', 'X-Gate-Ms': String(quietMs || 0) }));
      }
    }, () => closeHandsFree('micPaused'));
  } catch {
    if (view.handsOpening === attempt) { view.notice = 'freeNoMic'; view.typed = true; }
    return false;
  } finally {
    if (view.handsOpening === attempt) view.handsOpening = null;
    render();
  }
}

async function speak() {
  if (view.busy) return;
  if (view.phase === 'listening') { await finishTurn(); return; }
  try {
    const context = new AudioContext();
    view.mic ??= new Mic(context);
    view.phase = 'listening'; view.notice = ''; render();
    micBar(true);
    await view.mic.start(finishTurn, () => render());
  } catch {
    // No microphone: say so plainly and let the answer be typed.
    micBar(false);
    view.notice = 'freeNoMic'; view.typed = true; view.phase = 'ready'; render();
  }
}

$('freeMain').addEventListener('click', () => {
  if (view.phase === 'intro' || view.phase === 'end') { start(); return; }
  if (view.mode === 'mock') { $('freeText').focus(); return; }
  if (automatic()) {
    // While Pipkin speaks, a tap stops it (the same as talking over it with headphones).
    if (view.phase === 'speaking') { stopSpeaking(); return; }
    if (view.hands?.active) {
      // Tapping ends the turn now, in case the quiet detector has not fired yet.
      const frames = view.hands.flush();
      if (!frames) { view.notice = 'didNotHear'; render(); armHandsFree(); return; }
      micBar(false);
      view.phase = 'thinking'; render();
      // framesToPcm is async: await it, or the body would be a promise.
      framesToPcm(frames, view.hands.context.sampleRate)
        .then((pcm) => turn(pcm, { 'Content-Type': 'application/octet-stream' }));
      return;
    }
    openHandsFree().then(() => { if (view.phase === 'ready') armHandsFree(); });
    return;
  }
  speak();
});
$('freeHeadphones').addEventListener('change', (event) => {
  view.bargeIn = event.target.checked;
  try { localStorage.setItem('pocket-english:barge-in', view.bargeIn ? '1' : '0'); } catch {}
  if (automatic() && view.bargeIn && view.hands?.active && view.phase === 'speaking') view.hands.arm();
  if (!view.bargeIn) view.hands?.disarm();
  render();
});
$('freeMicMode').addEventListener('change', (event) => {
  view.micMode = event.target.value;
  try { localStorage.setItem('pocket-english:mic-mode', view.micMode); } catch {}
  if (automatic()) { openHandsFree().then(() => { if (view.phase === 'ready') armHandsFree(); }); }
  else closeHandsFree('');
  render();
});
$('freeSend').addEventListener('click', () => {
  const text = $('freeText').value.trim();
  if (!text || view.busy) return;
  $('freeText').value = '';
  turn(JSON.stringify({ text }), { 'Content-Type': 'application/json' });
});
$('freeText').addEventListener('keydown', (event) => { if (event.key === 'Enter') $('freeSend').click(); });
$('freeSkip').addEventListener('click', () => { if (!view.busy) turn(JSON.stringify({ text: 'I do not know' }), { 'Content-Type': 'application/json' }); });
$('freeEnd').addEventListener('click', () => {
  closeHandsFree('');
  view.phase = 'end'; view.caption = ''; render();
  $('freeTurns').textContent = `${view.turns}`;
  $('freeEndTitle').focus();
});
$('langToggle').addEventListener('click', () => {
  const next = document.documentElement.lang === 'he' ? 'en' : 'he';
  document.documentElement.lang = next;
  document.documentElement.dir = next === 'he' ? 'rtl' : 'ltr';
  try { localStorage.setItem('pocket-english:language', next); } catch {}
  render();
});

localize(() => render());
try {
  const config = await fetch('/api/config').then((r) => r.json());
  view.mode = config.mode;
} catch { view.mode = 'voice'; }
render();
