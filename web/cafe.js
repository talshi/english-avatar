/* The animal cafe: a four beat authored scene.
   Pipkin's lines are prerecorded. The child asks for a drink, says which container,
   and answers one offer. Every turn is checked by the local matcher, and nothing is
   saved except the summary the adult sees on screen. */
import { mountArt } from './art.js';
import { localize, tr } from './locale.js';
import { Narrator } from './narrator.js';
import { Mic } from './mic.js';

const $ = (id) => document.getElementById(id);
const stage = document.querySelector('.talk-stage');
mountArt(stage);
const narrator = new Narrator('/audio/cafe', stage.querySelector('.mouth'));

const view = { phase: 'intro', mode: '', beat: 0, scene: null, mic: null, busy: false,
  caption: '', notice: '', attempts: 0,
  result: { heard: 0, polite: false, drink: '', container: '', extra: '' } };

async function loadScene() {
  const response = await fetch('/scene-cafe.json');
  return response.json();
}

function render() {
  const beat = view.scene?.beats[view.beat];
  $('cafeCaptionText').textContent = view.caption;
  $('cafeCaption').hidden = !view.caption;
  $('cafeStep').textContent = view.scene ? `${Math.min(view.beat + 1, view.scene.beats.length)} / ${view.scene.beats.length}` : '';
  $('cafeHeading').textContent = tr('cafeTitle');
  $('cafeNotice').textContent = view.notice ? tr(view.notice) : '';
  const main = $('cafeMain');
  main.textContent = tr(view.phase === 'intro' ? 'start' : view.phase === 'listening' ? 'doneSpeaking' : view.phase === 'end' ? 'playAgain' : 'talkButton');
  main.disabled = view.busy || view.phase === 'speaking';
  $('cafeReplay').hidden = view.phase === 'intro' || view.phase === 'end' || !beat;
  $('cafeReplay').disabled = view.busy;
  $('cafeTyped').hidden = view.mode !== 'mock' || view.phase === 'end' || view.phase === 'intro';
  $('cafeSummary').hidden = view.phase !== 'end';
  document.body.dataset.state = view.phase;
  document.body.dataset.beat = beat ? beat.id : '';
}

async function say(clip, text) {
  view.phase = 'speaking'; view.caption = text; render();
  await narrator.play(clip);
  view.phase = 'ready'; render();
}

async function start() {
  view.beat = 0; view.attempts = 0;
  view.result = { heard: 0, polite: false, drink: '', container: '', extra: '' };
  view.notice = ''; view.phase = 'ready'; render();
  const beat = view.scene.beats[0];
  await say(beat.line, beat.text);
}

async function send(payload, headers) {
  view.busy = true; view.phase = 'thinking'; view.notice = ''; render();
  const beat = view.scene.beats[view.beat];
  try {
    const response = await fetch('/api/scene-turn', { method: 'POST', headers: { 'X-Beat': beat.id, ...headers }, body: payload });
    if (!response.ok) { view.notice = 'noSound'; return; }
    const data = await response.json();
    await handle(data);
  } catch { view.notice = 'noSound'; }
  finally { view.busy = false; if (view.phase !== 'end') { view.phase = 'ready'; render(); } }
}

async function handle(data) {
  const beat = view.scene.beats[view.beat];
  const accepted = beat.accept.includes(data.intent);
  if (!accepted) {
    view.attempts += 1;
    view.notice = 'didNotHear';
    await say(beat.repair, beat.repairText);
    return;
  }
  view.notice = '';
  view.result.heard += 1;
  if (data.polite) view.result.polite = true;
  if (data.item) view.result.drink = data.item;
  if (data.container) view.result.container = data.container;
  if (data.intent === 'yes' || data.intent === 'no') view.result.extra = data.intent;

  if (beat.id === 'request') { view.beat = 1; await say(view.scene.beats[1].line, view.scene.beats[1].text); return; }
  if (beat.id === 'clarify') { view.beat = 2; await say(view.scene.beats[2].line, view.scene.beats[2].text); return; }
  const after = data.intent === 'yes' ? view.scene.afterYes : view.scene.afterNo;
  await say(after.line, after.text);
  await say(view.scene.closing.line, view.scene.closing.text);
  finish();
}

function finish() {
  view.phase = 'end'; view.caption = ''; render();
  const rows = [
    ['תורות שנשמעו', String(view.result.heard)],
    ['בקשה מנומסת', view.result.polite ? 'כן' : 'לא'],
    ['המשקה', view.result.drink || '-'],
    ['הבחירה', view.result.container || '-'],
    ['ההצעה הנוספת', view.result.extra === 'yes' ? 'כן' : view.result.extra === 'no' ? 'לא' : '-'],
    ['ניסיונות חוזרים', String(view.attempts)],
  ];
  const box = $('cafeResults');
  box.replaceChildren();
  for (const [label, value] of rows) {
    const row = document.createElement('div'); row.className = 'summary-row';
    const strong = document.createElement('strong'); strong.textContent = value;
    row.append(strong, document.createTextNode(label));
    box.append(row);
  }
  $('cafeEndTitle').focus();
}

async function speak() {
  if (view.busy) return;
  if (view.phase === 'listening') { view.mic?.stop(); return; }
  try {
    const context = new AudioContext();
    view.mic ??= new Mic(context);
    view.phase = 'listening'; view.notice = ''; render();
    await view.mic.start(async () => {
      const wav = view.mic?.stop();
      const pcm = wav instanceof Blob ? await wav.arrayBuffer() : wav;
      await send(pcm, { 'Content-Type': 'application/octet-stream' });
    }, () => render());
  } catch {
    view.notice = 'noMic'; view.phase = 'ready'; render();
  }
}

$('cafeMain').addEventListener('click', () => {
  if (view.phase === 'intro' || view.phase === 'end') start();
  else if (view.mode === 'mock') $('cafeText').focus();
  else speak();
});
$('cafeReplay').addEventListener('click', () => {
  const beat = view.scene?.beats[view.beat];
  if (beat && !view.busy) say(beat.line, beat.text);
});
$('cafeSend').addEventListener('click', () => {
  const text = $('cafeText').value.trim();
  if (!text || view.busy) return;
  $('cafeText').value = '';
  send(JSON.stringify({ text }), { 'Content-Type': 'application/json' });
});
$('cafeText').addEventListener('keydown', (event) => { if (event.key === 'Enter') $('cafeSend').click(); });
$('langToggle').addEventListener('click', () => {
  const next = document.documentElement.lang === 'he' ? 'en' : 'he';
  document.documentElement.lang = next;
  document.documentElement.dir = next === 'he' ? 'rtl' : 'ltr';
  try { localStorage.setItem('pocket-english:language', next); } catch {}
  render();
});

view.scene = await loadScene();
localize(() => render());
try {
  const config = await fetch('/api/config').then((r) => r.json());
  view.mode = config.mode;
} catch { view.mode = 'voice'; }
render();
