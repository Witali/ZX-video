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

The current **v0.7.2** font-corrected site build is exactly 655,360 bytes,
SHA-256 `ad2c9b80f41b56e32e1b2daa2780fa6b114e30fa8113b448d2a13d0d60c5d467`.
It derives from the previously published v0.7 image
`2ae7aa6f23df41f06eeffed245d1bd11ec4d31cb7d743e6895098d1490dd2244`,
whose source integration is `4a72b38ca4baca25e94084af4163e94a0a90b6b8`.
The [build record](release.json) retains that baseline's
[qualification summary](qualification-v0.7-development.json) separately from
the new [font-only transformation proof](menu-fonts.json). Original release
tags and assets are unchanged; this site build does not create a source tag.

The user-approved correction narrows the central stroke of Cyrillic **Ф**
to one pixel. **Й** keeps its top mark in row 0 and raises its И body into
rows 1..6, with an empty row 7. **Ё** now shares Е's full-height body in
rows 1..6. Its original centered dots stay in row 0 (`24h`), touching the
upper bar as explicitly accepted by the user. The main menu and all 19 pause
overlays use these same glyphs. A 69-glyph audit covers the 33 Cyrillic capitals, 26 Latin
capitals (including the existing T alias) and ten digits. Every body ends on
row 6 and starts in row 1; Д/Ц/Щ retain intended descenders in row 7.
No other letter moves.
[Actual raster/paused-game checks](font-raster-smoke.json) verify Ф in the
football pause title, Ё in the cook title and Й in the night-thief title
through real ROM/TR-DOS.

The [focused builder](patch-menu-fonts.py) accepts only the frozen v0.7 image,
decodes and repacks all 19 games with the local collection ZX0 codec, and
proves the real in-place layout. After replacing the font with the original,
each decoded game is byte-identical to its baseline. Launchers retain their
instructions and sizes; only the compressed-input address operand can move.
Target runtime instruction timing changes by **0 T-states**. Main menu music,
firmware ROM files, skin artwork and all other file contents are retained.
Reproduce into a separate output using an existing collection-builder checkout:

```powershell
py -B games/elektronika/patch-menu-fonts.py path/to/v0.7/elektronika.trd .tmp/font-fix.trd --codec-directory path/to/collection/src/python
node web/tools/check-elektronika-fonts.mjs .tmp/font-fix.trd .tmp/font-raster.json
```

The new display uses 9-byte desired/painted segment maps, a sparse XOR
consumer and immediate painting after verified firmware completion.
Input fallback paints after sampling; clean input has no added overhead.
Pause and reset preserve/repair the rendered state. Game AY remains off,
and the accepted menu arrangement is retained.

The baseline v0.7 source qualification covers 76 native control cases, 66 real Fuse checks,
57 sound scenarios, 38 normal-input cases and 38 rapid A/B scenarios across
all 19 variants. An independent SM5A replay checks state, LCD, input and R1.
The pixel observer checks 741,167 native bitmap writes with zero ghost,
formula or neighbor errors. Measured publication-to-coherence latency in
plain 128K without ULA contention is at most 57.542 ms overall and 23.078 ms
after the declared first-second reporting cutoff. There is no runtime
one-second delay. Identified mean tone frequencies remain within 3% of
their targets; interval jitter and unsupported sound shapes have separate
limits. These bounded checks are not exhaustive or a global cycle-exact
sound/hardware claim. Prior [v0.6 qualification](qualification-v0.6.json)
retains its original disk identity.

The [web smoke report](browser-smoke.json) uses the exact final image,
real Spectrum/TR-DOS ROMs, the default WASM Z80/AY and physical keyboard
matrix values. In 33.56 emulated seconds it covers cold boot, stereo menu
audio, Russian/English switching, cursor selection, Enter launch/reset,
Space pause/resume with a frozen guest clock, and 0 returning to an exact
copy of the initial menu screen. Reproduce with
`node web/tools/check-elektronika.mjs .tmp/web-site` after building the site.
The site keeps the same file/card name and placement. Its versioned download
URL uses the image SHA-256, and the catalogue is revalidated on page load.
