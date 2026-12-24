// Sends short PCM blocks to this page only while the microphone is open.
class Capture extends AudioWorkletProcessor {
  process(inputs, outputs) {
    const from = inputs[0]?.[0];
    if (from?.length) this.port.postMessage(from);
    outputs[0]?.[0]?.fill(0);
    return true;
  }
}
registerProcessor('capture', Capture);
