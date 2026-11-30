import { DEFAULT_AUDIO_BUFFER_MS, isAudioBufferMs } from './audio-buffer.js';
// Bound actual PCM frames, including partial packets, at the context sample rate.
class SpectrumAudio extends AudioWorkletProcessor {
  constructor(options = {}) {
    super();
    this.queue = [];
    this.offset = 0;
    this.queued = 0;
    this.bufferMs = DEFAULT_AUDIO_BUFFER_MS;
    this.background = false;
    this.wakeSamples = 0;
    this.rendered = 0;
    this.missing = 0;
    this.dropped = 0;
    this.setBufferMs(DEFAULT_AUDIO_BUFFER_MS);
    if (options.processorOptions?.bufferMs !== undefined) this.setBufferMs(options.processorOptions.bufferMs);
    this.port.onmessage = ({ data }) => {
      if (data.bufferMs !== undefined) { this.setBufferMs(data.bufferMs); return; }
      if (data.background !== undefined) { this.background = data.background; this.wakeSamples = 0; return; }
      if (data.clear) {
        this.queue = [];
        this.queued = this.offset = this.rendered = this.missing = this.dropped = 0;
        return;
      }
      if (data.stats) {
        this.port.postMessage({ stats: { rendered: this.rendered, missing: this.missing, dropped: this.dropped,
          queued: this.queued, bufferMs: this.bufferMs } });
        return;
      }
      this.queue.push(data);
      this.queued += data.left.length;
      this.trimQueue();
    };
  }
  setBufferMs(value) {
    if (!isAudioBufferMs(value)) return;
    this.bufferMs = value;
    this.maxFrames = Math.floor(sampleRate * value / 1000);
    // Recover to one third of the limit, leaving headroom for catch-up bursts.
    // Discard exactly the oldest excess frames, preserving stereo alignment.
    this.recoveryFrames = Math.floor(this.maxFrames / 3);
    this.trimQueue();
  }
  trimQueue() {
    if (this.queued <= this.maxFrames) return;
    let discard = this.queued - this.recoveryFrames;
    while (discard > 0) {
      const packet = this.queue[0];
      const count = Math.min(discard, packet.left.length - this.offset);
      this.offset += count;
      this.queued -= count;
      this.dropped += count;
      discard -= count;
      if (this.offset === packet.left.length) { this.queue.shift(); this.offset = 0; }
    }
  }
  process(inputs, outputs) {
    const [left, right] = outputs[0];
    if (this.background) {
      this.wakeSamples += left.length;
      if (this.wakeSamples >= sampleRate / 100) {
        this.wakeSamples %= sampleRate / 100;
        this.port.postMessage({ wake: true });
      }
    }
    let n = 0;
    for (; n < left.length; n++) {
      const packet = this.queue[0];
      if (!packet) break;
      left[n] = packet.left[this.offset];
      right[n] = packet.right[this.offset];
      this.queued--;
      if (++this.offset === packet.left.length) { this.queue.shift(); this.offset = 0; }
    }
    this.rendered += n;
    // Silence sent by the AY chip is PCM too. Count only unavailable samples
    // after the first packet has started, including partial render quanta.
    if (this.rendered) this.missing += left.length - n;
    return true;
  }
}
registerProcessor('spectrum-audio', SpectrumAudio);
