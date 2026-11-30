# Configurable audio queue limit

2026-11-30, implementation baseline `49e5ed12`. **Settings → Audio buffer
limit** selects any integer from 50 to 300 ms, default 100 ms. It applies
while playing, is saved in `zx-video.audio-buffer`, and is retained in the
URL as `buffer=100`. A valid URL value overrides storage. Invalid values
fall back to the saved preference or default; blocked storage still allows
the control and URL to work.

This is a maximum duration of unplayed PCM, not a required prefill, fixed
delay, or control over OS/device latency. Increasing it preserves existing
PCM. Decreasing it immediately removes excess old audio when necessary.
The Worklet counts actual stereo frames at the AudioContext sample rate,
including a partially consumed packet. If the queue exceeds the limit,
it retains the newest one third of that duration to leave catch-up headroom.
The two channels always discard and resume at the same sample offset.
Clear/pause/mount retain the selected limit.

The previous policy counted 512-frame packets: more than 12 discarded down
to four (~139.32 / 46.44 ms at 44.1 kHz). The new default uses an exact
100-ms limit and ~33.33-ms recovery tail. At 50 ms the tail is ~16.67 ms;
at 300 ms it is 100 ms. A higher limit can therefore retain more audible
lag after a stall; it does not make the producer run farther ahead. Audio
may be discarded on overflow or a large downward resize.

## Verification

- [Node checks](node.json): all 251 integer limits at both 44.1 and 48 kHz;
  newest stereo tail, ordering, partial-packet resize, increase without
  dropping PCM, invalid commands, clear preserving configuration, underflow
  accounting, URL/storage priority and adapter messages. Existing background,
  keyboard and RC filter checks pass.
- [Built-in browser](browser.json): the initial processor option is observed
  before PCM; changing 300 → 50 → 125 → 100 ms bounds real Worklet queues.
  Checked PC, mapped 64-KiB RAM, paging and disk state remain identical while
  stopped. A bounded 1.5-second foreground WASM/ROM delivery window renders
  66,176 stereo frames with zero missing/discarded frames. Separate left,
  right and stereo graph probes pass; no physical speaker claim is made.
- The actual app's default, slider endpoints, saved preference, URL override
  and layout are checked in the built-in browser. The authenticated build
  retains 251 disks and 133 library entries, and includes the shared
  `audio-buffer.js` module. Build guards pass. Fixtures/reports are excluded
  from the Pages asset allowlist.

No Z80 guest, machine clock, IRQ phase, ROM, disk or synthesis waveform is
changed: target hot-path delta **0 B / 0 T**. This check does not establish
a new physical action-to-sound latency or qualify complete game/movie EOF.
The change is committed locally; no publication is performed.

## Reproduce

```powershell
node web/tools/check-audio-buffer.mjs web/reports/audio-buffer/node.json
node web/tools/check-background.mjs
node web/tools/check-keyboard.mjs
node web/tools/check-audio-filter.mjs
node web/tools/build.mjs .tmp/web-site C:/path/to/materialized-checkout
node web/tools/check-build.mjs
Copy-Item web/tools/audio-buffer-check.html .tmp/web-site/
Copy-Item web/tools/audio-check.html .tmp/web-site/
node web/tools/serve.mjs .tmp/web-site 4188
```

Open the local app for UI checks. Run `audio-buffer-check.html` and
`audio-check.html` separately in a foreground built-in browser tab.
