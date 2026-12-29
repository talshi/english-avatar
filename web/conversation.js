import { mountArt } from './art.js';
import { candidates, markAsked, newDeck, respond } from './deck.js';
import { chooseCopy, localize, metricsLine, tr } from './locale.js';
import { HandsFree, framesToPcm } from './handsfree.js';
import { Mic } from './mic.js';
import { Narrator } from './narrator.js';

const $ = (id) => document.getElementById(id);
const picnic = location.pathname === '/picnic';
const lesson = picnic ? 'picnic' : null;
const stage = document.querySelector('.talk-stage');
mountArt(stage);
// The narrator drives the drawn mouth by setting ry on it. Routing that through an
// object lets the 3D character take the same signal once it has mounted.
const drawnMouth = stage.querySelector('.mouth');
const mouthTarget = { setAttribute: (name, value) => drawnMouth.setAttribute(name, value) };
const narrator = new Narrator('/audio/talk', mouthTarget);

// The drawn scene is the default. ?avatar=3d swaps Pipkin for the 3D character and
// keeps everything else drawn; if anything fails the drawn one stays visible.
if (new URLSearchParams(location.search).get('avatar') === '3d') {
  import('./avatar3d-stage.js')
    .then(({ mountStageAvatar }) => mountStageAvatar({ stage }))
    .then((handle) => {
      if (!handle || !handle.hasMouth) return;
      stage.dataset.mouth = '3d';
      // the drawn mouth runs from ry 2 (closed) to about 13 (wide open)
      mouthTarget.setAttribute = (name, value) => {
        if (name === 'ry') handle.setMouth((Number(value) - 2) / 11);
      };
    })
    .catch((error) => { console.warn('3D avatar unavailable, keeping the drawn scene:', error); });
}
const storageKey = 'pocket-english:chat-summary:v1';
const validOutcomes = new Set(['correct', 'short', 'other', 'unclear', 'unavailable']);
const WAIT = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const supportedTopics = new Set(['topicAnimals', 'topicFood', 'topicToys', 'topicFriends']);
const view = { phase: 'intro', mode: '', data: null, mic: null, deck: null, question: null, variant: 0, attempt: 0, helped: false,
  support: false, completed: 0, report: null, caption: '', captionKind: 'reply', notice: '', greeting: false, turn: null, closing: false, basketPacked: false, micMode: 'ptt', hands: null, handsOpening: null, handsError: false, idleMic: null, armMic: null, interruptible: false };
try { if (localStorage.getItem('pocket-english:mic-mode') === 'handsfree') view.micMode = 'handsfree'; } catch {}
const automatic = () => view.micMode === 'handsfree';
const isReady = () => view.phase === 'ready';
const isActive = () => !['intro', 'end'].includes(view.phase);
const show = (id, value) => { $(id).hidden = !value; };
const set = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };
const readReport = () => { if (picnic) return null; try { return JSON.parse(localStorage.getItem(storageKey)); } catch { return null; } };
const plannedPrompt = () => `${view.question.id}-${view.variant}`;

