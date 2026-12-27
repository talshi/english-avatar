import { Mic } from './mic.js';
import { mountArt } from './art.js';
import { chooseCopy, localize, metricsLine, tr } from './locale.js';

const $ = (id) => document.getElementById(id);
const stage = document.querySelector('.stage');
mountArt(stage);
const steps = [...$('steps').children];
const TASKS = [
  { key: 'carrot', phrase: 'A carrot, please.', prompt: 'carrotAsk', question: 'feedQ', replay: 'replayCarrot', choices: ['carrot', 'ball'] },
  { key: 'water', phrase: 'Water, please.', prompt: 'waterAsk', question: 'waterQ', replay: 'replayWater', choices: ['apple', 'water'] },
];
const validResults = new Set(['match', 'item_only', 'miss', 'no_speech', 'unavailable']);
const storageKey = 'pocket-pet-shop:last-summary:v1';
const priorSummary = () => { try { return JSON.parse(localStorage.getItem(storageKey)); } catch { return null; } };
const state = { mode: '', phase: 'intro', index: 0, practice: true, misses: 0, stats: [], timings: [], context: null, mic: null };
const AUDIO = new Map();
let lines, analyser, animation, narrationId = 0, activeAudio, shownText, activeTurn;
const copy = { heading: 'helloShop', subheading: 'buttonNeeds', kicker: 'shopKicker', notice: '' };
const item = () => TASKS[state.index];
const track = () => state.stats[state.index];
const lessonLine = () => state.practice ? 'carrot' : item().prompt;
const isReady = () => state.phase === 'ready';

