# Timestamped keyboard input, 2026-12-02

Baseline: published player `a2cca4e9`. Its adapter changed the keyboard matrix
immediately on DOM dispatch. Several edges delivered before a CPU wake could
collapse into the final state; while the CPU caught up, that state could also
be read earlier than the key's actual host timestamp. The independent matrix
key reference counts already supported multiple held keys and remain in use.

## Change and timing contract

The adapter normalizes `event.timeStamp` to the `performance.now()` origin,
accepting legacy epoch stamps and replacing invalid/future stamps with dispatch
time. Backwards stamps retain delivery order. Physical holds suppress repeat;
separate applied holds and reference counts retain independent O/P presses,
other simultaneous keys, and modifiers shared by several arrows.

[`patch-host-events.mjs`](../../tools/patch-host-events.mjs) adds a separate,
growing queue to the production clock. It maps each host timestamp through the
current pacing epoch to an absolute machine T-state. The JS stepped/sliced and
WASM CPUs dispatch it at their existing instruction boundaries, alongside the
hardware scheduler. All due edges with the same timestamp are applied before
the next instruction. Input added during a CPU slice can shorten its next
deadline. No direction priority, forced neutral gap or minimum key hold is
introduced. The existing fixed-size hardware timer ring does not store these
edges.

Blur, pause and disk reset cancel pending edges and immediately release applied
keys; generation checks prevent stale callbacks from restoring them. Touch
controls retain their timed holds. Frequency changes remap outstanding input
through the clock's explicit new epoch. Stopped-clock input remains immediate.

Already executed CPU history cannot be changed: an event older than that
history is applied at the next available instruction boundary. An old press
and release may therefore both apply before any guest read. The queue preserves
timing during retained catch-up debt; it does not guarantee that the original
firmware samples every short pulse. DOM dispatch/OS latency, physical keyboard
rollover and panel latency are outside this deterministic test scope.

## Evidence

- [`checks.json`](checks.json): **48 passing cases**, 16 each with stepped JS,
  sliced JS and WASM CPU. Tests include a 1-ms hold and neutral gap in one host
  wake, delayed DOM delivery, a 50-ms catch-up quantum, simultaneous O/P/Q,
  shared Shift/arrow releases, repeat suppression, epoch/invalid timestamps,
  late-event limits, blur/pause/reset, frequency rebasing, touch completion and
  a 5,000-edge burst. The diagnostic polling guest observes actual IN results;
  its tiny ROM entry patch exists only in the fixture's memory.
- [`slalom.json`](slalom.json): four cold boots of the unchanged Autóslalom disk
  through real Spectrum/TR-DOS ROMs, Beta Disk and WASM Z80/AY. Each trial runs
  80 edges over 1.8 seconds / 90 native fields: 40-ms O/P holds, 1-ms neutral
  gaps, 16 timing phases and simultaneous O+P. Normal queued delivery and
  delayed delivery after a synthetic **100-ms host stall** exactly match an
  independent device-timer reference: **617 keyboard reads**, their T-states,
  mapped 48-KiB RAM, screen, **155 stereo PCM packets**, and field timestamps.
  The reference schedules matrix edges directly with native timers, without
  guest instruction patches. The old immediate-state control has 597 reads
  and different RAM/input traces. Its final screen and PCM happen to match in
  this bounded workload; this test does not reproduce or claim to fix a crash.
- [`cpu-slices.json`](cpu-slices.json): no-input timeline remains exact against
  the pre-change vendor core for regular/irregular wakes, retained catch-up,
  frequency changes and debugging. IRQ and I/O/device traces are compared.
- Integration checks also pass the 1,356 official Fuse instruction vectors,
  Elektronika cold boot/controls/pause, Expedition 33 autoplay/stereo excerpts,
  native field scheduling, background playback and authenticated site build.
  The Expedition WASM smoke records 3,360 native fields at exactly 50 Hz with
  zero phase error in emulated T-states. The in-app browser also boots the real
  Autóslalom disk, accepts menu cursor selection and O/P/chord inputs, and
  displays its native Space pause overlay without console errors. This UI
  smoke does not measure end-to-end latency or prove crash-free gameplay;
  no new physical audio hardware qualification is made.

No guest code, ROM, TRD, WASM binary or Z80 player hot path changes: target
delta **0 bytes / 0 T-states**. Native timing stays 70,908 T per 20-ms field,
with the existing 36-T interrupt pulse. Elektronika remains SHA-256
`2ae7aa6f23df41f06eeffed245d1bd11ec4d31cb7d743e6895098d1490dd2244`.
The JSON reports bind the tested source hashes. The user authorized promotion
to main and GitHub Pages on 2026-12-02. Post-deployment verification repeats
the keyboard and Autóslalom checks with downloaded public runtime bytes after
comparing their hashes with the reviewed build.

## Reproduce

From the task checkout with its committed TRDs materialized:

```powershell
node web/tools/check-keyboard-events.mjs .tmp/keyboard-events.json
node web/tools/build.mjs
node web/tools/check-slalom-keyboard.mjs .tmp/web-site/disks/elektronika.trd .tmp/slalom-keyboard.json
node web/tools/check-cpu-slices.mjs .tmp/cpu-input.json C:/path/to/baseline/web/vendor/zx-dream.js
node web/tools/check-elektronika.mjs .tmp/web-site .tmp/elektronika-smoke.json
node web/tools/check-emulator.mjs .tmp/web-site .tmp/expedition-js.json
node web/tools/check-spectrum-wasm.mjs .tmp/web-site .tmp/expedition-wasm.json 1
```

For a sparse worktree use the builder's documented third argument to read
materialized disks from another checkout, retaining committed identity checks.
