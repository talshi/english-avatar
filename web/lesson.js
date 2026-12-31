/* Animal guessing game. Pipkin asks in English, Nili translates into Hebrew when the
   child taps the question mark, and the answer is repeated back with the target word.
   Every line is pre-generated audio: nothing a child says leaves the machine, and
   nothing is saved. Animation uses SVG attributes, not inline styles, so the app's
   content security policy stays strict. */
import { symbols } from './art.js';
import { Mic } from './mic.js';

const AUDIO = '/audio/lesson';
const $ = (id) => document.getElementById(id);

// The app's own symbol set carries the cat and the dog; the lesson adds three more.
document.getElementById('sprites').insertAdjacentHTML('afterbegin',
  symbols.slice(symbols.indexOf('>') + 1).replace(/<\/svg>\s*$/, ''));

const state = { lines: {}, rounds: [], index: 0, firstTry: 0, helped: 0, used: [], playing: null, busy: false, helpedThisRound: false };
let ctx = null;

const pip = $('pip');
const nili = $('nili');
const pipMouth = pip.querySelector('.mouth');
const niliMouth = nili.querySelector('.fMouth');
const pipHead = pip.querySelector('.head');
const niliHead = nili.querySelector('.fHead');

function focusOn(who) {
  // Both characters stay fully visible: the one speaking simply steps forward and the
  // other turns to look at them. A faded character reads as broken, not as listening.
  $('pipWrap').classList.toggle('speaking', who === 'pip');
  $('niliWrap').classList.toggle('speaking', who === 'nili');
  const speaker = who === 'pip' ? pipHead : niliHead;
  const listener = who === 'pip' ? niliHead : pipHead;
  speaker.removeAttribute('transform');
  // The listener turns towards whoever is talking.
  listener.setAttribute('transform', `rotate(${who === 'pip' ? -10 : 10} 0 100) translate(${who === 'pip' ? -8 : 8} 0)`);
}

function mouthShape(mouth, v) {
  if (v < 0.07) { mouth.setAttribute('opacity', '0'); mouth.setAttribute('transform', 'scale(1 0.1)'); }
  else if (v < 0.3) { mouth.setAttribute('opacity', '1'); mouth.setAttribute('transform', 'scale(0.65 0.5)'); }
  else if (v < 0.6) { mouth.setAttribute('opacity', '1'); mouth.setAttribute('transform', 'scale(0.85 0.8)'); }
  else { mouth.setAttribute('opacity', '1'); mouth.setAttribute('transform', 'scale(1.05 1)'); }
}

/* Play one pre-generated line and move that character's mouth with the sound. */
function speak(who, key) {
  return new Promise((resolve) => {
    const audio = new Audio(`${AUDIO}/${key}.wav`);
    ctx ??= new AudioContext();
    const source = ctx.createMediaElementSource(audio);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    analyser.connect(ctx.destination);
    const buf = new Float32Array(analyser.fftSize);
    const mouth = who === 'pip' ? pipMouth : niliMouth;
    const bubble = $(who === 'pip' ? 'enBubble' : 'heBubble');
    // The words on screen match the words being said, for a parent reading along.
    // The audio needs the vowel points; a reader does not.
    bubble.textContent = (state.lines[key] || '').replace(/[\u0591-\u05C7]/g, '');
    bubble.classList.add('on');
    focusOn(who);
    state.playing = audio;
    let live = true;
    const tick = () => {
      if (!live) return;
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      mouthShape(mouth, Math.min(1, Math.sqrt(sum / buf.length) * 6));
      requestAnimationFrame(tick);
    };
    const done = () => {
      if (!live) return;
      live = false;
      state.playing = null;
      mouth.setAttribute('opacity', '0');
      bubble.classList.remove('on');
      $('pipWrap').classList.remove('speaking');
      $('niliWrap').classList.remove('speaking');
      pipHead.removeAttribute('transform');
      niliHead.removeAttribute('transform');
      resolve();
    };
    audio.onended = done;
    audio.onerror = done;
    ctx.resume().then(() => audio.play().catch(done));
    tick();
  });
}

function stopSpeaking() {
  if (state.playing) { state.playing.pause(); state.playing = null; }
}

function optionButtons(animal, onPick) {
  const box = $('answers');
  box.innerHTML = '';
  const others = state.rounds.filter((item) => item.id !== animal.id);
  const picks = [animal, others[state.index % others.length], others[(state.index + 2) % others.length]]
    .sort(() => Math.random() - 0.5);
  for (const pick of picks) {
    const button = document.createElement('button');
    button.className = 'answer';
    button.dataset.id = pick.id;
    button.innerHTML = `<svg viewBox="0 0 64 64"><use href="#${pick.id}"></use></svg>`;
    button.addEventListener('click', () => onPick(pick, button));
    box.append(button);
  }
  const help = document.createElement('button');
  help.className = 'help';
  help.textContent = '?';
  help.setAttribute('aria-label', 'תרגום');
  help.addEventListener('click', () => onPick(null, help));
  box.append(help);

  const micButton = document.createElement('button');
  micButton.className = 'mic';
  micButton.setAttribute('aria-label', 'לדבר');
  micButton.innerHTML = '<svg viewBox="0 0 24 24"><use href="#mic"></use></svg>';
  micButton.addEventListener('click', () => listen(micButton, animal, onPick));
  box.append(micButton);
}

