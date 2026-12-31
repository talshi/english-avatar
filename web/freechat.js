/* Free conversation with Pipkin: the child talks, Pipkin answers in one short
   sentence and asks one guiding question. Everything runs on the local machine.
   Nothing is saved, and no audio is ever stored. */
import { mountArt } from './art.js';
import { localize, tr } from './locale.js';
import { Mic } from './mic.js';

const $ = (id) => document.getElementById(id);
const stage = document.querySelector('.talk-stage');
mountArt(stage);

const session = `s-${Math.random().toString(36).slice(2, 10)}`;
const view = { phase: 'intro', mode: '', mic: null, turns: 0, caption: '', notice: '', busy: false, typed: false };
let audioUrl = null;

function render() {
  const speaking = view.phase === 'speaking';
  $('freeHeading').textContent = tr(view.phase === 'intro' ? 'freeOpening' : speaking ? 'talkAsks' : 'talkReady');
  $('freeSubheading').textContent = tr(view.phase === 'intro' ? 'freeSub' : view.phase === 'end' ? 'talkEndSub' : 'talkReadyVoice');
  $('freeCaptionText').textContent = view.caption;
  $('freeNotice').textContent = view.notice ? tr(view.notice) : '';
  $('freeCount').textContent = view.turns ? `${view.turns}` : '';
  const main = $('freeMain');
  main.textContent = tr(view.phase === 'intro' ? 'start' : view.phase === 'listening' ? 'doneSpeaking' : view.phase === 'end' ? 'playAgain' : 'talkButton');
  main.disabled = view.busy || view.phase === 'speaking';
  $('freeSkip').hidden = view.phase === 'intro' || view.phase === 'end';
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
    if (!base64) { setTimeout(resolve, Math.min(6000, 900 + text.length * 60)); return; }
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    audioUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
    const audio = new Audio(audioUrl);
    audio.onended = () => resolve();
    audio.onerror = () => setTimeout(resolve, 1200);
    audio.play().catch(() => setTimeout(resolve, 1200));
  });
}

async function turn(payload, headers = {}) {
  view.busy = true; view.phase = 'thinking'; view.notice = ''; render();
  try {
    const response = await fetch('/api/free-turn', { method: 'POST', headers: { 'X-Session': session, ...headers }, body: payload });
    if (!response.ok) { view.notice = 'noSound'; return; }
    const data = await response.json();
    if (data.gate === 'unclear') { view.notice = 'didNotHear'; }
    view.turns += data.gate === 'unclear' ? 0 : 1;
    await play(data.text, data.audio);
  } catch {
    view.notice = 'noSound';
  } finally {
    view.busy = false; view.phase = view.phase === 'end' ? 'end' : 'ready'; render();
  }
}

async function start() {
  view.phase = 'ready'; view.turns = 0; view.caption = ''; view.typed = false; render();
  await turn(JSON.stringify({ text: 'hello' }), { 'Content-Type': 'application/json' });
}

/* Stop the mic and send what it heard: used by the Done tap and by the time cap. */
async function finishTurn() {
  micBar(false);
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
  if (view.phase === 'intro' || view.phase === 'end') start();
  else if (view.mode === 'mock') { $('freeText').focus(); }
  else speak();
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
