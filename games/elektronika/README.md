# Elektronika — 18 games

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

The imported image is exactly 655,360 bytes, with SHA-256
`f5845fdd2bf0c8f61c454be36dbbd7c633124ebf90d4d58036df11e4e9078167`.
It was copied from the Game_and_Watch release artifact on 2026-11-28.
Its original tape input snapshot is
`843e5a02708b1c25b06fb2a45a7288980a027bcb`.

The source project's baseline qualification covers real Fuse 48K and
128K with Beta Disk: all 18 games, 19 menu/skin variants, 19 returns and
19 held-key pause/resume checks per model. The full menu music loop passes
on 128K, with silent fallback when AY is absent on 48K.

The final revision changes only the menu/pause font and display strings
in all 19 game payloads. It gives uppercase Cyrillic Т and Latin T a
one-pixel vertical stem. Source checks cover all variants in 48K, 128K
and Pentagon configurations, plus fresh real Fuse menu boots and pause
checks for CLASSIC Nu Pogodi and Basketbol on both 48K and 128K.
The exact final disk's privacy check covers 48 files and all 19 decompressed
game payloads. The [release record](release.json) distinguishes the final
revision's evidence from the earlier full-game qualification.

The [web smoke report](browser-smoke.json) uses the exact final image,
real Spectrum/TR-DOS ROMs, the default WASM Z80/AY and physical keyboard
matrix values. In 32.34 emulated seconds it covers cold boot, stereo menu
audio, Russian/English switching, cursor selection, Enter launch/reset,
Space pause/resume with a frozen guest clock, and 0 returning to an exact
copy of the initial menu screen. Reproduce with
`node web/tools/check-elektronika.mjs .tmp/web-site` after building the site.
An additional visible in-app browser check confirms boot, CLASSIC Nu Pogodi
launch and the pause overlay opening and disappearing on Space.
