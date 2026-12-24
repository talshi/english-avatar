export class Narrator {
  constructor(audioPath, mouth) {
    this.audioPath = audioPath; this.mouth = mouth; this.audio = new Map();
    this.context = null; this.analyser = null; this.frame = 0; this.cancel = null;
  }

  setup() {
    if (this.context) return this.context;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return null;
    this.context = new Audio();
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.connect(this.context.destination);
    return this.context;
  }

  clip(id) {
    if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error('Unexpected narration key');
    if (!this.audio.has(id)) {
      const audio = new Audio(`${this.audioPath}/${id}.wav`);
      audio.preload = 'auto'; this.audio.set(id, audio);
    }
    return this.audio.get(id);
  }

  stop() { if (this.cancel) this.cancel(false); }

  async play(id, onFirstSound) {
    this.stop();
    const audio = this.clip(id);
    const context = this.setup();
    if (context?.state === 'suspended') await context.resume().catch(() => {});
    if (context && !audio.connected) {
      context.createMediaElementSource(audio).connect(this.analyser);
      audio.connected = true;
    }
    audio.currentTime = 0;
    const buffer = this.analyser ? new Uint8Array(this.analyser.fftSize) : null;
    let signalled = false;
    return new Promise((resolve) => {
      const signal = () => {
        if (audio.paused || audio.ended || !buffer) return;
        this.analyser.getByteTimeDomainData(buffer);
        const rms = Math.sqrt(buffer.reduce((sum, x) => sum + ((x - 128) / 128) ** 2, 0) / buffer.length);
        this.mouth.setAttribute('ry', String(Math.min(13, 1.8 + rms * 78)));
        if (!signalled && rms > .018) { signalled = true; onFirstSound?.(performance.now()); }
        this.frame = requestAnimationFrame(signal);
      };
      const finish = (ok) => {
        if (this.cancel !== finish) return;
        this.cancel = null;
        clearTimeout(timer); cancelAnimationFrame(this.frame);
        audio.onended = null; audio.onerror = null; audio.pause();
        this.mouth.setAttribute('ry', '2');
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), 12000);
      this.cancel = finish;
      this.mouth.setAttribute('ry', '2');
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);
      audio.play().then(signal).catch(() => finish(false));
    });
  }
}
