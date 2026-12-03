# Elektronika v0.7.2 — 18 games

The 640 KiB [TR-DOS image](../../elektronika.trd) contains 18
Elektronika games with 19 skin variants. Its main menu offers Russian and
English, full menu music, and the CLASSIC LCD skin for Nu Pogodi by default.
The online library places this disk immediately after Expedition 33.

[Play in the online Spectrum emulator](https://witali.github.io/ZX-video/?disk=elektronika.trd).
Select **Play disk** and allow the TR-DOS loader to finish. Use the menu's
displayed controls to select and launch a game. Press Space in a game to
open its pause overlay, which lists that game's actual keys. Press Space
again to resume, 0 to return to the main menu, or Enter to reset the game.
Game audio uses the raw Spectrum beeper.

## Original emulator and layouts

The original TZX emulator and artwork are by **SANYALnet Labs (tuklusan)** in
[game-and-watch-zx-spectrum](https://github.com/tuklusan/game-and-watch-zx-spectrum),
[MIT license](../../web/vendor/elektronika-LICENSE.txt), pinned at
`843e5a02708b1c25b06fb2a45a7288980a027bcb`.
That repository provides the ZX Spectrum handheld emulator, including Z80
emulation of the original SM5A processor, LCD artwork/layouts and TZX
magnetic-tape releases.
This TR-DOS collection adapts those tape programs with a shared bilingual
menu, previews, pause help and disk loading. The upstream repository is
the source of the original emulator/layouts, rather than this collection's
TR-DOS adaptation. The original game firmware has separate ownership.

## Release identity and verification

The current **v0.7.2** image is exactly 655,360 bytes, SHA-256
`206b66ce46efd22f90b18986372cee248da487f08b5fdfebf1b2061975252fbc`.
It is a byte-for-byte copy of the accepted `elektronika-v0.7.2.trd` release
asset, independently downloaded and compared with the reviewed local asset.
No website font patch, repacking or other transformation is applied.
Source tag `v0.7.2` resolves to
`ab2d37256225a1ff85db6502f1e24c27e46b4148`; qualified runtime source is
`780e4ccc2fe696884c87ead7d14f362f9fb06c2e`.
The [release record](release.json) binds the exact disk and portable manifest.

The release retains accepted input-first/adaptive pacing, retained-mask OFF
rendering, raw beeper timing, original firmware, menu music and splash. It
recovers changed LCD desired bytes with delta XOR shown instead of repeated
absolute reads. Source qualification reports **6 native T-states saved per
changed map byte and 18 bytes less code**; unchanged-byte and pending-zero
paths are unchanged. This is a source-reported local path difference, not a
whole-frame speed measurement. Larger-segment rendering is outside this release.
Game AY remains disabled.

The canonical release already contains the approved symmetric thin-stem
**Т/Ф** and aligned **Й/Ё**. Т is `00 FE 10 10 10 10 10 00`; Ф is
`00 10 7C 92 92 7C 10 00`. Both mirror around x=3 across seven columns.
Й keeps its mark in row 0 and its body in rows 1..6; Ё uses centered row-0
dots touching its upper bar. The [actual raster checks](font-raster-smoke.json)
audit 69 glyphs and exercise real main/pause rendering in football, cook and
night thief, including symmetric Т. Body baselines are row 6; Д/Ц/Щ retain
their intentional row-7 descenders.

### Source qualification on the identical release bytes

The [portable qualification summary](qualification-v0.7.2.json) records 537
unit tests in 80 modules (none skipped), 76 native checks, 66 real Fuse checks,
384 paired input cases per image, 38 pixel cases per image, 57 sound scenarios
per image, 76 cadence cases and 57 passive port-log cases. Identified mean tone
frequencies meet 3%. These are inherited results for the identical canonical
hash, not a new full native/Fuse run by the website integration.
Original firmware polling/release blind windows remain, and some timing/display
percentiles and individual tone errors worsen within accepted targets. There
is no universal latency or exhaustive physical-hardware claim.

### Website checks rerun on this exact image

The [web controls report](browser-smoke.json) covers 33.36 emulated seconds
and 1,668 native fields using real Spectrum/TR-DOS ROMs, Beta Disk, default
WASM Z80/AY and physical keyboard matrix values. It checks CLASSIC cold boot,
stereo menu audio, Russian/English switching, cursor selection, Enter launch/
reset, Space pause/resume with frozen guest clock, and 0 returning to the
initial menu screen. Reproduce after the site build with
`node web/tools/check-elektronika.mjs .tmp/web-site`.

The [Autóslalom keyboard check](keyboard-smoke.json) covers 80 timestamped O/P
edges, simultaneous keys and a 100-ms host stall. Queued input matches an
independent device-timer reference in keyboard IN traces, RAM, screen, PCM and
90 native fields. This preserves firmware sampling rules; it does not force
acceptance of every short pulse. Reproduce with
`node web/tools/check-slalom-keyboard.mjs elektronika.trd`.

The card remains immediately after Expedition 33, with original source credit
and unchanged settings/defaults. Its download URL includes the disk SHA-256;
the catalogue is revalidated on page load.

### Historical website font variants

The previous `0.7.1+menu-fonts.2` image was SHA-256
`ef2b1a23a41de6fe7774464d7e7c6bfab21399843009493a3b5b1fe4edd41b1f`.
Its [font-only proof](menu-fonts.json), [symmetry delta](symmetry-delta.json)
and [focused builder](patch-menu-fonts.py) remain historical evidence for that
derived image. They are not transformations applied to current v0.7.2.
Canonical v0.7.1 tags/assets and the historical
[v0.7.1](qualification-v0.7.1.json),
[v0.7](qualification-v0.7-development.json) and
[v0.6](qualification-v0.6.json) reports retain their original identities.