function svg(name) {
  const namespace = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(namespace, 'svg');
  const use = document.createElementNS(namespace, 'use');
  use.setAttribute('href', `#${name}`);
  icon.setAttribute('aria-hidden', 'true'); icon.append(use);
  return icon;
}
function button(label, icon, disabled = false) {
  set('primaryText', tr(label));
  $('primaryIcon').setAttribute('href', `#${icon}`);
  $('primary').disabled = disabled;
}
function applyView() {
  const phase = view.phase;
  document.body.dataset.state = phase;
  $('micMode').value = view.micMode;
  show('micSettings', !isActive());
  set('micModeNote', tr(automatic() ? 'micModeNote' : ''));
  show('micControl', automatic() && (view.hands?.active || view.handsOpening));
  set('micStatus', tr(view.handsOpening ? 'micOpening' : 'micLive'));
  show('backToTalk', picnic);
  show('shopLink', !picnic);
  show('practiceEntry', !picnic && !isActive());
  show('sceneSet', !picnic && !isActive());
  set('privacyCopy', tr(picnic ? 'picnicPrivacy' : 'privacy'));
  document.body.classList.toggle('demo', view.greeting);
  stage.dataset.state = ['speaking', 'listening', 'thinking'].includes(phase) ? phase : 'idle';
  show('visualCue', isActive() && Boolean(view.question));
  if (view.question) $('visualIcon').setAttribute('href', `#${view.question.visual}`);
  show('caption', Boolean(view.caption) && isActive());
  set('captionText', view.caption);
  set('captionSpeaker', tr(view.captionKind === 'question' ? 'englishCaption' : 'talkReply'));
  show('kicker', isActive() && Boolean(view.question));
  set('kicker', tr(view.question?.topic ?? ''));
  show('replay', Boolean(view.question) && isActive()); $('replay').disabled = !isReady();
  show('hint', Boolean(view.question) && isActive()); $('hint').disabled = !isReady();
  show('secondaryActions', Boolean(view.question) && isActive());
  $('skip').disabled = !isReady(); $('endNow').disabled = !isReady();
  show('choices', Boolean(view.question) && view.support && isActive());
  $('choices').querySelectorAll('button').forEach((el) => { el.disabled = !isReady(); });
  show('hintCard', Boolean(view.question) && view.helped && isActive());
  if (view.question) set('hintCard', chooseCopy(view.question.hint, view.question.hintEnglish));
  show('mockControls', view.mode === 'mock' && phase !== 'end');
  $('mockCase').disabled = !isReady();
  show('mockOption', isReady() && view.question?.kind === 'preference');
  set('notice', tr(view.notice));
  if (phase === 'intro') { set('heading', tr(picnic ? 'picnicLink' : 'talkOpening')); set('subheading', tr(picnic ? 'picnicSub' : 'talkSub')); button('talkStart', 'play', !view.mode); }
  else if (phase === 'end') { set('heading', tr(picnic ? (view.basketPacked ? 'picnicFinish' : 'picnicEndEarly') : 'talkEnd')); set('subheading', tr(picnic ? 'picnicFinishSub' : 'talkEndSub')); button('playAgain', 'play'); }
  else if (phase === 'opening') { set('heading', tr('opening')); set('subheading', tr('allowMic')); button('openMic', 'mic', true); }
  else if (phase === 'listening') { set('heading', tr('speakNow')); set('subheading', tr('doneTip')); button('doneSpeaking', 'stop'); }
  else if (phase === 'thinking') { set('heading', tr('thinking')); set('subheading', tr('thinkingSub')); button('wait', 'sound', true); }
  else if (phase === 'speaking') { set('heading', tr(view.captionKind === 'question' ? 'talkAsks' : 'talkReply')); set('subheading', tr(view.greeting ? 'talkSub' : '')); if (automatic() && view.interruptible && view.hands?.active) button('autoStopSpeech', 'mic'); else button('listen', 'sound', true); }
  else {
    set('heading', tr('talkReady'));
    set('subheading', tr(automatic() && view.hands?.active ? 'autoReady' : view.support ? 'talkReadySub' : 'talkReadyVoice'));
    if (automatic()) button(view.hands?.active ? 'speakNow' : 'micResume', 'mic', Boolean(view.hands?.active || view.handsOpening));
    else button('talkButton', 'mic');
  }
  paintProgress();
  renderSummary(phase === 'end' ? view.report : phase === 'intro' ? readReport() : null);
}
function enter(phase, notice = '') {
  clearTimeout(view.armMic);
  view.hands?.disarm();
  view.phase = phase; view.notice = notice;
  if (phase === 'ready') armHandsFree();
  applyView();
}
function armHandsFree() {
  clearTimeout(view.idleMic);
  if (!automatic() || !view.hands?.active || document.hidden) return;
  // Audio output is paused by this point. A short tail guard keeps speaker echo out.
  view.armMic = setTimeout(() => { if (isReady() && !document.hidden) view.hands.arm(); }, 160);
  view.idleMic = setTimeout(() => { if (isReady()) closeHandsFree('micPaused'); }, 60000);
}
function closeHandsFree(notice = '') {
  clearTimeout(view.armMic); clearTimeout(view.idleMic);
  view.hands?.close(); view.handsOpening = null;
  if (!automatic()) return;
  if (notice && view.phase === 'thinking' && automatic()) {
    view.turn?.abort();
    view.phase = 'ready';
  }
  if (notice && isReady()) view.notice = notice;
  applyView();
}
async function openHandsFree() {
  if (!automatic() || view.handsOpening || view.hands?.active || document.hidden) return false;
  view.handsError = false;
  const context = narrator.setup();
  if (!context || !navigator.mediaDevices) { view.handsError = true; return false; }
  view.hands ??= new HandsFree(context);
  const attempt = {};
  view.handsOpening = attempt; applyView();
  try {
    return await view.hands.open((frames, rate) => {
      if (isReady() && view.hands.active && !document.hidden) {
        submitTurn(performance.now(), () => framesToPcm(frames, rate));
      }
    }, () => closeHandsFree('micPaused'));
  } catch { if (view.handsOpening === attempt) view.handsError = true; return false; }
  finally { if (view.handsOpening === attempt) { view.handsOpening = null; applyView(); } }
}
function paintProgress() {
  const list = $('chatProgress');
  const visible = isActive() && Boolean(view.question);
  show('chatProgress', visible);
  if (!visible) return;
  if (!list.children.length) {
    for (let index = 0; index < view.data.rounds; index++) list.append(document.createElement('li'));
  }
  [...list.children].forEach((el, index) => {
    el.dataset.done = String(index < view.completed);
    el.setAttribute('aria-label', chooseCopy(`תור ${index + 1}`, `Turn ${index + 1}`));
    if (index === view.completed) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current');
  });
}
function buildChoices() {
  $('choices').replaceChildren(); $('mockOption').replaceChildren();
  for (const option of view.question.options) {
    const mock = document.createElement('option'); mock.value = option; mock.textContent = option; $('mockOption').append(mock);
    const pick = document.createElement('button');
    pick.type = 'button'; pick.className = 'choice'; pick.lang = 'en'; pick.dir = 'ltr';
    const name = document.createElement('span'); name.textContent = option;
    pick.append(svg(option), name); pick.addEventListener('click', () => choose(option));
    $('choices').append(pick);
  }
}
async function animate(id, label, kind = 'reply', release = null) {
  view.interruptible = kind === 'question';
  view.caption = label; view.captionKind = kind; enter('speaking');
  try {
    const ok = await narrator.play(id, release ? (moment) => {
      if (view.mode === 'voice') view.report.timings.push(Math.round(moment - release));
    } : null);
    const interrupted = !view.interruptible && kind === 'question';
    if (!ok && !interrupted) { set('notice', tr('noSound')); await WAIT(850); }
  } catch { set('notice', tr('noSound')); await WAIT(850); }
  finally { view.interruptible = false; }
}
const playClip = (id, release = null) => animate(id, view.data.clips[id], 'reply', release);
async function askQuestion() {
  await animate(plannedPrompt(), view.question.prompts[view.variant], 'question');
  enter('ready');
}
async function requestNext() {
  const possible = candidates(view.deck);
  if (!possible.length) return null;
  const fallback = { question: possible[0], variant: 0 };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 650);
  try {
    const response = await fetch('/api/next-question', {
      method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: possible.map((q) => q.id), reason: view.deck.reason }),
    });
    if (!response.ok) return fallback;
    const { id, variant } = await response.json();
    const question = possible.find((q) => q.id === id);
    return question && [0, 1].includes(variant) ? { question, variant } : fallback;
  } catch { return fallback; }
  finally { clearTimeout(timeout); }
}
async function loadQuestion(pending) {
  const next = await pending;
  if (!next) { await endChat(); return; }
  view.question = next.question; view.variant = next.variant; view.fixed = false;
  view.attempt = 0; view.helped = false;
  // Once the microphone has failed, keep the picture choices available for the rest
  // of the chat instead of dropping back to voice-only questions.
  view.support = Boolean(view.noMic) || (picnic && view.question.kind === 'preference');
  view.report.topics.add(next.question.topic);
  markAsked(view.deck, next.question);
  if (view.question.noChoices) { $('choices').replaceChildren(); show('choices', false); } else { buildChoices(); show('choices', true); }
  narrator.clip(plannedPrompt());
  await askQuestion();
}
const scriptQuestion = (id) => (view.data.questions || []).find((q) => q.id === id);
async function loadFixed(id) {
  const question = scriptQuestion(id);
  if (!question) { await endChat(); return; }
  view.question = question; view.variant = 0; view.fixed = true;
  view.attempt = 0; view.helped = false; view.support = false;
  view.report.topics.add(question.topic);
  if (question.noChoices) { $('choices').replaceChildren(); show('choices', false); } else { buildChoices(); show('choices', true); }
  narrator.clip(plannedPrompt());
  // Without a working microphone these turns cannot be answered, so do not stop on them.
  if (view.support && question.noChoices) { await conclude('skip'); return; }
  await askQuestion();
}
async function startChat() {
  if (!view.mode || isActive()) return;
  view.basketPacked = false;
  view.deck = newDeck(view.data, lesson); view.completed = 0; view.closing = false; view.question = null;
  view.fixed = false; view.saidBye = false;
  view.report = { mode: view.mode, heard: 0, assisted: 0, skipped: 0, unclear: 0, timings: [], topics: new Set() };
  view.greeting = true;
  const pending = requestNext();
  // Begin the request under the user's Start gesture, but do not arm while Pipkin talks.
  const opened = automatic() ? openHandsFree() : null;
  if (picnic) { view.question = view.data.questions.find((q) => q.id === 'picnic-pick'); }
  await playClip(picnic ? 'picnic-welcome' : 'welcome');
  view.greeting = false;
  // P05 opens with a greeting and a name before the questions start.
  if (!picnic && scriptQuestion('greet-pipkin')) await loadFixed('greet-pipkin');
  else await loadQuestion(pending);
  if (opened) {
    await opened;
    if (isReady() && view.hands?.active) { armHandsFree(); applyView(); }
    else if (isReady() && view.handsError) {
      view.support = true; view.noMic = true; enter('ready', 'noMic');
      // A turn that can only be spoken cannot be answered without a microphone.
      if (view.question?.noChoices) await conclude('skip');
    }
  }
}
async function conclude(result, option = null, release = null) {
  const q = view.question;
  const branch = q.branches?.[option];
  const spoken = ['correct', 'short'].includes(result);
  const assisted = view.helped || result === 'picture' || (view.support && !(picnic && q.kind === 'preference'));
  if (picnic && q.id !== 'picnic-pick' && result !== 'skip') view.basketPacked = true;
  if (spoken) view.report.heard++;
  if (assisted && result !== 'skip') view.report.assisted++;
  if (result === 'skip') view.report.skipped++;
  if (!view.fixed) respond(view.deck, result === 'skip' ? 'unclear' : result, assisted, branch?.next ?? null);
  if (!view.fixed) view.completed++;
  // Ask for the next approved question while the heard answer is acknowledged immediately.
  const pending = (!view.fixed && view.completed < view.data.rounds) ? requestNext() : null;
  if (branch) await animate(`${q.id}-${option}-ack`, branch.ack, 'reply', release);
  else if (result === 'short' && q.example) await animate(`${q.id}-example`, q.example, 'reply', release);
  else if ((result === 'correct' || (picnic && result === 'picture')) && q.ack) await animate(`${q.id}-ack`, q.ack, 'reply', release);
  else if (!(picnic && result === 'skip')) await playClip(result === 'skip' ? 'switch' : result === 'picture' ? 'picture' : 'accepted', release);
  if (view.fixed) {
    // greeting -> name -> the question deck -> goodbye
    if (q.id === 'greet-pipkin' && scriptQuestion('ask-name')) { await WAIT(180); await loadFixed('ask-name'); return; }
    if (q.id === 'ask-name') { await WAIT(180); await loadQuestion(requestNext()); return; }
    await endChat(); return;
  }
  if (pending) { await WAIT(180); await loadQuestion(pending); }
  else if (!picnic && scriptQuestion('say-bye') && !view.saidBye) { view.saidBye = true; await WAIT(180); await loadFixed('say-bye'); }
  else await endChat();
}
function useHint() {
  if (!isReady()) return;
  view.helped = true; view.support = true;
  applyView();
}
async function choose(option) {
  if (!isReady()) return;
  if (view.question.branches?.[option] || option === view.question.answer) {
    await conclude('picture', option);
  } else {
    view.attempt++;
    view.support = true; view.helped = true;
    view.notice = 'notQuite'; applyView();
  }
}
async function handleAnswer(outcome, option, release) {
  if (!validOutcomes.has(outcome) || outcome === 'unavailable') {
    view.support = true; view.noMic = true;
    enter('ready', 'noMic');
    return;
  }
  const q = view.question;
  if (outcome === 'correct' || outcome === 'short') {
    if (!q.options.includes(option)) { await handleAnswer('unclear', null, release); return; }
    await conclude(outcome, option, release);
    return;
  }
  view.attempt++;
  if (outcome === 'unclear') view.report.unclear++;
  if (outcome === 'other') respond(view.deck, 'other');
  else respond(view.deck, 'unclear');
  if (view.attempt >= 2) {
    view.support = true;
    await playClip('choices', release);
    view.caption = q.prompts[view.variant]; view.captionKind = 'question';
    enter('ready');
  } else {
    const repair = outcome === 'other' && q.repair;
    if (repair) await animate(`${q.id}-repair`, repair, 'reply', release);
    else await playClip(outcome === 'other' ? 'echo' : 'unclear', release);
    view.variant = 1 - view.variant;
    await askQuestion();
  }
}
async function beginMic() {
  if (!isReady()) return;
  if (view.mode === 'mock') { enter('listening', 'mockRecording'); return; }
  enter('opening');
  try {
    const context = narrator.setup();
    if (!context) throw new Error('audio unavailable');
    view.mic ??= new Mic(context);
    await view.mic.start(() => sendTurn(), () => enter('listening', 'recording'));
  } catch {
    view.support = true; view.noMic = true;
    // The greeting and the name can only be spoken. Without a microphone, move on
    // to a question the child can answer by tapping instead of leaving them stuck.
    if (view.fixed) { await conclude('skip'); return; }
    enter('ready', 'noMic');
  }
}
async function sendTurn() {
  if (view.phase !== 'listening') return;
  return submitTurn(performance.now(), () => view.mic?.stop());
}
async function submitTurn(release, getBody) {
  enter('thinking');
  const controller = new AbortController(); view.turn = controller;
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const mock = view.mode === 'mock';
    const headers = { 'X-Question': view.question.id };
    if (mock) {
      headers['X-Mock-Case'] = $('mockCase').value;
      headers['X-Mock-Option'] = $('mockOption').value;
    } else headers['Content-Type'] = 'application/octet-stream';
    const body = mock ? undefined : await getBody();
    if (controller.signal.aborted) return;
    if (!mock && !body) { await handleAnswer('unclear', null, release); return; }
    if (mock) await WAIT(350);
    const response = await fetch('/api/chat-turn', { method: 'POST', headers, body, signal: controller.signal });
    if (!response.ok) throw new Error('voice unavailable');
    const data = await response.json();
    if (!controller.signal.aborted) await handleAnswer(data.result, data.option, release);
  } catch { if (view.turn === controller && view.phase === 'thinking') await handleAnswer('unavailable', null, release); }
  finally { clearTimeout(timeout); if (view.turn === controller) view.turn = null; }
}
async function endChat() {
  if (view.closing) return;
  view.closing = true;
  closeHandsFree();
  view.question = null;
  await playClip(picnic && view.basketPacked ? 'picnic-bye' : 'bye');
  view.report.topics = [...view.report.topics];
  if (!picnic) { try { localStorage.setItem(storageKey, JSON.stringify(view.report)); } catch {} }
  enter('end');
  $('summaryTitle').setAttribute('tabindex', '-1');
  $('summaryTitle').focus({ preventScroll: true });
}
function renderSummary(report) {
  show('summary', Boolean(report));
  if (!report) return;
  const topics = Array.isArray(report.topics) ? report.topics.filter((x) => supportedTopics.has(x)) : [];
  set('summaryTopics', topics.length ? `${tr('talkTopics')} ${topics.map(tr).join(chooseCopy(', ', ', '))}` : '');
  $('summaryRows').replaceChildren();
  for (const [key, id] of [['heard','correctSpoken'], ['assisted','assistedTurns'], ['skipped','skippedTurns'], ['unclear','unclearTurns']]) {
    const row = document.createElement('div'); row.className = 'summary-row';
    const count = document.createElement('strong'); count.textContent = Number.isInteger(report[key]) ? report[key] : 0;
    row.append(count, document.createTextNode(tr(id))); $('summaryRows').append(row);
  }
  show('clearSummary', !picnic);
  set('metrics', report.mode === 'mock' ? tr('mockMetrics') : metricsLine(Array.isArray(report.timings) ? report.timings : []));
}

