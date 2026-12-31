/* The animal scene: a four beat authored scene.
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
const SCENE = (location.pathname.replace(/^\/+|\/+$/g, '') || 'scene');
const narrator = new Narrator(`/audio/${SCENE}`, stage.querySelector('.mouth'));

const view = { phase: 'intro', mode: '', beat: 0, scene: null, mic: null, busy: false,
  askingMic: false, micAsked: false,
  caption: '', notice: '', attempts: 0,
  result: { heard: 0, polite: false, drink: '', container: '', extra: '' } };

async function loadScene() {
  const response = await fetch(`/scene-${SCENE}.json`);
  return response.json();
}

function render() {
  const beat = view.scene?.beats[view.beat];
  $('sceneCaptionText').textContent = view.caption;
  $('sceneCaption').hidden = !view.caption;
  $('sceneStep').textContent = view.scene ? `${Math.min(view.beat + 1, view.scene.beats.length)} / ${view.scene.beats.length}` : '';
  $('sceneHeading').textContent = tr(view.scene.title);
  $('sceneGoal').textContent = view.scene ? tr(view.scene.goal) : '';
  $('sceneTitle').textContent = view.scene ? tr(view.scene.title) : '';
  $('sceneNotice').textContent = view.notice ? tr(view.notice) : '';
  const main = $('sceneMain');
  main.textContent = tr(view.phase === 'intro' ? 'start' : view.phase === 'listening' ? 'doneSpeaking' : view.phase === 'end' ? 'playAgain' : 'talkButton');
  main.disabled = view.busy || view.phase === 'speaking';
  $('sceneReplay').hidden = view.phase === 'intro' || view.phase === 'end' || !beat;
  $('sceneReplay').disabled = view.busy;
  // The typed answer is for testing, and for a device whose mic does not work.
  $('sceneTyped').hidden = (view.mode !== 'mock' && !view.typed) || view.phase === 'end' || view.phase === 'intro';
  $('sceneSummary').hidden = view.phase !== 'end';
  $('sceneMicAsk').hidden = !view.askingMic;
  document.body.dataset.state = view.phase;
  document.body.dataset.scene = SCENE;
  document.body.dataset.beat = beat ? beat.id : '';
  renderMap();
  renderPictures();
  renderNote();
}

/* Some scenes show a message card: the invitation the scene talks about. */
function renderNote() {
  const box = $('sceneNote');
  const note = view.scene?.note;
  if (!note) { box.hidden = true; return; }
  box.hidden = view.phase === 'intro' || view.phase === 'end';
  if (box.dataset.built === '1') return;
  box.dataset.built = '1';
  box.replaceChildren();
  const heading = document.createElement('p'); heading.className = 'note-heading'; heading.textContent = tr(note.heading);
  const card = document.createElement('div'); card.className = 'note-card';
  for (const line of note.lines) {
    const row = document.createElement('p'); row.textContent = line; card.append(row);
  }
  const footing = document.createElement('p'); footing.className = 'note-footing'; footing.textContent = tr(note.footing);
  box.append(heading, card, footing);
}

/* Some scenes show two pictures side by side. */
function renderPictures() {
  const box = $('scenePictures');
  const pictures = view.scene?.pictures;
  if (!pictures) { box.hidden = true; return; }
  box.hidden = view.phase === 'intro' || view.phase === 'end';
  if (box.dataset.built === '1') return;
  box.dataset.built = '1';
  box.replaceChildren();
  pictures.forEach((picture, index) => {
    const frame = document.createElement('figure');
    const img = document.createElement('img');
    img.src = picture.src; img.alt = ''; img.loading = 'lazy';
    // A number badge keeps the order readable without words.
    const badge = document.createElement('span');
    badge.className = 'picture-number'; badge.textContent = String(index + 1);
    frame.append(img, badge);
    box.append(frame);
  });
}

/* A scene may carry a small map. Tapping a place counts as saying its name. */
function renderMap() {
  const box = $('sceneMap');
  const map = view.scene?.map;
  if (!map) { box.hidden = true; return; }
  box.hidden = view.phase === 'intro' || view.phase === 'end';
  if (box.dataset.built === '1') return;
  box.dataset.built = '1';
  box.replaceChildren();
  const road = document.createElement('div'); road.className = 'map-road'; box.append(road);
  for (const place of map.places) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'map-place';
    button.dataset.place = place.id;
    button.style.left = `${place.x}%`; button.style.top = `${place.y}%`;
    button.textContent = tr(place.label);
    button.addEventListener('click', () => {
      if (view.busy || view.phase !== 'ready') return;
      send(JSON.stringify({ text: place.id, tap: place.id }), { 'Content-Type': 'application/json' });
    });
    box.append(button);
  }
}

async function say(clip, text) {
  view.phase = 'speaking'; view.caption = text; render();
  const played = await narrator.play(clip);
  if (!played) view.notice = 'sceneNoSound';
  view.phase = 'ready'; render();
}

async function start() {
  view.beat = 0; view.attempts = 0; view.typed = false; view.askingMic = false;
  view.result = { heard: 0, polite: false, drink: '', container: '', extra: '' };
  view.notice = ''; view.phase = 'ready'; render();
  const beat = view.scene.beats[0];
  await say(beat.line, beat.text);
}

