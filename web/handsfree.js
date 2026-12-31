import { VoiceActivity } from './voice-activity.js';
import { prepareCapture, toPcm } from './mic.js';

export class HandsFree {
  constructor(context) { this.context = context; this.opening = null; this.connection = null; this.gate = null; }
  get active() { return this.connection !== null; }
  async open(onTurn, onLost) {
    const marker = {};
    this.opening = marker;
    const context = this.context;
    let stream, source, node;
    try {
      await context.resume();
      await prepareCapture(context);
      if (this.opening !== marker) return false;
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount:1, echoCancellation:true, noiseSuppression:true }, video:false });
      if (this.opening !== marker) { stream.getTracks().forEach(t => t.stop()); return false; }
      source = context.createMediaStreamSource(stream);
      node = new AudioWorkletNode(context, 'capture');
      this.connection = { stream, source, node };
      node.port.onmessage = ({data}) => {
        const frames = this.gate?.push(data);
        if (!frames) return;
        const quietMs = this.gate?.quietMs || 0;
        this.disarm();
        onTurn(frames, context.sampleRate, quietMs);
      };
      stream.getAudioTracks().forEach(track => track.addEventListener('ended', () => {
        if (this.connection?.stream === stream) { this.close(); onLost(); }
      }));
      source.connect(node).connect(context.destination);
      return true;
    } catch (e) {
      if (this.connection?.stream === stream) this.close();
      else { node?.disconnect(); source?.disconnect(); stream?.getTracks().forEach(t => t.stop()); }
      throw e;
    } finally { if (this.opening === marker) this.opening = null; }
  }
  arm() {
    if (this.active) this.gate = new VoiceActivity(this.context.sampleRate);
  }
  disarm() { this.gate = null; }
  /* End the open-mic turn on a tap instead of waiting for the quiet. */
  flush() {
    const frames = this.gate?.flush();
    this.disarm();
    return frames || null;
  }

  close() {
    this.opening = null;
    this.disarm();
    const connection = this.connection;
    this.connection = null;
    if (!connection) return;
    const { stream, source, node } = connection;
    node.port.onmessage = null; node.port.close(); node.disconnect(); source.disconnect();
    stream.getTracks().forEach(t => t.stop());
  }
}

export const framesToPcm = (frames, rate) => toPcm(frames, rate, frames.reduce((sum, frame) => sum + frame.length, 0));
