import { Mic } from './mic.js';

const $ = (id) => document.getElementById(id);
const stage = document.querySelector('.stage');
const steps = [...$('steps').children];
const TASKS = [
  { key: 'carrot', phrase: 'A carrot, please.', prompt: 'carrotAsk', question: 'What can Button eat?', replay: 'Try naming the carrot without a hint.', choices: ['carrot', 'ball'] },
  { key: 'water', phrase: 'Water, please.', prompt: 'waterAsk', question: 'What can Button drink?', replay: 'Try asking for water without a hint.', choices: ['apple', 'water'] },
];
const validResults = new Set(['match', 'item_only', 'miss', 'no_speech', 'unavailable']);
const storageKey = 'pocket-pet-shop:last-summary:v1';
const priorSummary = () => { try { return JSON.parse(localStorage.getItem(storageKey)); } catch { return null; } };
const state = { mode: '', phase: 'intro', index: 0, practice: true, misses: 0, stats: [], timings: [], context: null, mic: null };
const AUDIO = new Map();
let lines, analyser, animation, narrationId = 0, activeAudio, shownText, activeTurn;
const formatMs = (n) => `${(n / 1000).toFixed(2)} s`;
const item = () => TASKS[state.index];
const track = () => state.stats[state.index];
const lessonLine = () => state.practice ? 'carrot' : item().prompt;
const isReady = () => state.phase === 'ready';