async function send(payload, headers) {
  view.busy = true; view.phase = 'thinking'; view.notice = ''; render();
  const beat = view.scene.beats[view.beat];
  try {
    const response = await fetch('/api/scene-turn', { method: 'POST', headers: { 'X-Beat': beat.id, 'X-Scene': SCENE, ...headers }, body: payload });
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
  // First thing the child names is the request; a later pick is the choice.
  if (data.item && data.intent !== 'choose' && !view.result.drink) view.result.drink = data.item;
  else if (data.item && data.intent !== 'ask' && !view.result.container) view.result.container = data.item;
  if (data.container) view.result.container = data.container;
  else if (data.intent === 'choose') view.result.container = data.item;
  if (data.intent === 'yes' || data.intent === 'no') view.result.extra = data.intent;

  // Any scene: move to the next beat, or close after the last one.
  if (view.beat + 1 < view.scene.beats.length) {
    view.beat += 1;
    const next = view.scene.beats[view.beat];
    await say(next.line, next.text);
    return;
  }
  const after = data.intent === 'yes' ? view.scene.afterYes : data.intent === 'no' ? view.scene.afterNo : null;
  if (after) await say(after.line, after.text);
  await say(view.scene.closing.line, view.scene.closing.text);
  finish();
}

function finish() {
  view.phase = 'end'; view.caption = ''; render();
  // Labels stay generic so any scene can use this page.
  const rows = [
    ['תורות שנשמעו', String(view.result.heard)],
    ['פנייה מנומסת', view.result.polite ? 'כן' : 'לא'],
  ];
  if (view.result.drink) rows.push(['מה נאמר', view.result.drink]);
  if (view.result.container) rows.push(['מה נבחר', view.result.container]);
  if (view.scene.afterYes || view.scene.afterNo) {
    rows.push(['התשובה', view.result.extra === 'yes' ? 'כן' : view.result.extra === 'no' ? 'לא' : '-']);
  }
  rows.push(['ניסיונות חוזרים', String(view.attempts)]);
  const box = $('sceneResults');
  box.replaceChildren();
  for (const [label, value] of rows) {
    const row = document.createElement('div'); row.className = 'summary-row';
    const strong = document.createElement('strong'); strong.textContent = value;
    row.append(strong, document.createTextNode(label));
    box.append(row);
  }
  // Point at the next scene in curriculum order.
  const next = view.scene.next;
  const slot = $('sceneNext');
  slot.replaceChildren();
  slot.hidden = !next;
  if (next) {
    const link = document.createElement('a');
    link.className = 'next-scene'; link.href = next.href;
    const badge = document.createElement('span');
    badge.className = 'scene-order'; badge.dir = 'ltr'; badge.textContent = next.badge || '→';
    const label = document.createElement('span');
    label.textContent = `${tr('nextScene')}: ${tr(next.title)}`;
    link.append(badge, label);
    slot.append(link);
  }
  $('sceneEndTitle').focus();
}

/* The first time a child talks, say in Hebrew what the browser is about to ask. */
async function micNeedsAsk() {
  if (view.micAsked) return false;
  try {
    const status = await navigator.permissions?.query({ name: 'microphone' });
    if (status?.state === 'granted') { view.micAsked = true; return false; }
  } catch {}
  return true;
}

/* Stop the mic and send what it heard: used by the Done tap and by the time cap. */
async function finishTurn() {
  micBar(false);
  const wav = await view.mic?.stop();
  if (!wav) { view.phase = 'ready'; view.notice = 'didNotHear'; render(); return; }
  const pcm = wav instanceof Blob ? await wav.arrayBuffer() : wav;
  await send(pcm, { 'Content-Type': 'application/octet-stream' });
}

/* A thin bar that drains while the child talks, so the recording limit is visible
   without any words. It only appears while the microphone is open. */
function micBar(listening) {
  const bar = $('sceneMicBar');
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
  if (await micNeedsAsk()) { view.askingMic = true; view.phase = 'ready'; render(); return; }
  try {
    const context = new AudioContext();
    view.mic ??= new Mic(context);
    view.phase = 'listening'; view.notice = ''; render();
    micBar(true);
    await view.mic.start(finishTurn, () => render());
  } catch {
    // No microphone: say so plainly and let the answer be typed.
    micBar(false);
    view.notice = 'sceneNoMic'; view.typed = true; view.micAsked = true; view.phase = 'ready'; render();
  }
}

$('sceneMain').addEventListener('click', () => {
  if (view.phase === 'intro' || view.phase === 'end') start();
  else if (view.mode === 'mock') $('sceneText').focus();
  else speak();
});
$('sceneReplay').addEventListener('click', () => {
  const beat = view.scene?.beats[view.beat];
  if (beat && !view.busy) say(beat.line, beat.text);
});
$('micAskGo').addEventListener('click', () => {
  view.askingMic = false; view.micAsked = true; render(); speak();
});
$('micAskSkip').addEventListener('click', () => {
  view.askingMic = false; view.micAsked = true; view.typed = true;
  view.notice = 'sceneNoMic'; render();
});
$('sceneSend').addEventListener('click', () => {
  const text = $('sceneText').value.trim();
  if (!text || view.busy) return;
  $('sceneText').value = '';
  send(JSON.stringify({ text }), { 'Content-Type': 'application/json' });
});
$('sceneText').addEventListener('keydown', (event) => { if (event.key === 'Enter') $('sceneSend').click(); });
$('langToggle').addEventListener('click', () => {
  const next = document.documentElement.lang === 'he' ? 'en' : 'he';
  document.documentElement.lang = next;
  document.documentElement.dir = next === 'he' ? 'rtl' : 'ltr';
  try { localStorage.setItem('pocket-english:language', next); } catch {}
  render();
});

view.scene = await loadScene();
document.title = `${tr(view.scene.title)} · ${tr('brand')}`;
$('sceneText').placeholder = view.scene.beats[0].repairText || '';
localize(() => render());
try {
  const config = await fetch('/api/config').then((r) => r.json());
  view.mode = config.mode;
} catch { view.mode = 'voice'; }
render();
