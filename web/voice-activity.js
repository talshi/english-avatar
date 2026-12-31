// Energy gate for a single bounded conversational turn. No recognition or persistence.
// The microphone may be connected across turns, but this gate is armed only when Pipkin is quiet.
export class VoiceActivity {
  constructor(rate) {
    this.rate = rate;
    this.size = Math.round(rate * .02);
    this.frame = new Float32Array(this.size);
    this.reset();
  }

  reset() {
    this.offset = 0;
    this.pre = [];
    this.frames = null;
    this.onset = 0;
    this.gap = 0;
    this.speech = 0;
    this.quiet = 0;
    this.floor = .002;
    this.finished = false;
  }

  /* A tap on the button ends the turn now, with what has been heard so far. */
  flush() {
    if (this.finished || !this.frames || this.speech < 7) return null;
    this.finished = true;
    this.quietMs = 0;
    this.quietMs = this.quiet * 20;
    return this.frames.slice(0, this.frames.length - Math.max(0, this.quiet - 15));
  }

  push(block) {
    if (this.finished) return null;
    for (let i = 0; i < block.length; ) {
      const n = Math.min(this.size - this.offset, block.length - i);
      this.frame.set(block.subarray(i, i + n), this.offset); this.offset += n; i += n;
      if (this.offset < this.size) continue;
      this.offset = 0;
      const result = this.consume(this.frame.slice());
      if (result) return result;
    }
    return null;
  }

  consume(frame) {
    let sum = 0, sq = 0;
    for (const v of frame) { sum += v; sq += v * v; }
    const rms = Math.sqrt(Math.max(0, sq / frame.length - (sum / frame.length) ** 2));
    const voiced = rms >= Math.max(.006, this.floor * (this.frames ? 2.2 : 3.1));
    if (!this.frames) {
      if (!voiced) this.floor = Math.max(.001, Math.min(.018, this.floor * .96 + rms * .04));
      this.pre.push(frame);
      if (this.pre.length > 22) this.pre.shift();
      if (voiced) { this.onset++; this.gap = 0; }
      else if (++this.gap > 2) this.onset = 0;
      if (this.onset >= 5) { this.frames = this.pre; this.pre = []; this.speech = this.onset; }
      return null;
    }
    this.frames.push(frame);
    if (voiced) { this.speech++; this.quiet = 0; } else this.quiet++;
    if (this.quiet < 30 && this.frames.length < 395) return null;
    if (this.speech < 7) { this.reset(); return null; }
    this.finished = true;
    this.quietMs = this.quiet * 20;
    return this.frames.slice(0, this.frames.length - Math.max(0, this.quiet - 15));
  }
}
