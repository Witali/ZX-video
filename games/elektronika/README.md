# Elektronika v0.7.1 + menu font corrections — 18 games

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

The current **v0.7.1+menu-fonts.2** site build is exactly 655,360 bytes,
SHA-256 `ef2b1a23a41de6fe7774464d7e7c6bfab21399843009493a3b5b1fe4edd41b1f`.
The user explicitly chose combining the accepted native v0.7.1 runtime with
the approved menu glyphs. Its immutable canonical input remains SHA-256
`ea9d73aab67cfec9ebfc30ff636d2a94064598e001a424bcc6a137041f4133da`,
source tag `v0.7.1` at `f9fe0c5d96bf8ae51d657e9ce40e3372dbe87b83`,
with qualified runtime source `909ce3e4bdb231616db1d842b253244c5fa2f4c7`.
The [build record](release.json) retains that baseline's
[qualification summary](qualification-v0.7.1.json) separately from
the new [font-only transformation proof](menu-fonts.json). Original release
tags and assets are unchanged; this site build does not create a source tag.

The user-approved **Т** and **Ф** are symmetric around their one-pixel stem
at x=3. Т uses `00 FE 10 10 10 10 10 00`; Ф uses
`00 10 7C 92 92 7C 10 00`, narrowing the ring on its right. Every row mirrors
across seven columns, with the eighth column left blank. **Й** keeps its top mark in row 0 and raises its И body into
rows 1..6, with an empty row 7. **Ё** now shares Е's full-height body in
rows 1..6. Its original centered dots stay in row 0 (`24h`), touching the
upper bar as explicitly accepted by the user. The main menu and all 19 pause
overlays use these same glyphs. A 69-glyph audit covers the 33 Cyrillic capitals, 26 Latin
capitals (including the existing T alias) and ten digits. Every body ends on
row 6 and starts in row 1; Д/Ц/Щ retain intended descenders in row 7.
No other letter moves.
[Actual raster/paused-game checks](font-raster-smoke.json) verify Ф in the
football pause title, Ё in the cook title and Й in the night-thief title
through real ROM/TR-DOS, plus symmetric Т throughout the pause menus.

The [comparison with the preceding public variant](symmetry-delta.json)
is bound to its SHA-256 `9737ec5317514e19d827b69fe23990f9a4753d46a972507c8b0493a434d7e53c`.
Only five font bytes change in MENU and each of the 19 decoded games.
Й/Ё and all other decoded game bytes remain exact. Music, firmware ROM files
and the boot splash are byte-identical; launchers may update input-address
operands after repacking.

The [focused builder](patch-menu-fonts.py) accepts only the frozen v0.7.1 image,
decodes and repacks all 19 games with the local collection ZX0 codec, and
proves the real in-place layout. After replacing the font with the original,
each decoded game is byte-identical to its baseline. Launchers retain their
instructions and sizes; only the compressed-input address operand can move.
Relative to canonical v0.7.1, runtime instruction timing changes by **0 T-states**. Main menu music,
firmware ROM files, skin artwork and all other file contents are retained.
Reproduce into a separate output using an existing collection-builder checkout:

```powershell
py -B games/elektronika/patch-menu-fonts.py path/to/v0.7.1/elektronika-v0.7.1.trd .tmp/font-fix.trd --codec-directory path/to/collection/src/python
node web/tools/check-elektronika-fonts.mjs .tmp/font-fix.trd .tmp/font-raster.json
```

Exact byte ranges are recorded in the proof, with zero-based, end-exclusive
offsets. Relative to canonical v0.7.1, MENU changes only the glyph spans
Т `[2865,2873)`, Ф `[2881,2889)`, Й `[2793,2801)` and Ё `[2761,2769)`.
Each decoded `D*.C` changes only its four corresponding
eight-byte glyph spans; its executable/other data normalizes exactly to the
canonical release. Recompressed streams retain their actual in-place proof.
The only possible `G*.B` change is the input-address immediate at bytes 21..22.
Directory load addresses, lengths and sector positions are regenerated as
needed. The file identities in the proof show which launchers changed.

The accepted runtime samples genuine firmware input before pending painting,
spreads ordinary execution adaptively and retains native beeper edge timing.
It includes the qualified beeper onset/accounting and retained-mask OFF fixes.
The font derivation preserves that code and the accepted menu arrangement.
Game AY remains off.

Canonical v0.7.1 qualification covers 37 focused groups, 76 native launch/control
cases, 66 real Fuse checks, 57 sound scenarios, 384 paired reversal cases per
image and 38 rapid-input pixel cases, plus Time/HALT and pending lifecycles.
Additional missed reversal returns fall from 8 to 0 in that bounded canonical
workload. A 10-ms direction window before overlap can still be missed, and some
timing/display percentiles worsen. Identified mean tone frequencies meet 3%.
These results belong to the canonical release hash and are inherited through
the font-only executable-preservation proof; they are not newly run full native/
Fuse qualification on this derived hash. No universal latency or exhaustive
physical-hardware claim follows. Historical [v0.7](qualification-v0.7-development.json)
and [v0.6](qualification-v0.6.json) reports retain their original identities.

The [web smoke report](browser-smoke.json) uses the exact final image,
real Spectrum/TR-DOS ROMs, the default WASM Z80/AY and physical keyboard
matrix values. In 33.36 emulated seconds it covers cold boot, stereo menu
audio, Russian/English switching, cursor selection, Enter launch/reset,
Space pause/resume with a frozen guest clock, and 0 returning to an exact
copy of the initial menu screen. Reproduce with
`node web/tools/check-elektronika.mjs .tmp/web-site` after building the site.
The site keeps the same file/card name and placement. Its versioned download
URL uses the image SHA-256, and the catalogue is revalidated on page load.

The [keyboard smoke](keyboard-smoke.json) uses this exact derived disk, 80
timestamped O/P edges, simultaneous keys and a 100-ms host stall. Queued input
matches an independent device-timer reference in keyboard IN traces, RAM,
screen, PCM and 90 native fields. This preserves the original firmware's
sampling rules; it does not force acceptance of every short pulse.
