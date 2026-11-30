# Reducing maximum browser presentation latency

2026-11-30. Baseline `0f519c63`, including the local 50–300-ms audio queue
control. **PCM blocks stay at 512 frames.** No production emulator, disk,
ROM, machine frequency, INT phase or public site is changed by this study.

The useful local candidate combines **a continuous vsync clock driver** with
**host startup alignment**. In an isolated, phase-covered browser series,
the observed DOM-to-canvas maximum falls **32.8 → 28.4 ms** (4.4 ms, 13.4%);
p99 falls **32.6 → 27.9 ms**. This is a measured sample maximum, not a hard
real-time guarantee or physical input-to-photon measurement.

## What causes the tail

The original four-ms timer can run just before a field deadline. The old
pending-rAF prototype only pulses the clock when a display callback already
exists. If the new field has not yet been processed, there may be no such
callback at the eligible vsync. The frame then waits another refresh.

There is also a phase issue even with continuous rAF. Completed fields are
20 ms apart, while the observed monitor cadence is about 13.33 ms. Their
relative pattern repeats over 40 ms. With an arbitrary host start epoch,
one completed field can repeatedly land just after a useful refresh.

The candidate therefore:

1. Measures the browser's recent rAF period and callback offset, then starts
   the stopped machine approximately two ms before the next predicted vsync.
   This selects **only the host clock's startup epoch**. It does not change
   the emulated INT position, field period or guest deadlines.
2. Pulses the same `performance.now()`-paced clock on every foreground rAF,
   including when no display callback is queued. A snapshot created by that
   pulse is submitted during the current callback, rather than scheduling
   it for the following refresh. An existing pending callback still coalesces
   to the latest completed bank. No partial live framebuffer is read.

The regular four-ms clock timer is retained for CPU/audio delivery. The
candidate does not advance the machine into future host time or rebase its
origin during playback. At most one display callback is pending; continuous
modes additionally have one clock-driver rAF. These are separate counts.

## Isolated browser comparison

Built-in Chromium browser on Windows, foreground tab, WASM CPU/AY, WebGL,
DPR 1.25, 44,100-Hz stereo, 100-ms queue limit, 512-frame PCM. A small DI
guest polls O through the real matrix port and writes one screen byte on
each edge. Its ROM reset jump is changed only in test memory. There is no
game firmware cache or IRQ-dependent guest reaction in this diagnostic.

Three rotated/reversed rounds compare six policies, 96 synthetic key edges
per trial: **1,728 events, 288 per policy**. The stimulus resets its timer
through rAF and targets the joint cycle. Actual dispatch times cover every
one-ms bin of both the 20-ms field and 40-ms joint cycle for every policy.
It records executed IN, an OUT within 11 T after the screen store, completed
field capture and return from the canvas submission method.

| Scheduling policy | p99 | Maximum | Events above 30 ms |
| --- | ---: | ---: | ---: |
| Original four-ms timer | 32.6 ms | **32.8 ms** | 21/288 |
| Pulse only in a pending presentation | 32.5 ms | 33.1 ms | 22/288 |
| Continuous rAF pulse-and-flush, arbitrary start | 32.3 ms | 33.0 ms | 25/288 |
| Align startup, retain timer-only presentation | 29.5 ms | 31.3 ms | 2/288 |
| Align startup, pulse only pending presentation | 32.4 ms | 33.5 ms | 6/288 |
| **Align startup + continuous rAF pulse-and-flush** | **27.9 ms** | **28.4 ms** | **0/288** |

Original per-round maxima are 32.5/32.8/32.7 ms; the combined candidate's
are 28.4/27.9/27.9 ms. Thus the observed tail improvement repeats in all
three rounds. Median is 18.7 → 15.3 ms and p95 is 31.2 → 27.5 ms; reducing
the maximum is the selection criterion here, not just those averages.

For the original worst event, the measured 32.8 ms consists of approximately
3.9 ms to IN, 16.5 ms from store to capture and 12.4 ms from capture to
submission. For the combined candidate's worst event, 28.4 ms consists of
1.0 + 19.3 + 8.1 ms. The residual tail is dominated by waiting for a completed
50-Hz field and the next presentation opportunity, not slow guest decoding.
The zero-looking IN-to-store part is below the ~0.1-ms timestamp resolution.

The aligned-pending control's worst event waits another **13.5 ms after the
first eligible rAF** before submission. The combined candidate's worst event
submits about 0.1 ms after that eligible callback. This directly exposes
the missed-slot problem that a better median alone did not resolve.

