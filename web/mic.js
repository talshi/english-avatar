// A child can take a while to finish a sentence: this is the push-button cap.
const MAX_SECONDS = 15;
const TARGET_RATE = 16000;
const processors = new WeakMap();
export function prepareCapture(context) {
  if (!processors.has(context)) processors.set(context, context.audioWorklet.addModule('/capture.js').catch((error) => {
    processors.delete(context);
    throw error;
  }));
  return processors.get(context);
}

export class Mic {
  constructor(context) { this.context = context; this.session = null; }

  async start(onLimit, onOpen) {
    if (!window.isSecureContext || !navigator.mediaDevices) throw new Error('secure context required');
    if (this.session) throw new Error('mic busy');
    const session = { chunks: [], count: 0, source: null, node: null, stream: null, timer: null };
    this.session = session;
    try {
      await this.context.resume();
      this.module ??= this.context.audioWorklet.addModule('/capture.js').catch((error) => { throw error; });
      await this.module;
      if (this.session !== session) return false;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }, video: false });
      if (this.session !== session) { stream.getTracks().forEach((track) => track.stop()); return false; }
      session.stream = stream;
      session.source = this.context.createMediaStreamSource(stream);
      session.node = new AudioWorkletNode(this.context, 'capture');
      const limit = MAX_SECONDS * this.context.sampleRate;
      session.node.port.onmessage = ({ data }) => {
        if (this.session !== session || session.count >= limit) return;
        const block = data.subarray(0, limit - session.count);
        session.chunks.push(block);
        session.count += block.length;
        if (session.count >= limit) onLimit();
      };
      session.source.connect(session.node).connect(this.context.destination);
      session.timer = setTimeout(onLimit, MAX_SECONDS * 1000 + 200);
      onOpen();
      return true;
    } catch (error) {
      if (this.session === session) { this.close(); throw error; }
      return false;
    }
  }

  close() {
    const session = this.session;
    this.session = null;
    if (!session) return null;
    clearTimeout(session.timer);
    session.stream?.getTracks().forEach((track) => track.stop());
    if (session.node) { session.node.port.onmessage = null; session.node.port.close(); session.node.disconnect(); }
    session.source?.disconnect();
    return session;
  }

  async stop() {
    const session = this.close();
    if (!session || session.count < this.context.sampleRate * .2) return null;
    return toPcm(session.chunks, this.context.sampleRate, session.count);
  }
}

export async function toPcm(chunks, rate, count) {
  const offline = new OfflineAudioContext(1, Math.floor(count * TARGET_RATE / rate), TARGET_RATE);
  const raw = offline.createBuffer(1, count, rate);
  let index = 0;
  for (const chunk of chunks) { raw.copyToChannel(chunk, 0, index); index += chunk.length; }
  const node = offline.createBufferSource();
  node.buffer = raw;
  node.connect(offline.destination);
  node.start();
  const normalized = (await offline.startRendering()).getChannelData(0);
  const data = new ArrayBuffer(normalized.length * 2);
  const view = new DataView(data);
  for (let i = 0; i < normalized.length; i++) {
    const v = Math.max(-1, Math.min(1, normalized[i]));
    view.setInt16(i * 2, Math.round(v * (v < 0 ? 32768 : 32767)), true);
  }
  return data;
}
