/* Clay Pipkin in 3D. Loads the rigged glTF and plays its idle/wave loop.
   Local files only: the app makes no external requests. */
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';

const CLIP_SPEED = 0.9;

export async function mountPipkin3D(container, options = {}) {
  const url = options.url || 'models/pipkin.glb';
  const width = () => Math.max(1, container.clientWidth);
  const height = () => Math.max(1, container.clientHeight);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width(), height());
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.domElement.className = 'pipkin3d-canvas';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, width() / height(), 0.1, 60);
  camera.position.set(0, 1.18, 4.35);
  camera.lookAt(0, 0.97, 0);

  scene.add(new THREE.HemisphereLight(0xfff4e4, 0x8a6247, 2.6));
  const key = new THREE.DirectionalLight(0xfff0dc, 3.0);
  key.position.set(2.6, 4.4, 3.4);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffe4c8, 1.1);
  fill.position.set(-2.8, 1.6, 2.6);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xd6e7ff, 0.9);
  rim.position.set(-3.2, 2.2, -2.4);
  scene.add(rim);

  const gltf = await new GLTFLoader().loadAsync(url);
  const model = gltf.scene;
  scene.add(model);

  // The mouth hangs on its own jaw bone, so the app can open it while a line plays.
  const jaw = model.getObjectByName('jaw');


  // soft contact shadow so the character sits on the page instead of floating
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 128;
  const ctx = shadowCanvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(90, 58, 40, 0.55)');
  grad.addColorStop(0.55, 'rgba(90, 58, 40, 0.22)');
  grad.addColorStop(1, 'rgba(90, 58, 40, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
  shadowTexture.colorSpace = THREE.SRGBColorSpace;
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.35, 0.85),
    new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.004, 0.05);
  scene.add(shadow);

  const mixer = new THREE.AnimationMixer(model);
  for (const clip of gltf.animations) {
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.timeScale = CLIP_SPEED;
    action.play();
  }

  const clock = new THREE.Clock();
  const frameTimes = [];
  let running = true;
  const stats = { frames: 0, medianFrameMs: 0, p95FrameMs: 0, triangles: 0, drawCalls: 0 };

  function sample() {
    const sorted = [...frameTimes].sort((a, b) => a - b);
    stats.frames = sorted.length;
    stats.medianFrameMs = sorted.length ? +sorted[Math.floor(sorted.length / 2)].toFixed(2) : 0;
    stats.p95FrameMs = sorted.length ? +sorted[Math.floor(sorted.length * 0.95)].toFixed(2) : 0;
    stats.triangles = renderer.info.render.triangles;
    stats.drawCalls = renderer.info.render.calls;
    return stats;
  }

  function resize() {
    renderer.setSize(width(), height());
    camera.aspect = width() / height();
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  function loop() {
    if (!running) return;
    const delta = clock.getDelta();
    const started = performance.now();
    mixer.update(delta);
    renderer.render(scene, camera);
    frameTimes.push(performance.now() - started);
    if (frameTimes.length > 240) frameTimes.shift();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  return {
    stats,
    sample,
    hasMouth: Boolean(jaw),
    // 0 = closed, 1 = as open as the character goes
    setMouth(openness) {
      if (!jaw) return;
      const amount = Math.min(1, Math.max(0, Number(openness) || 0));
      jaw.scale.setScalar(1 + amount * 0.9);
    },
    stop() {
      running = false;
      observer.disconnect();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
