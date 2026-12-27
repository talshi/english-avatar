/* Puts the 3D Pipkin over the drawn scene, in the slot the SVG character occupies.
   The SVG stays the source of truth for position: we measure the drawn Pipkin and
   place the canvas exactly over it, so every breakpoint lines up without magic numbers.
   Loaded only when the page asks for it (?avatar=3d). */
import { mountPipkin3D } from './avatar3d.js';

export async function mountStageAvatar({ stage = document.querySelector('.stage'), url = 'models/pipkin.glb' } = {}) {
  if (!stage) return null;
  const drawn = stage.querySelector('svg.actors');
  const pipkin = drawn && drawn.querySelector('g.pipkin');
  if (!pipkin) return null;

  const slot = document.createElement('div');
  slot.className = 'pipkin3d-slot';
  slot.setAttribute('aria-hidden', 'true');
  stage.appendChild(slot);

  const place = () => {
    const box = pipkin.getBoundingClientRect();
    const frame = stage.getBoundingClientRect();
    if (!box.width || !box.height) return;
    slot.style.left = `${box.left - frame.left}px`;
    slot.style.top = `${box.top - frame.top}px`;
    slot.style.width = `${box.width}px`;
    slot.style.height = `${box.height}px`;
  };
  place();

  const viewer = await mountPipkin3D(slot, { url });
  pipkin.style.visibility = 'hidden';
  stage.dataset.avatar = '3d';

  // ?avatar=3d&stats=1 shows a readout for checking a real device by eye.
  let readout = null;
  let timer = null;
  if (new URLSearchParams(location.search).get('stats') === '1') {
    readout = document.createElement('div');
    readout.className = 'pipkin3d-stats';
    readout.setAttribute('role', 'status');
    stage.appendChild(readout);
    const tick = () => {
      const s = viewer.sample();
      readout.textContent = `${s.medianFrameMs} ms median - ${s.p95FrameMs} ms p95 - ${s.frames} frames`;
      window.__stage3dStats = s;
    };
    tick();
    timer = setInterval(tick, 1000);
  }

  const observer = new ResizeObserver(place);
  observer.observe(stage);
  window.addEventListener('resize', place);

  const handle = {
    viewer,
    place,
    hasMouth: viewer.hasMouth,
    setMouth: (openness) => viewer.setMouth(openness),
    stop() {
      if (timer) clearInterval(timer);
      readout?.remove();
      observer.disconnect();
      window.removeEventListener('resize', place);
      viewer.stop();
      slot.remove();
      pipkin.style.visibility = '';
      delete stage.dataset.avatar;
    },
  };
  // handy when checking a real device by hand
  window.__stage3d = handle;
  return handle;
}