function text(id, value) {
  if (Object.hasOwn(copy, id)) copy[id] = value;
  const rendered = tr(value);
  if ($(id).textContent !== rendered) $(id).textContent = rendered;
}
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
  if (p === 'intro') button('start', 'play', !state.mode);
  else if (p === 'speaking') button('listen', 'sound', true);
  else if (p === 'opening') button('openMic', 'mic', true);
  else if (p === 'listening') button('doneSpeaking', 'stop');
  else if (p === 'thinking') button('wait', 'sound', true);
  else if (p === 'success') button(state.index === 0 ? 'next' : 'finish', 'arrow');
  else if (p === 'end') button('playAgain', 'play');
  else button('talkButton', 'mic');
}
function enter(phase, heading, subheading, notice = '') {
  state.phase = phase;
  text('heading', heading);
  text('subheading', subheading);
  text('notice', notice);
  render();
}
function ready(notice = '') {
  enter('ready', state.practice ? 'practise' : item().question,
    state.practice ? item().phrase : state.misses >= 2 ? 'sayOrTap' : 'sayOrTap', notice);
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
    const label = document.createElement('span'); label.textContent = name; label.lang = 'en'; label.dir = 'ltr';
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
  enter('speaking', copy.heading, copy.subheading);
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
      text('notice', 'noSound');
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
  text('kicker', 'meet');
  text('heading', 'helloShop');
  text('subheading', 'introWatch');
  say('intro', () => { text('heading', 'practise'); text('subheading', item().phrase); say('carrot', () => ready()); }, { demo: true });
}
function complete(method, timed) {
  track().finish = method;
  show('hintCard', false);
  text('kicker', state.index === 0 ? 'carrotDone' : 'waterDone');
  enter('success', state.index === 0 ? 'crunch' : 'sip', 'helped');
  say(`${item().key}Success`, () => enter('success', state.index === 0 ? 'crunch' : 'sip', 'helped'), { timed });
  stage.dataset.win = 'true';
  $('rewardIcon').setAttribute('href', `#${item().key}`);
}
function finishPractice(timed) {
  state.practice = false; state.misses = 0;
  choices(); show('hintCard', false);
  text('kicker', 'feedKicker');
  text('heading', item().question);
  text('subheading', 'tellPipkin');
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
    ready('lookNeed');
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
    ready('noMic');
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
  if (state.mode === 'mock') { enter('listening', 'speakNow', 'doneTip', 'mockRecording'); return; }
  enter('opening', 'opening', 'allowMic');
  try {
    if (!audioContext()) throw new Error('audio unavailable');
    await state.mic.start(() => sendTurn(), () => enter('listening', 'speakNow', 'doneTip', 'recording'));
  } catch { ready('noMic'); }
}
async function sendTurn() {
  if (state.phase !== 'listening') return;
  const release = performance.now();
  enter('thinking', 'thinking', 'thinkingSub');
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
    const name = document.createElement('strong'); name.textContent = task.phrase; name.lang = 'en'; name.dir = 'ltr';
    const detail = document.createElement('span');
    const route = tr(row.finish === 'picture' ? 'finishedPicture' : row.finish === 'voice-item' ? 'heardItem' : 'heardFull');
    const clues = [row.hints ? tr('hebrewHint') : '', row.visual ? tr('visualHint') : '', row.misses ? `${row.misses} ${tr('wordMisses')}` : '', row.silent ? `${row.silent} ${tr('silentTurns')}` : '', row.choiceMisses ? `${row.choiceMisses} ${tr('differentPictures')}` : ''].filter(Boolean);
    detail.textContent = `${route}. ${clues.length ? `${tr('usedHints')} ${clues.join(', ')}. ${tr(task.replay)}` : tr('noneNeeded')}${i === 0 && row.taps > Number(row.finish === 'picture') ? ` ${tr('rehearsedPicture')}` : ''}`;
    el.append(name, detail); $('summaryRows').append(el);
  }
  text('metrics', report.mode === 'mock' ? 'mockMetrics' : metricsLine(report.timings || []));
}
function advance() {
  if (state.index === 0) {
    state.index = 1; state.misses = 0; choices();
    text('kicker', 'waterKicker'); text('heading', item().question); text('subheading', 'tellPipkin');
    say(lessonLine(), () => ready());
  } else {
    text('kicker', 'shopFinish'); text('heading', 'thankHelper'); text('subheading', 'fullTummy');
    say('finish', () => {
      const report = { stats: state.stats, timings: state.timings, mode: state.mode };
      try { localStorage.setItem(storageKey, JSON.stringify(report)); } catch { /* Current summary still works. */ }
      summary(report); enter('end', 'thankHelper', 'fullTummy');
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
  $('summaryRows').replaceChildren(); text('metrics', 'cleared');
  if (state.phase === 'intro') show('summary', false);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ['listening', 'opening'].includes(state.phase)) {
    state.mic?.close(); ready('stoppedMic');
  }
});
window.addEventListener('pagehide', () => { state.mic?.close(); activeTurn?.abort(); });

localize(() => {
  document.title = chooseCopy('חֲנוּת הַחַיּוֹת | פּוֹקֶט אַנְגְּלִית', 'Pet Shop | Pocket English');
  for (const [id, value] of Object.entries(copy)) text(id, value);
  if (state.phase === 'end') summary({ stats: state.stats, timings: state.timings, mode: state.mode });
  else if (state.phase === 'intro') summary(priorSummary());
  render();
});

try {
  const [config, content] = await Promise.all([fetch('/api/config').then((r) => r.json()), fetch('/lines.json').then((r) => r.json())]);
  if (!['mock', 'voice'].includes(config.mode)) throw new Error('bad mode');
  state.mode = config.mode; lines = content;
  for (const key of Object.keys(lines)) audioOf(key);
  summary(priorSummary()); render();
} catch { text('notice', 'cannotStart'); }

// The drawn scene is the default. ?avatar=3d swaps Pipkin for the 3D character and
// keeps everything else in the drawing; if anything fails the drawn one stays visible.
if (new URLSearchParams(location.search).get('avatar') === '3d') {
  import('./avatar3d-stage.js')
    .then(({ mountStageAvatar }) => mountStageAvatar({ stage }))
    .catch((error) => { console.warn('3D avatar unavailable, keeping the drawn scene:', error); });
}