async function round(index) {
  state.index = index;
  state.helpedThisRound = false;
  const animal = state.rounds[index];
  $('answers').innerHTML = '';
  await speak('pip', `en_${animal.id}_clue`);
  if (state.index !== index) return;
  optionButtons(animal, async (pick, button) => {
    if (state.busy) return;
    state.busy = true;
    stopSpeaking();
    if (pick === null) {
      // Help: Nili says the clue in Hebrew, then Pipkin says it once more in English.
      state.helped += 1;
      state.helpedThisRound = true;
      await speak('nili', `he_${animal.id}`);
      await speak('pip', `en_${animal.id}_hint`);
      state.busy = false;
      return;
    }
    if (pick.id === animal.id) {
      if (!state.helpedThisRound) state.firstTry += 1;
      state.used.push(animal.word);
      button.classList.add('right');
      await speak('pip', `en_${animal.id}_recast`);
      showReveal(animal);
      state.busy = false;
      return;
    }
    button.classList.add('wrong');
    await speak('pip', 'en_wrong');
    button.classList.remove('wrong');
    state.busy = false;
  });
}

/* A spoken answer: press, say the animal, and the recognizer decides which one it was.
   Only the animal's name leaves the recognizer, never the child's words. */
async function listen(button, animal, onPick) {
  if (state.busy) return;
  if (!state.mic) state.mic = new Mic(new AudioContext());
  if (!state.recording) {
    state.recording = true;
    button.classList.add('listening');
    try {
      await state.mic.start(() => {}, () => {});
    } catch {
      state.recording = false;
      button.classList.remove('listening');
      button.classList.add('unavailable');
      return;
    }
    return;
  }
  state.recording = false;
  button.classList.remove('listening');
  const clip = await state.mic.stop();
  if (!clip) return;
  const body = clip instanceof Blob ? await clip.arrayBuffer() : clip;
  try {
    const response = await fetch('/api/lesson-answer', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body });
    const answer = await response.json();
    const picked = state.rounds.find((item) => item.id === answer.animal);
    if (picked) onPick(picked, button.closest('.answers').querySelector(`.answer[data-id="${picked.id}"]`) || button);
    else await speak('pip', 'en_wrong');
  } catch {
    await speak('pip', 'en_wrong');
  }
}

function showReveal(animal) {
  $('revealArt').innerHTML = `<use href="#${animal.id}"></use>`;
  $('revealWord').textContent = animal.word;
  $('reveal').classList.add('on');
  setTimeout(() => {
    $('reveal').classList.remove('on');
    if (state.index + 1 < state.rounds.length) round(state.index + 1);
    else finish();
  }, 2400);
}

async function finish() {
  $('answers').innerHTML = '';
  await speak('pip', 'en_outro');
  const list = $('summaryList');
  list.innerHTML = '';
  for (const word of state.used) {
    const item = document.createElement('li');
    item.textContent = word;
    list.append(item);
  }
  $('summaryNote').textContent = state.used.length === state.rounds.length
    ? (state.firstTry === state.rounds.length ? 'כל חמשת הניחושים נכונים, בלי עזרה.' : `כל חמשת הניחושים נכונים. בעזרת תרגום ב-${state.helped} סיבובים.`)
    : 'המשחק נעצר לפני הסוף.';
  $('summary').classList.add('on');
}

async function start() {
  $('start').classList.add('gone');
  if (!state.rounds.length) {
    const script = await fetch('/lesson.json').then((response) => response.json());
    state.rounds = script.animals;
    state.lines = {
      en_intro: script.intro_en, en_wrong: script.wrong_en, en_outro: script.outro_en,
      he_intro: script.intro_he,
    };
    for (const animal of script.animals) {
      state.lines[`en_${animal.id}_clue`] = animal.clue_en;
      state.lines[`en_${animal.id}_hint`] = animal.hint_en;
      state.lines[`en_${animal.id}_recast`] = animal.recast_en;
      state.lines[`he_${animal.id}`] = animal.clue_he;
    }
  }
  await speak('pip', 'en_intro');
  await round(0);
}

$('startButton').addEventListener('click', start);
$('again').addEventListener('click', () => {
  state.index = 0; state.firstTry = 0; state.helped = 0; state.used = [];
  $('summary').classList.remove('on');
  start();
});
window.lessonState = state;
