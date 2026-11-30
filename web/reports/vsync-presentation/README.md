# Foreground vsync presentation integration

2026-11-30. Local implementation based on `de59e9b0`, retaining the configurable
50–300-ms audio queue, default 100 ms, **512-frame stereo PCM**, and the selected
uncontended 128K engine profile: 70,908 T per 20 ms, unchanged 36-T INT pulse
and existing native IRQ epoch. There is no new contention, Leningrad timing,
INT phase correction or physical raster model. Release guest binaries, ROM files and
release disks are unchanged. Target player/service delta: **0 bytes, 0 T**.
This report is the local qualification snapshot at `1f8d6eed`. Its promotion
to `main` and the existing GitHub Pages site was authorized on 2026-11-30;
see the corresponding promotion entry in the root changelog.

## Scheduling behavior

`SpectrumPlayer` owns a `FrameScheduler` with one foreground rAF callback.
It pulses the existing paced machine clock before presenting a completed
snapshot during the same callback. Captures remain on native field boundaries,
before later ISR/guest screen writes. No partial live screen is sampled and
no presentation FIFO is introduced. The normal 4-ms CPU/audio timer remains.

On a stopped start, recent stable rAF timestamps predict a host epoch roughly
2 ms before the next refresh. This changes only the host start time. It never
rephases a running machine or its INT events. Cold/old calibration needs at
least four timestamps; a 150-ms fallback bounds waiting for unavailable or
unstable rAF. Hidden startup runs immediately. Returning from a hidden tab
keeps the running epoch, while manual pause remains paused.

Under overload, the rAF driver must not add another long catch-up burst before
showing a frame. If read-only `clock.get_pending_ms()` exceeds **8 ms**, rAF
only presents the latest already completed field; the ordinary timer retains
catch-up work and all native device events. Eight ms allows two ordinary timer
quanta including wake jitter. It is a heuristic on emulated debt, **not a hard
bound on host execution time**.

Pause cancels deferred startup and the continuous callback, then flushes any
completed pending field. Explicit paused layout/renderer redraws stay immediate.
Display generation invalidation cancels old renderer callbacks. Independent
`ZX_Display` consumers retain their original coalesced-rAF default; the external
presentation API is opt-in.

## Browser comparison

The canonical comparison uses the actual WASM Z80/AY, both Canvas
(`PutImageDataRenderer`) and WebGL, and a small temporary DI polling kernel.
Each renderer has three rotated/reversed baseline/candidate pairs, 96
alternating DOM key edges per run: 288 events per policy/renderer, 1,152 total.
The baseline disables the production scheduler and selects the existing timer
plus coalesced-display-rAF policy in the same build. Only recording hooks wrap
the real renderer and bus; there is no global rAF replacement.

Requested input offsets cover the joint 40-ms cycle at the observed roughly
75-Hz rAF / 50-Hz native cadence. Actual dispatch phase bins are recorded and
must be examined. Every completed native capture is matched to a renderer
submission by its T-state timestamp. Tail-window fields after the last
submission are excluded from the eligible count. Unattributed warmup calls
are not credited as native fields.

See [canonical numeric results](browser.json) for medians, p95/p99/max,
per-round maxima, field matching, phase coverage, audio counters and source hashes.
The metric ends at renderer method completion. It does **not** include OS
keyboard latency, browser compositor/panel scanout or acoustic output. An
observed sample maximum is not a guaranteed latency ceiling.

| Renderer / policy | Median input → submission | p95 | Maximum |
| --- | ---: | ---: | ---: |
| WebGL / baseline | 18.75 ms | 32.30 ms | 32.90 ms |
| WebGL / integrated | 14.35 ms | 26.20 ms | 28.70 ms |
| Canvas / baseline | 18.90 ms | 31.70 ms | 43.10 ms |
| Canvas / integrated | 14.00 ms | 25.80 ms | 28.30 ms |

All 40 actual one-ms joint-phase bins have observations in each group. All
**2,317 eligible native fields** in the integrated runs have a matching
submission, with no duplicates or recurring IRQ phase error. This counts
renderer method submissions, including unchanged fields that may reuse a GPU
cache; it does not prove 2,317 distinct physical panel refreshes. Worst
nominal-field-due → submission delay is 10.49 ms (WebGL) / 17.69 ms (Canvas),
versus 14.69 / 24.59 ms in this baseline series. The longest inter-submission
interval is 28.10 / 37.40 ms versus 28.30 / 38.20 ms. The isolated Canvas
baseline's 43.10-ms input outlier and both policies' occasional longer display
intervals are retained rather than removed from the tail.

No queued PCM is discarded in the ordinary comparison. The worklet still
reports 640 unavailable output frames in the integrated runs versus 768 in
the baseline (roughly two million rendered per policy). These short counters
do not qualify physical sound continuity or prove zero underruns.

## Slower-host checks

The separate local stress fixture compares both policies and both renderers
under six conditions (24 trials). CPU occupancy is enforced with extra host
work proportional to the actual WASM slice's emulated duration: 0.5, 0.9 and
1.25 host ms per emulated ms. The first two model reduced headroom; 1.25 is
deliberately incapable of real time. Other trials block the main thread for
100 ms or add 8/20 ms of synchronous work per native capture. Each has a
1.5-s load window and a 1-s unloaded recovery checkpoint, following startup.