function text(id, value) { if ($(id).textContent !== value) $(id).textContent = value; }
function show(id, yes) { $(id).hidden = !yes; }
function button(label, icon, disabled = false) { text('primaryText', label); $('primaryIcon').setAttribute('href', `#${icon}`); $('primary').disabled = disabled; }
function render() {
  const p = state.phase;
  document.body.dataset.state = p;
  stage.dataset.state = p;
  stage.dataset.win = String(p === 'success' || p === 'end');
  if (p === 'success') $('rewardIcon').setAttribute('href', `#${item().key}`);
  show('caption', Boolean(shownText) && p === 'speaking');
  text('captionText', shownText || '');
  show('replay', !['intro', 'end'].includes(p));
  show('hint', !['intro', 'end'].includes(p));
  $('replay').disabled = !isReady();
  $('hint').disabled = !isReady();
  show('options', !['intro', 'end', 'success'].includes(p));
  for (const choice of $('options').querySelectorAll('button')) choice.disabled = !isReady();
  show('mockControls', state.mode === 'mock' && p !== 'end');
  $('mockCase').disabled = !['ready', 'intro'].includes(p);
  show('summary', p === 'end' || (p === 'intro' && Boolean(priorSummary())));
  for (let i = 0; i < steps.length; ++i) {
    steps[i].dataset.done = String(state.index > i || (p === 'success' && state.index === i) || p === 'end');
    if (state.index === i && !['intro', 'end'].includes(p)) steps[i].setAttribute('aria-current', 'step');
    else steps[i].removeAttribute('aria-current');
  }
  if (p === 'intro') button('Start', 'play', !state.mode);
  else if (p === 'speaking') button('Listen', 'sound', true);
  else if (p === 'opening') button('Opening mic…', 'mic', true);
  else if (p === 'listening') button('Done speaking', 'stop');
  else if (p === 'thinking') button('One moment…', 'sound', true);
  else if (p === 'success') button(state.index === 0 ? 'Next' : 'Finish', 'arrow');
  else if (p === 'end') button('Play again', 'play');
  else button('Tap to talk', 'mic');
}
function enter(phase, heading, subheading, notice = '') {
  state.phase = phase;
  text('heading', heading);
  text('subheading', subheading);
  text('notice', notice);
  render();
}
function ready(notice = '') {
  enter('ready', state.practice ? 'Try it with me' : item().question,
    state.practice ? item().phrase : state.misses >= 2 ? 'Say it or tap a picture.' : 'Tap the mic, or choose a picture.', notice);
}
function choices(highlight = false) {
  const container = $('options');
  container.replaceChildren();
  for (const name of item().choices) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'choice';
    button.dataset.highlight = String(highlight && name === item().key);
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(icon.namespaceURI, 'use');
    use.setAttribute('href', `#${name}`); icon.setAttribute('aria-hidden', 'true'); icon.append(use);
    const label = document.createElement('span'); label.textContent = name;
    button.append(icon, label); button.addEventListener('click', () => choose(name)); container.append(button);
  }
}
function audioContext() {
  if (!state.context) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return null;
    state.context = new Audio();
    analyser = state.context.createAnalyser(); analyser.fftSize = 256; analyser.connect(state.context.destination);
    state.mic = new Mic(state.context);
  }
  return state.context;
}
function audioOf(key) {
  if (!AUDIO.has(key)) {
    const audio = new Audio(`/audio/${key}.wav`);
    audio.preload = 'auto'; AUDIO.set(key, audio);
  }
  return AUDIO.get(key);
}
function quietMouth() {
  cancelAnimationFrame(animation);
  stage.querySelector('.mouth').setAttribute('ry', '2');
}
async function say(key, next, { timed, demo = false } = {}) {
  const ticket = ++narrationId;
  const audio = audioOf(key);
  if (activeAudio) activeAudio.pause();
  activeAudio = audio;
  shownText = key.startsWith('hint') ? '' : lines[key];
  stage.querySelector('.mouth').setAttribute('ry', '2');
  document.body.classList.toggle('demo', demo);
  enter('speaking', $('heading').textContent, $('subheading').textContent);
  let heardAt = null;
  const context = audioContext();
  try {
    if (context?.state === 'suspended') await context.resume();
    if (context && !audio.connected) { context.createMediaElementSource(audio).connect(analyser); audio.connected = true; }
    audio.currentTime = 0;
    const videoTick = () => {
      if (ticket !== narrationId || audio.paused || audio.ended) return;
      const buffer = new Uint8Array(analyser.fftSize);
      analyser.getByteTimeDomainData(buffer);
      const rms = Math.sqrt(buffer.reduce((sum, sample) => sum + ((sample - 128) / 128) ** 2, 0) / buffer.length);
      if (rms > .018 && heardAt === null) {
        heardAt = performance.now();
        if (timed && state.mode === 'voice') state.timings.push(Math.round(heardAt - timed));
      }
      stage.querySelector('.mouth').setAttribute('ry', String(Math.min(13, 1.8 + rms * 78)));
      animation = requestAnimationFrame(videoTick);
    };
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { audio.pause(); settle(reject, new Error('audio timeout')); }, 18000);
      function settle(callback, arg) { clearTimeout(timer); audio.onended = null; audio.onerror = null; callback(arg); }
      audio.onended = () => settle(resolve);
      audio.onerror = () => settle(reject, new Error('audio unavailable'));
      audio.play().then(() => { if (analyser) videoTick(); }).catch((error) => settle(reject, error));
    });
  } catch {
    // Even with muted/blocked audio the lesson remains playable using pictures.
    if (!key.startsWith('hint') && ticket === narrationId) {
      text('notice', 'Sound is unavailable. You can keep playing with pictures.');
      await new Promise((resolve) => setTimeout(resolve, 1100));
    }
  }
  if (ticket !== narrationId) return;
  quietMouth(); shownText = '';
  document.body.classList.remove('demo');
  next();
}
function reset() {
  state.index = 0; state.practice = true; state.misses = 0; state.timings = [];
  state.stats = TASKS.map(() => ({ voiceFull: 0, voiceItem: 0, misses: 0, silent: 0, hints: false, visual: false, taps: 0, choiceMisses: 0, finish: '' }));
  choices(); show('hintCard', false);
  text('kicker', 'MEET BUTTON');
  text('heading', 'Hello, helper!');
  text('subheading', 'Watch for the microphone.');
  say('intro', () => { text('heading', 'Try it with me'); text('subheading', item().phrase); say('carrot', () => ready()); }, { demo: true });
}
function complete(method, timed) {
  track().finish = method;
  show('hintCard', false);
  text('kicker', state.index === 0 ? 'CARROT DELIVERED' : 'WATER DELIVERED');
  enter('success', state.index === 0 ? 'Crunch, crunch!' : 'Sip, sip!', 'You helped Button.');
  say(`${item().key}Success`, () => enter('success', state.index === 0 ? 'Crunch, crunch!' : 'Sip, sip!', 'You helped Button.'), { timed });
  stage.dataset.win = 'true';
  $('rewardIcon').setAttribute('href', `#${item().key}`);
}
function finishPractice(timed) {
  state.practice = false; state.misses = 0;
  choices(); show('hintCard', false);
  text('kicker', 'QUEST 1 · FEED BUTTON');
  text('heading', item().question);
  text('subheading', 'Tell Pipkin what to get.');
  say(lessonLine(), () => ready(), { timed });
}
function choose(name) {
  if (!isReady()) return;
  if (name === item().key) {
    track().taps++;
    if (state.practice) finishPractice(); else complete('picture');
  } else {
    track().choiceMisses++;
    if (track().choiceMisses >= 2) { track().visual = true; choices(true); }
    ready('Look at what Button needs.');
  }
}
function hint() {
  if (!isReady()) return;
  track().hints = true;
  const key = `hint${state.index}`;
  text('hintCard', lines[key]); show('hintCard', true);
  say(key, () => ready());
}
function handleAnswer(data, release) {
  const result = data?.result;
  if (!validResults.has(result) || result === 'unavailable') {
    ready('The mic is unavailable. You can tap a picture.');
    return;
  }
  if (result === 'item_only' || result === 'match') {
    if (result === 'match') track().voiceFull++;
    else track().voiceItem++;
    if (state.practice) finishPractice(release); else complete(result === 'match' ? 'voice' : 'voice-item', release);
    return;
  }
  state.misses++;
  if (result === 'no_speech') track().silent++; else track().misses++;
  if (state.misses >= 2) {
    track().visual = true; choices(true);
    say('look', () => ready(), { timed: release });
  } else {
    const clip = data.clip === 'retryGentle' ? 'retryGentle' : 'retry';
    say(clip, () => say(state.practice ? 'carrot' : `${item().key}Model`, () => ready()), { timed: release });
  }
}
async function beginMic() {
  if (!isReady()) return;
  show('hintCard', false);
  if (state.mode === 'mock') { enter('listening', 'Speak now', 'Tap Done speaking when you finish.', '●  Listening · mock, no microphone'); return; }
  enter('opening', 'Get ready', 'Allow the microphone if your browser asks.');
  try {
    if (!audioContext()) throw new Error('audio unavailable');
    await state.mic.start(() => sendTurn(), () => enter('listening', 'Speak now', 'Tap Done speaking when you finish.', '●  Listening'));
  } catch { ready('The mic is unavailable. You can tap a picture.'); }
}
async function sendTurn() {
  if (state.phase !== 'listening') return;
  const release = performance.now();
  enter('thinking', 'Pipkin is thinking', 'You can put the mic down now.');
  const controller = new AbortController(); activeTurn = controller;
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const mocked = state.mode === 'mock';
    const headers = { 'X-Lesson-Item': item().key };
    if (mocked) headers['X-Mock-Case'] = $('mockCase').value;
    else headers['Content-Type'] = 'application/octet-stream';
    const body = mocked ? undefined : await state.mic.stop();
    if (!mocked && !body) { handleAnswer({ result: 'no_speech' }, release); return; }
    if (mocked) await new Promise((resolve) => setTimeout(resolve, 380));
    const response = await fetch('/api/turn', { method: 'POST', headers, body, signal: controller.signal });
    if (!response.ok) throw new Error('no voice service');
    const data = await response.json();
    if (!controller.signal.aborted) handleAnswer(data, release);
  } catch { if (state.phase === 'thinking') handleAnswer({ result: 'unavailable' }, release); }
  finally { clearTimeout(timer); if (activeTurn === controller) activeTurn = null; }
}
function summary(report) {
  if (!report || !Array.isArray(report.stats) || report.stats.length !== TASKS.length) return;
  $('summaryRows').replaceChildren();
  for (const [i, task] of TASKS.entries()) {
    const row = report.stats[i];
    const el = document.createElement('div'); el.className = 'summary-row';
    const name = document.createElement('strong'); name.textContent = task.phrase;
    const detail = document.createElement('span');
    const route = row.finish === 'picture' ? 'Finished by choosing the picture' : row.finish === 'voice-item' ? 'Speech recognizer heard the item only' : 'Speech recognizer heard the item and “please”';
    const clues = [row.hints ? 'Hebrew hint' : '', row.visual ? 'visual hint' : '', row.misses ? `${row.misses} other word(s) heard` : '', row.silent ? `${row.silent} no speech turn(s)` : '', row.choiceMisses ? `${row.choiceMisses} different picture(s) tapped` : ''].filter(Boolean);
    detail.textContent = `${route}. ${clues.length ? `Used or needed: ${clues.join(', ')}. ${task.replay}` : 'No hint needed.'}${i === 0 && row.taps > Number(row.finish === 'picture') ? ' Rehearsed the phrase by choosing the picture.' : ''}`;
    el.append(name, detail); $('summaryRows').append(el);
  }
  const timings = [...(report.timings || [])].filter(Number.isFinite).sort((a,b) => a-b);
  const mid = Math.floor(timings.length / 2);
  const median = timings.length % 2 ? timings[mid] : (timings[mid - 1] + timings[mid]) / 2;
  text('metrics', report.mode === 'mock' ? 'Mock run. No microphone or voice latency was measured.' : timings.length ? `Done tap to audible reply: ${formatMs(median)} median across ${timings.length} measured turns. This is an estimate, not the time from the end of speech.` : 'No valid voice timing samples in this run.');
}
function advance() {
  if (state.index === 0) {
    state.index = 1; state.misses = 0; choices();
    text('kicker', 'QUEST 2 · GIVE WATER'); text('heading', item().question); text('subheading', 'Tell Pipkin what to get.');
    say(lessonLine(), () => ready());
  } else {
    text('kicker', 'QUEST COMPLETE'); text('heading', 'Thank you, helper!'); text('subheading', 'Button has a full tummy.');
    say('finish', () => {
      const report = { stats: state.stats, timings: state.timings, mode: state.mode };
      try { localStorage.setItem(storageKey, JSON.stringify(report)); } catch { /* Current summary still works. */ }
      summary(report); enter('end', 'Thank you, helper!', 'Button has a full tummy.');
      $('summaryTitle').setAttribute('tabindex', '-1'); $('summaryTitle').focus({ preventScroll: true });
    });
  }
}
$('primary').addEventListener('click', () => {
  if (state.phase === 'intro' || state.phase === 'end') reset();
  else if (state.phase === 'ready') beginMic();
  else if (state.phase === 'listening') sendTurn();
  else if (state.phase === 'success') advance();
});
$('replay').addEventListener('click', () => { if (isReady()) say(lessonLine(), () => ready()); });
$('hint').addEventListener('click', hint);
$('replayScene').addEventListener('click', () => { window.scrollTo(0, 0); reset(); });
$('clearSummary').addEventListener('click', () => {
  try { localStorage.removeItem(storageKey); } catch { /* Session only. */ }
  $('summaryRows').replaceChildren(); text('metrics', 'Saved summary cleared.');
  if (state.phase === 'intro') show('summary', false);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ['listening', 'opening'].includes(state.phase)) {
    state.mic?.close(); ready('Mic stopped when you left this tab.');
  }
});
window.addEventListener('pagehide', () => { state.mic?.close(); activeTurn?.abort(); });

try {
  const [config, content] = await Promise.all([fetch('/api/config').then((r) => r.json()), fetch('/lines.json').then((r) => r.json())]);
  if (!['mock', 'voice'].includes(config.mode)) throw new Error('bad mode');
  state.mode = config.mode; lines = content;
  for (const key of Object.keys(lines)) audioOf(key);
  summary(priorSummary()); render();
} catch { text('notice', 'Start the Pocket Pet Shop server, then reload this page.'); }

// The drawn scene is the default. ?avatar=3d swaps Pipkin for the 3D character and
// keeps everything else in the drawing; if anything fails the drawn one stays visible.
if (new URLSearchParams(location.search).get('avatar') === '3d') {
  import('./avatar3d-stage.js')
    .then(({ mountStageAvatar }) => mountStageAvatar({ stage }))
    .catch((error) => { console.warn('3D avatar unavailable, keeping the drawn scene:', error); });
}
