// Browser presentation owns one rAF callback. Native fields, IRQs and audio
// still use the existing paced clock; pulse() never advances past host time.
export class FrameScheduler {
  constructor(clock, display, environment = {}) {
    this.clock = clock;
    this.display = display;
    this.env = {
      now: () => performance.now(),
      raf: globalThis.requestAnimationFrame?.bind(globalThis),
      cancel: globalThis.cancelAnimationFrame?.bind(globalThis),
      later: (fn, ms) => setTimeout(fn, ms),
      clear: id => clearTimeout(id),
      hidden: () => document.hidden,
      ...environment,
    };
    this.rows = [];
    this.rafId = null;
    this.startId = null;
    this.fallbackId = null;
    this.pendingStart = false;
    this.generation = 0;
    display.set_external_presentation(Boolean(this.env.raf));
    // Usually disk/ROM loading leaves enough time to learn the monitor cadence.
    this.request();
  }
  request() {
    if (!this.env.raf || this.env.hidden() || this.rafId !== null) return;
    this.rafId = this.env.raf(time => this.tick(time));
  }
  tick(time) {
    this.rafId = null;
    if (this.env.hidden()) return;
    this.rows.push({ time, host: this.env.now() });
    if (this.rows.length > 16) this.rows.shift();
    if (this.pendingStart) this.planStart();
    // Register next vsync before work. A field captured by this pulse can be
    // submitted in this SAME callback, without a second rAF's extra wait.
    if (this.clock.get_running() || this.pendingStart || this.rows.length < 16) this.request();
    // Under overload, another catch-up slice here can block this very vsync
    // for tens of ms. Allow two ordinary timer quanta (including normal wake
    // jitter), but leave larger debt to the existing timer; still submit the
    // latest completed field immediately. This is no hard host-time budget.
    if (this.clock.get_running() && this.clock.get_pending_ms() <= 8) this.clock.pulse();
    this.display.present_pending();
  }
  estimate() {
    if (this.rows.length < 4) return null;
    const rows = this.rows, last = rows.at(-1);
    if (this.env.now() - last.host > 100) return null;
    const intervals = rows.slice(1).map((r, i) => r.time - rows[i].time);
    const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
    const period = median(intervals);
    // A variable/changed cadence cannot safely predict a phase. Fall back to
    // ordinary startup; continuous clock/presentation still remains useful.
    if (period < 4 || period > 40 || intervals.some(dt => Math.abs(dt - period) > 1)) return null;
    return { next: last.time + period + median(rows.map(r => r.host - r.time)), period };
  }
  planStart() {
    if (!this.pendingStart || this.startId !== null) return;
    const estimate = this.estimate();
    if (!estimate) return;
    let target = estimate.next - 2;
    while (target < this.env.now()) target += estimate.period;
    const generation = this.generation;
    this.startId = this.env.later(() => {
      this.startId = null;
      if (generation === this.generation && this.pendingStart) this.run();
    }, target - this.env.now());
  }
  run() {
    this.cancelStart();
    this.pendingStart = false;
    this.clock.run();
    this.request();
  }
  start() {
    if (this.clock.get_running()) { this.request(); return; }
    if (this.pendingStart) return;
    if (!this.env.raf || this.env.hidden()) { this.run(); return; }
    if (this.rows.length && this.env.now() - this.rows.at(-1).host > 100) this.rows = [];
    this.pendingStart = true;
    const generation = ++this.generation;
    // A visible tab may still have throttled rAF (occlusion, debugger, etc.).
    // Startup must remain bounded even when calibration cannot finish.
    this.fallbackId = this.env.later(() => {
      if (generation === this.generation && this.pendingStart) this.run();
    }, 150);
    this.planStart();
    this.request();
  }
  cancelStart() {
    for (const name of ['startId', 'fallbackId']) {
      if (this[name] !== null) this.env.clear(this[name]);
      this[name] = null;
    }
  }
  stop() {
    ++this.generation;
    this.pendingStart = false;
    this.cancelStart();
    if (this.rafId !== null) this.env.cancel?.(this.rafId);
    this.rafId = null;
    this.clock.stop();
    // Do not strand an already completed field when the user presses Pause.
    this.display.present_pending();
  }
  visibilityChanged() {
    this.rows = [];
    if (this.env.hidden()) {
      if (this.rafId !== null) this.env.cancel?.(this.rafId);
      this.rafId = null;
      if (this.pendingStart) this.run();
    } else {
      // A running clock keeps its original epoch and all native deadlines.
      this.request();
    }
  }
}