These model main-thread work and synchronous rendering/driver cost. They
are **not** exact hardware slowdown factors and do not model a remote machine's
cache, GPU, browser, thermal behavior or physical output. Runs below 50-Hz
presentation capacity and sustained CPU overload cannot show every 50-Hz
field. Native execution is retained and intermediate *presentations* coalesce.
Long main-thread stalls inherently delay input, painting and PCM production;
the scheduler cannot guarantee zero dropped presentations or audio gaps there.

The final integrated stress results (load and recovery window combined) are:

| Imposed work | Missing intermediate presentations, WebGL / Canvas | Longest submission gap, WebGL / Canvas |
| --- | ---: | ---: |
| CPU occupancy 0.5 | 0 / 0 | 28.7 / 28.9 ms |
| CPU occupancy 0.9 | 0 / 0 | 30.7 / 31.0 ms |
| CPU occupancy 1.25 | 56 / 55 | 62.8 / 63.0 ms |
| Capture work 8 ms | 0 / 0 | 26.9 / 27.6 ms |
| Capture work 20 ms | 36 / 36 | 61.6 / 61.3 ms |
| Main-thread stall 100 ms | 3 / 4 | 113.3 / 110.3 ms |

The matching baseline at 125% occupancy has 56 / 56 missing presentations
and 62.9 / 63.0-ms gaps. The guard removes the unguarded prototype's doubled
gap, without claiming a universal improvement beyond real-time capacity.
All 24 trials preserve recurring native field phase, 512-frame packets and
zero duplicate submissions. At the checkpoint 1 s after removing the imposed
work, host debt is below 0.3 ms in every trial. This is a sampled recovery
checkpoint, not a measurement that recovery always takes exactly 1 s.

After the 100-ms block, one integrated WebGL submission is 101.4 ms past its
nominal native deadline; it was already pending when the thread stalled.
The canvas cannot paint during the stall. Thus neither a hard 29-ms ceiling
nor zero delayed frames can be promised. Severe overload/stalls also produce
worklet underruns and queue trimming in both policies; the 50–300-ms setting
trades retained audio latency against these disruptions, without adding CPU
capacity or a prefill requirement.

## Deterministic and integration checks

- `check-frame-scheduler.mjs`: same-callback pulse/flush, single callback,
  startup cancellation, 8-ms jitter allowance/large-debt guard, pause, hidden
  start/return, no running rephase, unstable cadence and no-rAF fallback.
- `check-frame-clock.mjs`: actual native clock/display at 40/50/60/75/120 Hz,
  irregular wakes, hidden intervals, bank/border freezing, renderer rebind and
  paused redraw, with both internal and external presentation policies.
- `check-clock.mjs`: exact native device-event timelines under ordinary,
  timer-plus-vsync, irregular, 700-ms stall, audio heartbeat and pause wakes.
- Existing CPU slice, WASM beeper/AY, keyboard, audio buffer/filter, background,
  WebGL vertex and authenticated build checks remain applicable.
- Real-ROM disk integration exercises Elektronika CLASSIC keyboard/menu and
  67.2 simulated seconds of Expedition 33 with two stereo excerpts; checksums
  cover native fields, AY, PCM and screen state. This is not movie EOF release
  qualification or a claim to have retested all game firmware.

[Check evidence](checks.json) also records the actual browser Canvas/WebGL
1/2 pixel comparisons, all 192 scanline addresses, bank flips, fullscreen
border composition, live switching and GPU-context-loss recovery. Pausing,
immediately cancelling deferred startup, paused renderer changes and repeated
cursor-key blur release pass in the actual player. Both IAB tab switching and
hiding its browser panel left `document.hidden` false, so the real hidden-tab
integration is **not qualified by this browser**. Hidden transitions remain
covered by deterministic scheduler/app-policy/native-clock tests; no synthetic
visibility event is misrepresented as an observed hidden browser state.

## Intermediate observations retained

[Legacy observations](legacy.json) are explicitly superseded. The unguarded
candidate under 125% CPU occupancy produced approximately 125-ms submission
gaps versus approximately 63 ms in the original policy. This motivated the
overload guard. A 4-ms guard restored overload behavior but cut off useful
pulses during ordinary timer jitter, retaining some 32-ms input tails. The
final allowance is 8 ms. An initial Canvas timing probe wrapped the wrong
renderer class and yielded no Canvas captures; that series is invalid as
Canvas timing evidence. No missing observations are reconstructed.

## Reproduce locally

From this checkout, build the authenticated site using materialized disks:

```powershell
node web/tools/build.mjs .tmp/web-site C:/Work/ZX-video
node web/tools/check-frame-scheduler.mjs
node web/tools/check-frame-clock.mjs
node web/tools/serve-vsync-check.mjs 4190
```

Open `/` for the three-round comparison, `/vsync-stress.html` for slower-host
checks, `/renderer-check.html` for pixels and GPU recovery, and
`/vsync-lifecycle.html` for real player pause/visibility checks. The loopback
server allowlists fixture/assets and three existing test disks. Numeric raw
reports are exclusively created under ignored `.tmp/vsync-presentation` with
unique suite IDs; they are not part of the site artifact. Stop the server when
finished. Combine only the exact canonical suite IDs:

```powershell
node web/tools/summarize-vsync-check.mjs SUITE_ID STRESS_ID
```
