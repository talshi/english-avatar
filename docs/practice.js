import { mountArt } from './art.js';
import { localize, tr, chooseCopy } from './locale.js';
import { Narrator } from './narrator.js';

const $ = (id) => document.getElementById(id);
const stage = document.querySelector('.practice-stage');
mountArt(stage);
const requested = new URLSearchParams(location.search).get('lesson');
const path = requested ? `/${requested}` : (location.pathname.replace(/\/+$/, '') || '/');
const lesson = {
  '/colors': { title:'colorLesson', heading:'colorHeading', audio:'colors', demos:[['red','ball'],['blue','ball']], modes:['kite','gift'] },
  '/revisit': { title:'revisitLesson', heading:'revisitHeading', audio:'revisit', demos:[], modes:['basket','rabbit','parcel'] },
  '/toyshop': { title:'toyshopLesson', heading:'toyshopHeading', audio:'toyshop', intro:'toyshopIntro', demos:[['blue-ball','toyshop'],['red-kite','toyshop']], modes:['toyshop'], combos:['blue-ball','red-ball','blue-kite','red-kite'] },
  '/park': { title:'parkLesson', heading:'parkHeading', audio:'park', intro:'parkIntro', demos:[['blue-tree','park'],['red-water','park']], modes:['park'], scene:'park', combos:['blue-tree','blue-water','red-tree','red-water'] },
  '/zoo': { title:'zooLesson', heading:'zooHeading', audio:'zoo', intro:'zooIntro', demos:[['cat-jump','zoo'],['fish-swim','zoo']], modes:['zoo'], scene:'zoo', combos:['cat-jump','dog-run','fish-swim','duck-swim'] },
  '/birthday': { title:'birthdayLesson', heading:'birthdayHeading', audio:'birthday', intro:'birthdayIntro', demos:[['two-balloons','birthday'],['three-cakes','birthday']], modes:['birthday'], scene:'birthday', combos:['two-balloons','three-balloons','two-cakes','three-cakes'] },
  '/putaway': { title:'putawayLesson', heading:'putawayHeading', audio:'putaway', intro:'putawayIntro', demos:[['book-bag','putaway'],['pencil-desk','putaway']], modes:['putaway'], scene:'putaway', combos:['book-bag','book-desk','pencil-bag','pencil-desk'] },
}[path] || { title:'practiceLink', heading:'practiceHeading', audio:'practice', demos:[['jump','dog'],['run','dog']], modes:['cat','rabbit'] };
const narrator = new Narrator(`audio/${lesson.audio}`, stage.querySelector('.mouth'));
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
    const scene = lesson.scene || 'toyshop';
    rounds = shuffled(lesson.combos).slice(0, 3).map((target) => ({ target, scene, order: shuffled(lesson.combos) }));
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
// Object plus place: the same object shown once in the bag and once on the desk,
// so the child has to hear both parts of "Put the book in the bag."
function putawayDrawing(word) {
  const [object, place] = word.split('-');
  const item = (dy) => object === 'book'
    ? `<rect x="50" y="${30 + dy}" width="44" height="34" rx="4" fill="#3f7fbf" stroke="#2b5b8c" stroke-width="3"/><path d="M57 ${31 + dy}v32" stroke="#f4f7fb" stroke-width="3" opacity=".8"/>`
    : `<rect x="58" y="${24 + dy}" width="15" height="44" rx="2" fill="#f2c14e" stroke="#c99a2e" stroke-width="2.5"/><path d="M58 ${24 + dy}l7.5-12 7.5 12z" fill="#f0dfc4" stroke="#c99a2e" stroke-width="2.5"/><path d="M62.5 ${19 + dy}l3-5 3 5z" fill="#4a4a4a"/>`;
  const ground = place === 'bag' ? '#eef1e2' : '#f2e9d8';
  const scene = place === 'bag'
    // the object peeks out of an open bag
    ? `${item(-26)}<path d="M40 44h64l-6 46q-26 7-52 0z" fill="#c98f5f" stroke="#8a5c36" stroke-width="3"/><path d="M40 44q32-15 64 0" fill="none" stroke="#8a5c36" stroke-width="4"/><path d="M50 44q0-19 22-19t22 19" fill="none" stroke="#8a5c36" stroke-width="3"/><path d="M52 62h40" stroke="#a97445" stroke-width="2.5" opacity=".8"/>`
    // the object rests on the desk top
    : `${item(place === 'desk' && object === 'book' ? -8 : -12)}<rect x="24" y="56" width="96" height="10" rx="4" fill="#bd8f5f" stroke="#8a6134" stroke-width="2.5"/><rect x="34" y="66" width="10" height="30" rx="2" fill="#a97c50"/><rect x="100" y="66" width="10" height="30" rx="2" fill="#a97c50"/>`;
  return `<svg viewBox="0 0 144 108" aria-hidden="true"><rect x="2" y="2" width="140" height="104" rx="14" fill="${ground}"/>${scene}</svg>`;
}
// How many: the same party things in two small quantities, so the child has to
// count what it hears instead of just recognising the object.
function birthdayDrawing(word) {
  const [count, object] = word.split('-');
  const total = { two: 2, three: 3 }[count];
  const ground = object === 'balloons' ? '#e9f0f6' : '#f6ece0';
  let art = '';
  if (object === 'balloons') {
    const tones = ['#dc4f4e', '#3679c9', '#e2a53c'];
    for (let i = 0; i < total; ++i) {
      const x = 40 + i * 32;
      const y = 34 + (i % 2) * 6;
      art += `<path d="M${x} ${y + 26}q-6 14 2 22" fill="none" stroke="#8a7f6b" stroke-width="2"/>`
        + `<ellipse cx="${x}" cy="${y + 12}" rx="14" ry="17" fill="${tones[i]}" stroke="#00000018" stroke-width="2"/>`
        + `<path d="M${x - 4} ${y + 2}q4-5 8 0" fill="none" stroke="#ffffff90" stroke-width="3"/>`;
    }
  } else {
    for (let i = 0; i < total; ++i) {
      const x = 26 + i * 33;
      art += `<rect x="${x}" y="${58}" width="28" height="26" rx="5" fill="#f3d9b0" stroke="#b98a5c" stroke-width="2.5"/>`
        + `<path d="M${x} 64h28" stroke="#e0b98a" stroke-width="3"/>`
        + `<rect x="${x + 11}" y="${44}" width="4" height="14" fill="#c9a06b"/>`
        + `<path d="M${x + 13} ${44}q-5-8 0-11 5 3 0 11" fill="#f0a53c"/>`;
    }
  }
  return `<svg viewBox="0 0 144 108" aria-hidden="true"><rect x="2" y="2" width="140" height="104" rx="14" fill="${ground}"/>${art}</svg>`;
}
// Animals and what they can do: the animal carries the meaning, the action shows it.
function zooDrawing(word) {
  const [animal, action] = word.split('-');
  const ground = action === 'swim' ? '#dceaf2' : '#eef1e2';
  const body = {
    cat: '<ellipse cx="70" cy="58" rx="26" ry="20" fill="#e0a15e" stroke="#a9743f" stroke-width="3"/>'
      + '<circle cx="70" cy="40" r="17" fill="#e0a15e" stroke="#a9743f" stroke-width="3"/>'
      + '<path d="M58 27l-3-11 10 6m7 5 3-11-10 6" fill="#e0a15e" stroke="#a9743f" stroke-width="3"/>'
      + '<circle cx="64" cy="39" r="2.4" fill="#3b2a1e"/><circle cx="76" cy="39" r="2.4" fill="#3b2a1e"/>'
      + '<path d="M70 44l-3 3h6z" fill="#3b2a1e"/><path d="M52 42l-10-3m10 8-11 2m28-7 10-3m-10 8 11 2" stroke="#a9743f" stroke-width="2"/>'
      + '<path d="M92 62q14-6 8-20" fill="none" stroke="#a9743f" stroke-width="5" stroke-linecap="round"/>',
    dog: '<ellipse cx="70" cy="58" rx="27" ry="19" fill="#c48651" stroke="#8a5c36" stroke-width="3"/>'
      + '<circle cx="70" cy="40" r="17" fill="#c48651" stroke="#8a5c36" stroke-width="3"/>'
      + '<path d="M55 30q-8 4-4 16 6 4 9-2z" fill="#a9713f" stroke="#8a5c36" stroke-width="2.5"/>'
      + '<path d="M85 30q8 4 4 16-6 4-9-2z" fill="#a9713f" stroke="#8a5c36" stroke-width="2.5"/>'
      + '<circle cx="64" cy="39" r="2.4" fill="#3b2a1e"/><circle cx="76" cy="39" r="2.4" fill="#3b2a1e"/>'
      + '<ellipse cx="70" cy="47" rx="5" ry="4" fill="#3b2a1e"/>'
      + '<path d="M92 62q13-8 6-18" fill="none" stroke="#8a5c36" stroke-width="5" stroke-linecap="round"/>',
    fish: '<ellipse cx="68" cy="56" rx="26" ry="16" fill="#5aa6d8" stroke="#2f6f9c" stroke-width="3"/>'
      + '<path d="M94 56l18-12v24z" fill="#5aa6d8" stroke="#2f6f9c" stroke-width="3"/>'
      + '<circle cx="58" cy="51" r="2.6" fill="#123244"/>'
      + '<path d="M66 44q8-9 14 0" fill="none" stroke="#2f6f9c" stroke-width="3"/>',
    duck: '<ellipse cx="70" cy="58" rx="24" ry="16" fill="#f0dfa8" stroke="#b99a4e" stroke-width="3"/>'
      + '<circle cx="56" cy="40" r="12" fill="#f0dfa8" stroke="#b99a4e" stroke-width="3"/>'
      + '<path d="M44 40l-11 4 11 5z" fill="#e2a53c" stroke="#b07f24" stroke-width="2"/>'
      + '<circle cx="53" cy="37" r="2.2" fill="#3b2a1e"/>'
      + '<path d="M78 50q10-8 4-18" fill="none" stroke="#b99a4e" stroke-width="4" stroke-linecap="round"/>',
  }[animal];
  const cue = {
    jump: '<path d="M44 30q26-22 56 0" fill="none" stroke="#5b8f6a" stroke-width="3" stroke-dasharray="5 6"/>'
      + '<path d="M96 26l6 6-8 3z" fill="#5b8f6a"/>',
    run: '<path d="M26 46h16m-22 10h18m-14 10h14" stroke="#8fa07c" stroke-width="3" stroke-linecap="round"/>',
    swim: '<path d="M22 84q10-7 20 0t20 0 20 0 20 0" fill="none" stroke="#6fa6c4" stroke-width="3"/>'
      + '<path d="M30 94q10-7 20 0t20 0 20 0" fill="none" stroke="#6fa6c4" stroke-width="2.5" opacity=".7"/>',
  }[action];
  return `<svg viewBox="0 0 144 108" aria-hidden="true"><rect x="2" y="2" width="140" height="104" rx="14" fill="${ground}"/>${cue}${body}</svg>`;
}
// A new place with the same words: a park with a tree and a pond, so the child has
// to use what was learned somewhere else instead of recognising the old picture.
function parkDrawing(word) {
  const [colour, place] = word.split('-');
  const tone = { blue: '#3679c9', red: '#dc4f4e' }[colour];
  const edge = { blue: '#285590', red: '#963939' }[colour];
  const ball = (x, y) => `<circle cx="${x}" cy="${y}" r="13" fill="${tone}" stroke="${edge}" stroke-width="2.5"/>`
    + `<path d="M${x - 12} ${y - 4}q12 8 23 6" stroke="#ffffff80" stroke-width="2.5" fill="none"/>`;
  const tree = '<rect x="40" y="46" width="9" height="34" rx="3" fill="#9c7042"/>'
    + '<circle cx="44" cy="38" r="19" fill="#6f9b62"/><circle cx="58" cy="44" r="14" fill="#7fac6f"/>'
    + '<circle cx="32" cy="46" r="13" fill="#5f8b55"/>';
  const pond = '<ellipse cx="104" cy="72" rx="26" ry="12" fill="#7fb6d6" stroke="#5d94b4" stroke-width="2.5"/>'
    + '<path d="M88 72q8-5 16 0t14 0" fill="none" stroke="#eaf6fb" stroke-width="2"/>';
  const resting = place === 'tree' ? ball(62, 84) : ball(104, 70);
  const grass = '<path d="M8 92q64-8 128 0v8H8z" fill="#c9dcae"/>';
  return `<svg viewBox="0 0 144 108" aria-hidden="true"><rect x="2" y="2" width="140" height="104" rx="14" fill="#eaf2f8"/>`
    + `${grass}${tree}${pond}${resting}</svg>`;
}
function sceneDrawing(scene, word) {
  if (scene === 'park') return parkDrawing(word);
  if (scene === 'zoo') return zooDrawing(word);
  if (scene === 'birthday') return birthdayDrawing(word);
  if (scene === 'putaway') return putawayDrawing(word);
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
  const response = await fetch(`${lesson.audio}.json`);
  if (!response.ok) throw new Error('missing audio index');
  const clips = await response.json();
  for (const key of Object.keys(clips)) narrator.clip(key);
  loaded = true; render();
} catch { notice = 'cannotStart'; render(); }
