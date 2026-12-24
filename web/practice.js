import { mountArt } from './art.js';
import { localize, tr, chooseCopy } from './locale.js';
import { Narrator } from './narrator.js';

const $ = (id) => document.getElementById(id);
const stage = document.querySelector('.practice-stage');
mountArt(stage);
const narrator = new Narrator('/audio/practice', stage.querySelector('.mouth'));
const options = $('practicePictures');
let phase = 'intro', loaded = false, busy = false, index = 0, helped = false, retry = false, heard = false, solved = '', notice = '';
let result = { practiceIndependent: 0, practiceSupported: 0, practiceSkipped: 0 };
let rounds;
const demos = ['jump', 'run'];
const swap = () => Math.random() < .5;
function setRounds() {
  const targets = swap() ? ['run','jump'] : ['jump','run'];
  const first = swap() ? ['run','jump'] : ['jump','run'];
  rounds = targets.map((target, i) => ({ target, animal: i ? 'rabbit' : 'cat', order: i && swap() ? [...first].reverse() : first }));
}
function drawing(animal, action) {
  const isJump = action === 'jump';
  const tone = { dog: '#c48651', cat: '#da8057', rabbit: '#aaa6bc' }[animal];
  const head = animal === 'rabbit' ? '<path d="M91 39 90 25q4-11 8-2l4 15m-3 0 4-16q5-9 8 0l-3 21" fill="#c4bace"/>' : `<use href="#${animal}" x="84" y="24" width="39" height="39"/>`;
  return `<svg viewBox="0 0 144 108" aria-hidden="true">
    <rect x="2" y="2" width="140" height="104" rx="14" fill="#f2ebcf"/>
    <path d="M9 87q35-8 126 0v18H9z" fill="#cfdaaf"/>
    <path d="M8 90q50-5 127 0" stroke="#8ca379" stroke-width="2"/>
    ${isJump ? '<path d="M43 81q-6-14 0-28m-9 13-6 12m44 4 3-13" stroke="#598e79" stroke-width="3" stroke-linecap="round" stroke-dasharray="4 6"/>' : '<path d="M17 61h17m-25 8h20m-10 8h12" stroke="#598e79" stroke-width="3" stroke-linecap="round"/>'}
    <g transform="${isJump ? 'translate(-5,-12) rotate(-6 76 53)' : 'translate(0,0)'}" stroke="#674c40" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
      <path d="M55 57q-11 1-19-8" fill="none"/>
      <ellipse cx="67" cy="60" rx="25" ry="14" fill="${tone}"/>
      <path d="${isJump ? 'M49 65q-10 7 3 8m6-6q2 8 13 6m10-8q7 7 14 2m-7-9q11 6 17 2' : 'M52 67 40 76 33 87m25-18 8 10-1 7m14-18 5 11-6 8m10-21 13 10 10 2'}" fill="none" stroke-width="5"/>
      ${animal==='rabbit' ? '<circle cx="100" cy="47" r="14" fill="#c4bace"/><circle cx="108" cy="46" r="1.5" fill="#674c40"/>' : ''}${head}
    </g></svg>`;
}
function drawPictures() {
  options.replaceChildren();
  options.dir = 'ltr';
  const order = phase === 'model' ? [demos[index]] : rounds[index].order;
  for (const [position, action] of order.entries()) {
    const el = document.createElement(phase === 'model' ? 'div' : 'button');
    el.className = 'practice-picture';
    el.dataset.action = action;
    el.innerHTML = drawing(phase === 'model' ? 'dog' : rounds[index].animal, action);
    if (phase === 'quiz') {
      el.type = 'button';
      // Position name does not reveal the English answer before choosing.
      el.setAttribute('aria-label', chooseCopy(`תְּמוּנָה ${position + 1}`, `Picture ${position + 1}`));
      el.disabled = busy || !heard || Boolean(solved);
      el.dataset.mark = (helped && action === rounds[index].target) || solved === action ? 'true' : 'false';
      el.addEventListener('click', () => pick(action));
    }
    options.append(el);
  }
}
function render() {
  const playing = phase === 'model' || phase === 'quiz';
  const heading = { intro: 'practiceHeading', model: 'practiceWatch', quiz: 'practicePick', end: 'practiceEnd' }[phase];
  $('heading').textContent = tr(heading);
  $('subheading').hidden = phase !== 'intro';
  $('notice').textContent = notice ? tr(notice) : '';
  $('practiceStep').textContent = playing ? `${1+index+(phase==='quiz'?2:0)} / 4` : '';
  options.hidden = !playing;
  if (playing) drawPictures(); else options.replaceChildren();
  $('practiceMain').hidden = phase === 'quiz' && !solved;
  $('practiceMain').textContent = tr(phase === 'intro' ? 'start' : phase === 'end' ? 'playAgain' : 'next');
  $('practiceMain').disabled = !loaded || busy || (phase==='model' && !heard);
  $('practiceReplay').hidden = !playing || Boolean(solved);
  $('practiceReplay').disabled = busy;
  $('practiceHint').hidden = phase !== 'quiz' || Boolean(solved);
  $('practiceHint').disabled = busy || !heard || helped;
  $('practiceSkip').hidden = phase !== 'quiz' || Boolean(solved);
  $('practiceSkip').disabled = busy;
  $('practiceReport').hidden = phase !== 'end';
  if (phase === 'end') $('practiceResults').replaceChildren(...Object.entries(result).map(([name,n]) => {
    const row = document.createElement('p'); row.textContent = `${tr(name)} ${n}`; return row;
  }));
}
async function play(key) {
  busy = true; stage.dataset.state = 'speaking'; render();
  let ok = false;
  try { ok = await narrator.play(key); } catch {}
  stage.dataset.state = 'idle'; busy = false;
  return ok;
}
async function prompt() {
  if (busy || solved || !['model','quiz'].includes(phase)) return;
  notice = '';
  const ok = await play(phase === 'model' ? `start-${demos[index]}` : `find-${rounds[index].target}`);
  heard ||= ok;
  if (!ok) notice = 'practiceNoSound';
  render();
}
async function pick(action) {
  if (busy || !heard || solved || phase !== 'quiz') return;
  if (action !== rounds[index].target) {
    retry = true; notice = 'practiceRetry'; render(); $('practiceReplay').focus(); return;
  }
  solved = action;
  result[helped || retry ? 'practiceSupported' : 'practiceIndependent']++;
  notice = 'practiceWorked';
  if (!await play(`got-${action}`)) notice = 'practiceNoSound';
  render(); $('practiceMain').focus();
}
async function advance() {
  if (busy || !loaded) return;
  if (phase === 'intro' || phase === 'end') {
    setRounds(); result = { practiceIndependent: 0, practiceSupported: 0, practiceSkipped: 0 };
    phase = 'model'; index = 0;
  } else if (phase === 'model' && heard) {
    if (index === 0) index++; else { phase = 'quiz'; index = 0; }
  } else if (phase === 'quiz') {
    if (!solved) result.practiceSkipped++;
    if (++index === 2) { phase = 'end'; render(); $('parentTitle').focus(); return; }
  } else return;
  helped = false; retry = false; heard = false; solved = '';
  await prompt();
}
$('practiceMain').addEventListener('click', advance);
$('practiceReplay').addEventListener('click', prompt);
$('practiceSkip').addEventListener('click', advance);
$('practiceHint').addEventListener('click', () => {
  if (busy || !heard || solved || phase !== 'quiz') return;
  helped = true; render(); options.querySelector('button').focus();
});
window.addEventListener('pagehide', () => narrator.stop());
localize(() => { document.title = tr('practiceLink'); render(); });
try {
  const response = await fetch('/practice.json');
  if (!response.ok) throw new Error('missing audio index');
  const clips = await response.json();
  for (const key of Object.keys(clips)) narrator.clip(key);
  loaded = true; render();
} catch { notice = 'cannotStart'; render(); }