$('primary').addEventListener('click', () => {
  if (view.phase === 'intro' || view.phase === 'end') startChat();
  else if (view.phase === 'ready') {
    if (!automatic()) beginMic();
    else openHandsFree().then((ok) => {
      if (isReady() && ok) enter('ready');
      else if (isReady() && view.handsError && !view.handsOpening && !view.hands?.active) {
        view.support = true; enter('ready', 'noMic');
      }
    });
  }
  else if (view.phase === 'speaking' && view.interruptible && automatic() && view.hands?.active) {
    view.interruptible = false; narrator.stop();
  }
  else if (view.phase === 'listening') sendTurn();
});
$('micMode').addEventListener('change', () => {
  if (isActive()) return;
  view.micMode = $('micMode').value === 'handsfree' ? 'handsfree' : 'ptt';
  try { if (automatic()) localStorage.setItem('pocket-english:mic-mode', 'handsfree'); else localStorage.removeItem('pocket-english:mic-mode'); } catch {}
  applyView();
});
$('pauseMic').addEventListener('click', () => closeHandsFree('micPaused'));
$('replay').addEventListener('click', () => { if (isReady()) askQuestion(); });
$('hint').addEventListener('click', useHint);
$('skip').addEventListener('click', () => { if (isReady()) conclude('skip'); });
$('endNow').addEventListener('click', () => { if (isReady()) endChat(); });
$('clearSummary').addEventListener('click', () => {
  if (!picnic) { try { localStorage.removeItem(storageKey); } catch {} }
  view.report = null; renderSummary(null);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) closeHandsFree('micPaused');
  if (document.hidden && ['listening', 'opening'].includes(view.phase)) {
    view.mic?.close(); enter('ready', 'stoppedMic');
  }
});
window.addEventListener('pagehide', () => { closeHandsFree(); view.mic?.close(); view.turn?.abort(); narrator.stop(); });
localize(() => { document.title = tr(picnic ? 'picnicLink' : 'brand'); applyView(); });

try {
  const [config, data] = await Promise.all([fetch('/api/config').then((r) => r.json()), fetch('/dialogue.json').then((r) => r.json())]);
  if (!['mock', 'voice'].includes(config.mode) || !Array.isArray(data.questions)) throw new Error('missing content');
  view.mode = config.mode; view.data = picnic ? {...data, rounds: 2} : data;
  for (const key of Object.keys(data.clips)) narrator.clip(key);
  for (const question of data.questions) {
    for (const choice of [0, 1]) narrator.clip(`${question.id}-${choice}`);
    for (const type of ['ack','repair','example']) if (question[type]) narrator.clip(`${question.id}-${type}`);
    for (const option of Object.keys(question.branches || {})) narrator.clip(`${question.id}-${option}-ack`);
  }
  applyView();
} catch { set('notice', tr('cannotStart')); }
