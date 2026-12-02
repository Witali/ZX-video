/* global ZX_Bus, ZX_Clock, ZX_Z80, ZX_ROM, ZX_RAM, ZX_Display, ZX_Keyboard,
  ZX_Floppy, ZX_BetaDisk, ZX_PortFE, ZX_Port7FFD, ZX_PSG */
import { LOWPASS_CUTOFFS, RcLowpassBank } from './audio-filter.js';
import { DEFAULT_AUDIO_BUFFER_MS, isAudioBufferMs } from './audio-buffer.js';
import { FrameScheduler } from './frame-scheduler.js';
// Small adapter around pinned ZX-Dream. No upstream UI, PHP server or CDN.
window.ZXContext = { debugMode: false };
window.loadServerFile = async name => {
  const response = await fetch(new URL(`vendor/roms/${name}`, document.baseURI));
  if (!response.ok) throw new Error(`Cannot load emulator ROM (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
};

export class SpectrumPlayer {
  constructor(container, cpuBackend = 'js', ayBackend = 'wasm') {
    this.container = container;
    this.cpuBackend = cpuBackend;
    this.ayBackend = ayBackend;
    this.hw = null;
    this.audio = null;
    this.muted = false;
    this.lowpassCutoff = 20000;
    this.audioBufferMs = DEFAULT_AUDIO_BUFFER_MS;
    this.playInBackground = true;
    this.rendererPreference = 'webgl';
    this.activeRenderer = 'webgl';
    this.onRendererChanged = () => {};
    this.onDiskActivity = () => {};
    this.diskActive = false;
    this.diskBusyUntil = 0;
    this.held = new Map();
    this.appliedHeld = new Map();
    this.keyCounts = new Map();
    this.pendingInputs = new Set();
    this.inputGeneration = 0;
    this.lastInputTimestamp = -Infinity;
    this.presentationLayout = { width: 576, height: 448, viewport: null };
    container.addEventListener('spectrum-layout', event => {
      this.presentationLayout = event.detail;
      this.applyPresentationLayout();
    });
    const rows = ['ShiftLeft,Z,X,C,V', 'A,S,D,F,G', 'Q,W,E,R,T', '1,2,3,4,5',
      '0,9,8,7,6', 'P,O,I,U,Y', 'Enter,L,K,J,H', 'Space,AltLeft,M,N,B'];
    this.keys = new Map(rows.flatMap((row, index) => row.split(',').map((key, bit) =>
      [key.length === 1 ? (/\d/.test(key) ? `Digit${key}` : `Key${key}`) : key, [{ index, bit }]])));
    this.keys.set('ShiftRight', this.keys.get('ShiftLeft'));
    this.keys.set('AltRight', this.keys.get('AltLeft'));
    // Spectrum cursor keys are Caps Shift with 5/6/7/8, not joystick ports.
    for (const [code, digit] of Object.entries({ ArrowLeft: 5, ArrowDown: 6, ArrowUp: 7, ArrowRight: 8 })) {
      this.keys.set(code, [...this.keys.get('ShiftLeft'), ...this.keys.get(`Digit${digit}`)]);
    }
    container.addEventListener('pointerdown', () => container.focus({ preventScroll: true }));
    container.addEventListener('keydown', event => this.keyboard(event, true));
    container.addEventListener('keyup', event => this.keyboard(event, false));
    container.addEventListener('blur', () => this.releaseKeys());
    window.addEventListener('blur', () => this.releaseKeys());
    document.addEventListener('visibilitychange', () => this.updateBackgroundClock());
  }
  async initialize() {
    if (this.hw) return;
    let wasmCpu;
    if (this.cpuBackend === 'wasm') {
      try {
        const { createWasmCpu } = await import('./wasm-cpu.js');
        wasmCpu = await createWasmCpu(window.loadServerFile, { audio: this.ayBackend === 'wasm' });
      } catch (error) {
        console.warn('Spectrum WASM initialization failed. Using the JavaScript emulator.', error);
      }
    }
    const wasm = Boolean(wasmCpu);
    const cpu = wasmCpu ?? new ZX_Z80();
    const h = this.hw = { bus: new ZX_Bus(), clock: new ZX_Clock(), cpu,
      rom: wasm ? null : new ZX_ROM(), ram: wasm ? null : new ZX_RAM(), display: new ZX_Display(),
      keyboard: new ZX_Keyboard(), drives: Array.from({ length: 4 }, () => new ZX_Floppy()),
      disk: new ZX_BetaDisk(), fe: new ZX_PortFE(), paging: new ZX_Port7FFD(), psg: cpu.audio || new ZX_PSG() };
    h.cpu.connect(h.bus);
    h.clock.connect(h.bus, h.cpu);
    for (const device of [h.rom, h.ram, h.keyboard, h.fe, h.paging]) device?.connect(h.bus);
    if (wasm) h.display.set_screen_source(h.cpu.screen);
    h.display.connect(h.bus, h.clock);
    h.disk.connect(h.bus, h.clock, h.drives);
    if (!cpu.audio) h.psg.connect(h.bus, h.clock);
    h.bus.opt('TSTATES_PER_INTRQ', 70908);
    h.bus.opt('INTRQ_PERIOD', 20);
    h.bus.opt('EXTENDED_MEMORY', 0);
    h.bus.opt('SEMICOLORS', true);
    this.bindDisplay();
    if (!cpu.audio) h.psg.applySettings(true, 0.35, 1, 0, 0, 1773400, 512, 0.7);
    h.psg.get_onDataReady().subscribe(({ left, right }) => {
      if (this.output && this.audio?.state === 'running') {
        const port = this.output.port;
        // Synchronous subscribers can inspect the samples before the transfer
        // moves the two buffers to the audio thread.
        queueMicrotask(() => port.postMessage({ left, right }, [left.buffer, right.buffer]));
      }
    });
    try { await h.rom?.get_ready$(); }
    catch (error) { this.hw = null; this.container.querySelectorAll('canvas').forEach(c => c.remove()); throw error; }
    this.frames = new FrameScheduler(h.clock, h.display);
    this.container.dataset.cpu = wasm ? 'wasm' : 'js';
    this.container.dataset.ay = cpu.audio ? 'wasm' : 'js';
    // Poll the controller's side-effect-free state, not its I/O status port.
    // Hold brief gaps between sector commands so one read shows a steady spinner.
    this.activityTimer = window.setInterval(() => {
      const running = h.clock.get_running();
      if (running && (h.disk.get_state().vg93.status & 1)) this.diskBusyUntil = performance.now() + 350;
      const active = running && performance.now() < this.diskBusyUntil;
      if (active !== this.diskActive) {
        this.diskActive = active;
        this.onDiskActivity(active);
      }
    }, 80);
  }
  setRenderer(mode) {
    if (!['canvas', 'webgl'].includes(mode)) throw new Error('Unknown renderer');
    this.rendererPreference = mode;
    if (this.hw) this.bindDisplay();
  }
  bindDisplay() {
    const bind = mode => {
      this.container.querySelectorAll('canvas').forEach(canvas => canvas.remove());
      // Both backends expose one device-sized surface including the border.
      // WebGL keeps its hidden bank buffers native and scales them on the GPU.
      const presentationScale = mode === 'canvas' ? 2 : 1;
      this.hw.bus.opt('RENDERING_PARAMS', { scale: presentationScale, scaleType: 1,
        rendererType: mode === 'webgl' ? 3 : 1, renderOnAnimationFrame: true });
      const canvases = [0, 1, 2].map(index => {
        const canvas = document.createElement('canvas');
        canvas.width = index ? 256 * presentationScale : 576;
        canvas.height = index ? 192 * presentationScale : 448;
        canvas.className = index ? 'screen-layer' : 'border-layer';
        canvas.addEventListener('webglcontextlost', event => {
          event.preventDefault();
          if (this.container.contains(canvas) && this.activeRenderer === 'webgl') {
            bind('canvas');
            this.onRendererChanged('canvas', true);
          }
        });
        this.container.append(canvas);
        return canvas;
      });
      this.hw.display.bind(canvases);
      this.applyPresentationLayout();
      this.hw.display.force_redraw();
      this.activeRenderer = mode;
      this.container.dataset.renderer = mode;
    };
    try {
      bind(this.rendererPreference);
      this.onRendererChanged(this.activeRenderer, false);
    } catch (error) {
      if (this.rendererPreference !== 'webgl') throw error;
      bind('canvas');
      this.onRendererChanged('canvas', true);
    }
  }
  applyPresentationLayout() {
    const canvas = this.container.querySelector('canvas.border-layer');
    if (!canvas || !this.hw) return;
    const { width, height, viewport } = this.presentationLayout;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    canvas.spectrumViewport = viewport;
    this.hw.display.force_redraw();
  }
  async enableAudio() {
    if (!this.audio) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) throw new Error('This browser does not support Web Audio.');
      const audio = new Audio({ sampleRate: 44100 });
      try {
        await audio.audioWorklet.addModule(new URL('audio-worklet.js', import.meta.url));
        const output = new AudioWorkletNode(audio, 'spectrum-audio', { outputChannelCount: [2],
          processorOptions: { bufferMs: this.audioBufferMs } });
        // Audio rendering keeps a steady cadence when browser timers are
        // throttled in a hidden tab, including while the output is muted.
        output.port.onmessage = ({ data }) => {
          if (data.wake && this.playInBackground && document.hidden) this.hw?.clock.pulse();
        };
        const gain = audio.createGain();
        const lowpass = new RcLowpassBank(audio, output, gain, this.lowpassCutoff);
        gain.connect(audio.destination);
        Object.assign(this, { audio, output, gain, lowpass });
        this.updateBackgroundClock();
      } catch (error) { await audio.close(); throw error; }
    }
    await this.audio.resume();
    this.setMuted(this.muted);
  }
  mount(bytes, boot) {
    this.frames.stop();
    this.releaseKeys();
    this.hw.drives[0].insertTRD(bytes);
    this.output?.port.postMessage({ clear: true });
    if (boot) this.hw.bus.reset(2);
    this.frames.start();
    this.container.focus({ preventScroll: true });
  }
  pause(paused) {
    if (paused) { this.frames.stop(); this.releaseKeys(); this.audio?.suspend(); }
    else { this.audio?.resume(); this.frames.start(); }
    this.output?.port.postMessage({ clear: true });
  }
  setMuted(muted) { this.muted = muted; if (this.gain) this.gain.gain.value = muted ? 0 : 1; }
  setAudioBufferMs(value) {
    if (!isAudioBufferMs(value)) throw new RangeError('Audio buffer must be an integer from 50 to 300 ms');
    this.audioBufferMs = value;
    this.output?.port.postMessage({ bufferMs: value });
  }
  setPlayInBackground(enabled) {
    this.playInBackground = !!enabled;
    this.updateBackgroundClock();
  }
  updateBackgroundClock() {
    this.frames?.visibilityChanged();
    this.output?.port.postMessage({ background: this.playInBackground && document.hidden });
  }
  setLowpassCutoff(cutoff) {
    if (!LOWPASS_CUTOFFS.includes(cutoff)) throw new RangeError('Unknown low-pass preset');
    this.lowpassCutoff = cutoff;
    this.lowpass?.setCutoff(cutoff);
  }
  keyboard(event, pressed) {
    const keys = this.keys.get(event.code);
    if (!keys || !this.hw) return;
    event.preventDefault();
    const now = performance.now();
    let timestamp = event.timeStamp;
    // Modern DOM events share performance.now()'s origin. Normalize legacy
    // epoch timestamps as well; malformed/future values use dispatch time.
    if (Number.isFinite(timestamp) && timestamp >= performance.timeOrigin) timestamp -= performance.timeOrigin;
    if (!Number.isFinite(timestamp) || timestamp < 0) timestamp = now;
    this.holdKeys(event.code, keys, pressed, Math.min(timestamp, now));
  }
  holdKeys(source, keys, pressed, timestamp = performance.now()) {
    if (this.held.has(source) === pressed) return;
    if (pressed) this.held.set(source, keys);
    else { keys = this.held.get(source); this.held.delete(source); }
    // Preserve DOM delivery order even for malformed/non-monotonic stamps.
    timestamp = this.lastInputTimestamp = Math.max(this.lastInputTimestamp, timestamp);
    const generation = this.inputGeneration;
    let task;
    const apply = () => {
      if (task) this.pendingInputs.delete(task);
      if (generation === this.inputGeneration) this.applyKeys(source, keys, pressed);
    };
    if (this.hw.clock?.queue_host_event) {
      task = this.hw.clock.queue_host_event(apply, timestamp);
      if (task) this.pendingInputs.add(task);
    } else apply();
  }
  applyKeys(source, keys, pressed) {
    if (this.appliedHeld.has(source) === pressed) return;
    if (pressed) this.appliedHeld.set(source, keys);
    else { keys = this.appliedHeld.get(source); this.appliedHeld.delete(source); }
    // Several arrows and physical Shift can share one matrix key. Release it
    // only after the last source lets go; browser key-repeat adds no extra hold.
    for (const key of keys) {
      const id = key.index * 5 + key.bit;
      const before = this.keyCounts.get(id) || 0;
      const after = before + (pressed ? 1 : -1);
      if (after) this.keyCounts.set(id, after); else this.keyCounts.delete(id);
      if (!before || !after) this.hw.keyboard.switchKeys([key], pressed);
    }
  }
  releaseKeys() {
    ++this.inputGeneration;
    for (const task of this.pendingInputs) task.cancelled = true;
    this.pendingInputs.clear();
    this.held.clear();
    this.lastInputTimestamp = -Infinity;
    for (const [source, keys] of this.appliedHeld) this.applyKeys(source, keys, false);
  }
  async tap(key) {
    const keys = this.keys.get(/^\d$/.test(key) ? `Digit${key}` : key);
    if (!keys || !this.hw) return;
    this.container.focus({ preventScroll: true });
    const source = Symbol('touch key');
    this.holdKeys(source, keys, true);
    await new Promise(resolve => setTimeout(resolve, 100));
    this.holdKeys(source, keys, false);
  }
}
