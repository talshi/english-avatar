import { mountArt } from './art.js';
import { localize, tr, chooseCopy } from './locale.js';
import { Narrator } from './narrator.js';

const $ = (id) => document.getElementById(id);
const stage = document.querySelector('.practice-stage');
mountArt(stage);
const lesson = {
  '/colors': { title:'colorLesson', heading:'colorHeading', audio:'colors', demos:[['red','ball'],['blue','ball']], modes:['kite','gift'] },
  '/revisit': { title:'revisitLesson', heading:'revisitHeading', audio:'revisit', demos:[], modes:['basket','rabbit','parcel'] },
  '/toyshop': { title:'toyshopLesson', heading:'toyshopHeading', audio:'toyshop', intro:'toyshopIntro', demos:[['blue-ball','toyshop'],['red-kite','toyshop']], modes:['toyshop'], combos:['blue-ball','red-ball','blue-kite','red-kite'] },
}[location.pathname] || { title:'practiceLink', heading:'practiceHeading', audio:'practice', demos:[['jump','dog'],['run','dog']], modes:['cat','rabbit'] };
const narrator = new Narrator(`/audio/${lesson.audio}`, stage.querySelector('.mouth'));
const options = $('practicePictures');
let phase = 'intro', loaded = false, busy = false, index = 0, helped = false, retry = false, heard = false, solved = '', notice = '';
let result = { practiceIndependent: 0, practiceSupported: 0, practiceSkipped: 0 };
let rounds;
const { demos } = lesson;
const swap = () => Math.random() < .5;
const arrange = (choices) => (swap() ? [...choices] : [...choices].reverse());
function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; --i) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function setRounds() {
  if (lesson.combos) {
    // Colour plus toy: every round asks for one combination and shows all four.
    rounds = shuffled(lesson.combos).slice(0, 3).map((target) => ({ target, scene: 'toyshop', order: shuffled(lesson.combos) }));
    return;
  }
  if (lesson.audio === 'revisit') {
    const skills = [['water','apple'],['jump','run'],['red','blue']];
    rounds = skills.map((choices, i) => ({ target: swap() ? choices[0] : choices[1], scene: lesson.modes[i], order: arrange(choices) }));
    return;
  }
  const values = demos.map(([key]) => key);
  rounds = arrange(values).map((target, i) => ({ target, scene: lesson.modes[i], order: arrange(values) }));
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
function itemDrawing(scene, word) {
  const color = {red:'#dc4f4e',blue:'#3679c9'}[word];
  const edge = {red:'#963939',blue:'#285590'}[word];
  let art;
  if (scene === 'ball') art = `<circle cx="72" cy="54" r="35" fill="${color}" stroke="${edge}" stroke-width="3"/><path d="M41 43q42 27 61 25M68 20q-18 30 13 68" stroke="#fff" opacity=".45" stroke-width="4"/>`;
  else if (scene === 'kite') art = `<path d="M72 14l34 32-34 33-34-33z" fill="${color}" stroke="${edge}" stroke-width="3"/><path d="M72 15v62m-33-31h66m-33 33q21 10 0 24" fill="none" stroke="#fcf3dd" stroke-width="2.5"/>`;
  else if (scene === 'basket') art = `<path d="M46 56q26-32 52 0" fill="none" stroke="#a3763f" stroke-width="4" stroke-linecap="round"/><use href="#${word}" x="47" y="20" width="50" height="50"/><path d="M30 64h84l-9 28q-33 7-66 0z" fill="#c99862" stroke="#7d5b3a" stroke-width="3"/><path d="M30 64h84M52 68l3 26M72 68v27M92 68l-3 26" stroke="#8a6338" stroke-width="2"/>`;
  else art = `<rect x="38" y="39" width="68" height="52" rx="7" fill="${color}" stroke="${edge}" stroke-width="3"/><path d="M37 54h70M72 40v51" stroke="#fff1bc" stroke-width="6"/><path d="M72 41c-27 0-26-29-13-18 8 6 13 18 13 18s4-12 12-18c14-11 14 18-12 18z" fill="none" stroke="#ae813e" stroke-width="3"/>`;
  const ground = {ball:'#eee7d4',kite:'#dcebf1',gift:'#eddfce',parcel:'#e5dfef',basket:'#e4ecd6'}[scene];
  return `<svg viewBox="0 0 144 108" aria-hidden="true"><rect x="2" y="2" width="140" height="104" rx="14" fill="${ground}"/>${art}</svg>`;
}
function sceneDrawing(scene, word) {
  if (scene === 'toyshop') { const [colour, object] = word.split('-'); return itemDrawing(object, colour); }
  return ['dog','cat','rabbit'].includes(scene) ? drawing(scene, word) : itemDrawing(scene, word);
}
function drawPictures() {
  options.replaceChildren();
  options.dir = 'ltr';
  const order = phase === 'model' ? [demos[index][0]] : rounds[index].order;
  const scene = phase === 'model' ? demos[index][1] : rounds[index].scene;
  for (const [position, action] of order.entries()) {
    const el = document.createElement(phase === 'model' ? 'div' : 'button');
    el.className = 'practice-picture';
    el.dataset.action = action;
    el.dataset.scene = scene;
    el.innerHTML = sceneDrawing(scene, action);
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
  const heading = { intro: lesson.heading, model: 'practiceWatch', quiz: 'practicePick', end: 'practiceEnd' }[phase];
  $('heading').textContent = tr(heading);
  $('practiceTitle').textContent = tr(lesson.title);
  $('subheading').textContent = tr(lesson.intro || (lesson.audio === 'revisit' ? 'revisitIntro' : 'practiceIntro'));
  $('subheading').hidden = phase !== 'intro';
  $('notice').textContent = notice ? tr(notice) : '';
  $('practiceStep').textContent = playing ? `${1 + index + (phase === 'quiz' ? demos.length : 0)} / ${demos.length + rounds.length}` : '';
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
  const ok = await play(phase === 'model' ? `start-${demos[index][0]}` : `find-${rounds[index].target}`);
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
    phase = demos.length ? 'model' : 'quiz'; index = 0;
  } else if (phase === 'model' && heard) {
    if (++index >= demos.length) { phase = 'quiz'; index = 0; }
  } else if (phase === 'quiz') {
    if (!solved) result.practiceSkipped++;
    if (++index === rounds.length) { phase = 'end'; render(); $('parentTitle').focus(); return; }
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
localize(() => { document.title = tr(lesson.title); render(); });
try {
  const response = await fetch(`/${lesson.audio}.json`);
  if (!response.ok) throw new Error('missing audio index');
  const clips = await response.json();
  for (const key of Object.keys(clips)) narrator.clip(key);
  loaded = true; render();
} catch { notice = 'cannotStart'; render(); }