All 1,728 transitions submit, with no shifted or missing native field in
the observed capture sequences. All variants retain the same native epoch
remainder, **21 T modulo 70,908 T**, and zero recurring-field phase error.
The selected model remains eight-bank 128K, 70,908 T / 20 ms and a 36-T INT
pulse, without extra lower-RAM/I/O contention or clone-specific timing.
No new ULA raster phase model is claimed.

Every observed PCM packet has 512 frames. No packets are discarded by the
audio queue. Short worklet underruns do occur: 384 unavailable stereo sample
frames in the original runs and 256 in the combined candidate, out of about
1.03 million rendered frames per policy. This is **not** a zero-underrun or
full-game audio qualification, and these small counts do not prove an audio
improvement. Source PCM/AY waveform identity is not requalified by this run.

[Canonical aggregates, per-trial values, worst-event breakdowns and source
hashes](browser.json). Every report belongs to the same unique suite ID;
raw-file hashes bind the aggregates to the retained local records.

## Independent scheduling check

[Deterministic model](clock.json) uses the actual shared clock and display,
an ideal 75-Hz host and a four-T polling CPU. Eighty input phases span the
whole joint cycle. All six policies produce identical sequences of **325
native field timestamps**; at most one display callback is queued and all
inputs submit. In the adversarial aligned timer case, maximum submission
delay is 31.28 ms, versus 26.62 ms with continuous pulse-and-flush. The
aligned-pending control also reaches 31.28 ms.

This reproduces why alignment alone is insufficient: a precise timer can
arrive just before the native field deadline, even with no host overload.
The model isolates scheduling; its fake CPU and zero rendering cost are
not measurements of real Z80 execution or physical display latency.

## Limits and next implementation step

- The measured maximum is conditional on this finite foreground workload.
  A blocked main thread can add an arbitrary delay. This approach cannot
  supply a universal 28.4-ms browser bound. DOM acquisition from the OS,
  keyboard hardware, compositor/GPU execution and panel scanout are excluded.
- This is a short diagnostic guest, not real-game action latency. Do not add
  medians from the older contended-48K firmware tests to these 128K results.
  Long playback, real game/disk/AY differential replay, bank/border/pixel and
  context-loss checks are still required before promotion.
- A production change must handle explicit pause/resume, hidden tabs, monitor
  changes/VRR and timer jitter, while preserving the original machine origin
  during running playback. Calibrate only a genuinely stopped/startup clock;
  do not periodically move native deadlines to chase the monitor.
- Continuous rAF adds host wakes. In these diagnostic runs the original CPU
  slices have median ~0.1 ms and p99 ~0.2 ms, so the major steady tail is not
  a lack of CPU throughput. Power use and slower hosts still need checking.
- For larger UI stalls, keep long work off the main thread or bound its
  tasks. Moving CPU/audio to a Worker may preserve machine/audio continuity,
  but cannot present a canvas or receive DOM keys while the UI thread itself
  is blocked. It addresses a different part of the worst-case problem.

The next concrete implementation candidate is the **combined** driver and
startup epoch, not pulse-on-key or alignment alone. It remains a local,
reviewable prototype. Production code, release disks and the public site
are unchanged; target hot-path delta is **0 B / 0 T**.

## Evidence correction and reproduction

The first chained-timer stimulus clustered events in four-ms bins. A later
timer-offset run improved coverage, but another completed four-policy page
in a separate tab reused its filenames and overwrote some reports. Those
mixed legacy files cannot support a matched six-policy comparison. Their
retained aggregates/checkpoints are explicitly marked superseded in
[legacy.json](legacy.json); the earlier 36.5/27.3-ms commentary checkpoint is
not the final comparison. No missing raw observations are reconstructed.

The final protocol uses targeted joint-phase offsets, unique suite IDs,
and exclusive report creation. Repeat runs cannot replace existing evidence.
Only the isolated suite above supports the final 32.8/28.4-ms conclusion.
Raw numeric traces stay in ignored `.tmp/max-latency/`; neither those traces
nor firmware/debug dumps are included in Git or a publication.

```powershell
node web/tools/serve-max-latency.mjs
```

Open `http://127.0.0.1:4189/?complete&rounds=3` in one foreground built-in
browser tab and click **Run scheduling comparison**. Keep other emulator
tabs stopped. Copy the completed suite ID from the page, then run:

```powershell
node web/tools/summarize-max-latency.mjs .tmp/max-latency web/reports/max-latency/browser.json <suite-id>
node web/tools/check-max-latency-clock.mjs web/reports/max-latency/clock.json
```

The loopback server allowlists only diagnostic assets/vendor files and
saves numeric reports locally. The new tools/reports are excluded from
the Pages build allowlist. No movie EOF/release test is claimed.
