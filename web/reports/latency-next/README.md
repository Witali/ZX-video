# Further browser latency opportunities

Reviewed on 2026-11-30 after the configurable buffer implementation
`539c5903`. The user requested keeping PCM blocks at **512 frames**;
no smaller-block, sample-rate or synthesis change is made. The production
machine keeps its existing 128K 70,908-T / 20-ms clock and 36-T INT pulse,
without added lower-RAM or clone timing. Nothing is deployed.

## Measured candidate: catch up before presentation

The display normally presents a completed field captured during a 4-ms timer
wake. A browser vsync can arrive while the next emulated field is due but
has not yet been processed. The local prototype pulses the **same paced
clock** at the start of the pending display rAF callback, before that callback
unregisters itself. Any new completed field replaces the pending bank. The
renderer then submits that latest completed field in the same callback.
This does not read a partial live screen or shift the INT origin.

The [browser fixture](../../tools/presentation-latency-check.html) wraps rAF
locally; production `ZX_Display` is unchanged. Three alternating pairs use
the real WASM CPU/AY and WebGL with a DI keyboard/screen guest, 64 synthetic
key edges per run. The 128K ROM reset vector jumps to that kernel **only in
test memory**. Field timing is observed through the actual display capture.

| DOM to canvas submission | Original timer | Local vsync catch-up |
| --- | --- | --- |
| All 192 events: median / p95 / max | 16.80 / 30.80 / 32.50 ms | **12.95 / 26.00 / 34.10 ms** |
| Pair 1 median | 18.25 ms | 12.90 ms |
| Pair 2 median | 16.50 ms | 12.95 ms |
| Pair 3 median | 16.45 ms | 12.95 ms |

Every pair improves median latency; the pooled median falls 3.85 ms and
p95 falls 4.8 ms. **Maximum latency does not improve.** Capture-to-submission
median falls from 3.9 to 0.3 ms. All 384 edges submit, with at most one
pending display callback and zero observed native-field phase error in all
six runs. A presentation counted at the beginning of the measurement can
belong to the last warmup capture, explaining the occasional +1 submission
relative to captures inside the window.

[Saved trial aggregates](presentation.json), rounded to two decimal ms.
This is a promising local prototype, not a promotion gate: synthetic keys
exclude OS input, and canvas submission excludes physical scanout. It still
needs full pixel/bank/border/context-loss checks, hidden-tab/catch-up and
real-game/AY/disk differential replay before changing the vendor patch.
Extra rAF clock wakes can also affect power use and slow-host headroom.
No physical action-to-photon improvement is claimed.

## Other findings and priorities

1. **Isolate emulation/audio production from UI stalls.** The previous audit
   measured 107.9/305.0-ms canvas gaps after deliberate 100/300-ms main-thread
   stalls and persistent sound debt. A Worker for CPU/device/audio production
   is the larger structural candidate: the DOM/display remain on the main
   thread. It needs timestamped input, direct PCM delivery and shared timing
   checks. It cannot make a blocked main thread display frames sooner, but
   may prevent that same UI stall from starving sound and machine execution.
   This is source-level architecture review, not a measured Worker speedup.
2. **Promote the bounded vsync experiment only after qualification.** It is
   the small candidate with a new measured end-to-end submission improvement
   in this review, while preserving 512-frame audio blocks. Immediate
   pulse-on-key alone previously improved only the IN endpoint; the current
   prototype measures the later image endpoint instead.
3. **Profile muted AY work for beeper-only workloads.** The current native
   synthesizer calls `ayumi_process()` and DC removal for every sample even
   when all AY volumes are zero. There may be a CPU/energy opportunity,
   but skipping it blindly changes oscillator/noise/envelope phases and
   residual DC/filter history when AY resumes. No bypass or percentage gain
   is established; retain the verified waveform until a bounded test proves it.

Do not prioritize packet transport micro-optimizations on the present
evidence. At 44.1 kHz, 512-frame stereo float32 PCM copies 352,800 B/s into
about 172 transferable buffers/s. Derived from the prior audit, PCM-ready to
pre-`postMessage` enqueue has median 0, p95 0.1 and max 0.2 ms in each steady
128-event trial. This includes the remainder of the CPU slice and microtask
wait, **not** postMessage execution or worklet/device delivery. Timestamp
resolution is approximately 0.1 ms. It offers little measured pre-send
waiting to remove; no claim about GC on other hosts follows from it.
[Derivation, raw-file hashes and scope](transport.json).

Several apparent optimizations are already present: block-based WASM AY
has removed per-sample JS scheduler dispatch; transferred PCM buffers avoid
another structured clone; dirty WebGL uploads skip unchanged pixels; cached
presentation skips unchanged banks, and the GPU `finish()` wait is already
removed. Avoid reintroducing work in those paths. Disk-spinner state polling
returns a small status object, not a deep disk-image snapshot.

The original latency report is in local commit `3ac01564` and its ignored
raw traces remain in the audit worktree. The new configurable queue is a
separate completed change, documented in [its report](../audio-buffer/README.md).
Guest hot paths remain unchanged: **0 target bytes / 0 target T-state delta**.

## Reproduce

Build and serve the current site as described in `web/README.md`, copy
`web/tools/presentation-latency-check.html` to the built site's root, and
click **Compare timer and vsync catch-up** in a foreground built-in browser.
Do not run other emulator tabs during the comparison. The fixture is not
part of the Pages build allowlist.

```powershell
node web/tools/inspect-latency-opportunities.mjs <local-audit-directory> web/reports/latency-next/transport.json
```

This reads the four retained numeric baseline audit files, saves only small
aggregates and hashes, and neither uploads nor copies raw guest/debug traces.
