// Deterministic lifecycle checks for the production host scheduler. Device
// timing and completed-bank pixels are checked by check-frame-clock.mjs.
import assert from 'node:assert/strict';
import { FrameScheduler } from '../frame-scheduler.js';
function fixture(raf = true) {
  let now = 0, hidden = false, serial = 0, running = false, maxRaf = 0, debt = 0;
  const callbacks = new Map(), timers = new Map(), calls = [];
  const env = {
    now: () => now, hidden: () => hidden,
    raf: raf ? fn => { callbacks.set(++serial, fn); maxRaf = Math.max(maxRaf, callbacks.size); return serial; } : null,
    cancel: id => callbacks.delete(id),
    later: (fn, ms) => { timers.set(++serial, { fn, due: now + ms }); return serial; },
    clear: id => timers.delete(id),
  };
  const clock = { get_running: () => running, get_pending_ms: () => debt,
    run: () => { if (!running) calls.push(['run', now]); running = true; },
    stop: () => { running = false; calls.push(['stop', now]); },
    pulse: () => calls.push(['pulse', now]) };
  const display = { set_external_presentation: v => calls.push(['external', v]),
    present_pending: () => calls.push(['present', now]) };
  const scheduler = new FrameScheduler(clock, display, env);
  function advance(target) {
    for (;;) {
      const next = [...timers].sort((a,b) => a[1].due - b[1].due)[0];
      if (!next || next[1].due > target) break;
      now = next[1].due; timers.delete(next[0]); next[1].fn();
    }
    now = target;
  }
  return { scheduler, calls, clock, callbacks, timers,
    debt(value) { debt = value; },
    advance, frame(t) { advance(t); const batch = [...callbacks.values()]; callbacks.clear(); batch.forEach(fn => fn(t)); },
    hide(value) { hidden = value; scheduler.visibilityChanged(); },
    get maxRaf() { return maxRaf; } };
}
const f = fixture();
for (const time of [0, 13.333, 26.666, 39.999]) f.frame(time);
f.scheduler.start(); f.advance(51.331);
assert.equal(f.clock.get_running(), false);
f.advance(51.333); assert.equal(f.clock.get_running(), true);
f.frame(53.332);
assert.deepEqual(f.calls.slice(-2).map(c => c[0]), ['pulse','present'], 'Capture and submission share this vsync');
f.debt(40);const beforeOverload=f.calls.length;f.frame(66.665);
assert.deepEqual(f.calls.slice(beforeOverload).map(c=>c[0]),['present'],'Overload submits without extra catch-up inside vsync');
f.debt(8);const beforeJitter=f.calls.length;f.frame(79.998);
assert.deepEqual(f.calls.slice(beforeJitter).map(c=>c[0]),['pulse','present'],'Two timer quanta tolerate ordinary wake jitter');
f.debt(0);
const runCount = f.calls.filter(c => c[0] === 'run').length;
f.hide(true); assert.equal(f.callbacks.size, 0);
f.advance(2000); f.hide(false); f.frame(2013.333);
assert.equal(f.calls.filter(c => c[0] === 'run').length, runCount, 'Returning from background never rephases a running clock');
f.scheduler.stop(); assert.equal(f.callbacks.size, 0); assert.equal(f.timers.size, 0);
assert.equal(f.calls.at(-1)[0], 'present', 'Pause flushes a completed field');
assert.equal(f.maxRaf, 1);
const alignedCancel=fixture();for(const t of [0,13.333,26.666,39.999])alignedCancel.frame(t);
alignedCancel.scheduler.start();const staleStart=[...alignedCancel.timers.values()].find(t=>t.due<100).fn;
alignedCancel.scheduler.stop();staleStart();alignedCancel.advance(200);
assert.equal(alignedCancel.clock.get_running(),false,'Even a stale aligned-start callback cannot undo Pause');
const cancelled = fixture(); cancelled.scheduler.start(); cancelled.frame(0); cancelled.frame(13.333);
cancelled.scheduler.stop(); cancelled.advance(200);
assert.equal(cancelled.clock.get_running(), false, 'Pause cancels a not-yet-started machine');
cancelled.scheduler.start(); cancelled.hide(true);
assert.equal(cancelled.clock.get_running(), true, 'Hidden startup does not wait for rAF');
cancelled.scheduler.stop(); cancelled.hide(false); cancelled.frame(220);
assert.equal(cancelled.clock.get_running(), false, 'Visibility never undoes a manual pause');
const fallback = fixture(); fallback.scheduler.start(); fallback.advance(150);
assert.equal(fallback.clock.get_running(), true, 'No-rAF-visible startup has a bounded fallback');
fallback.scheduler.stop();
const variable = fixture(); for (const t of [0, 8, 24, 31]) variable.frame(t);
assert.equal(variable.scheduler.estimate(), null, 'Unstable monitor timing is not used for phase prediction');
variable.scheduler.start(); variable.advance(181); assert(variable.clock.get_running()); variable.scheduler.stop();
const headless = fixture(false); headless.scheduler.start(); assert(headless.clock.get_running()); headless.scheduler.stop();
assert.deepEqual(headless.calls[0], ['external',false]);
console.log('Frame scheduler passes: same-vsync flush, single callback, stopped-start phase, cancellation, pause, hidden/return, variable cadence and bounded/no-rAF fallback.');
