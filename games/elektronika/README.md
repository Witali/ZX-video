# Elektronika v0.8 — 18 games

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

## Current image and verification

The 0.8 release branch supplies the 655,360-byte site image, SHA-256
`848f7977f8fe76de6e0253871ddad10d8ce7facacdec9f52029619a55938754b`.
The disk is copied unchanged. The [source record](release.json) identifies the
branch and the tested revision. The upstream TZX credit above applies to the
original layouts and emulator.

The shared Z80 core accounts for time saved by the accelerated sound loop before
returning to game input. After the third Autóslalom crash all 624 expanded
press/release schedules matched the control, with a maximum extra delay of
0.546 ms. Space Scouts matched the control on 210 presses and 207 releases.
The 18-game input suite passed all 114 scenarios. Game audio uses the beeper.
In Fuse the nine-note tune preserved all 144 edges and the worst mean pitch
error per note was 0.257%. Shell shortcuts have separate timing: a 20 ms Space
press just after the last sound edge took up to 12.76 ms to act in that test.

The website [control](browser-smoke.json), [keyboard](keyboard-smoke.json)
and [font raster](font-raster-smoke.json) reports record checks on the
installed disk. The [0.7.2 qualification](qualification-v0.7.2.json) records
the preceding image, SHA-256 `206b66ce46efd22f90b18986372cee248da487f08b5fdfebf1b2061975252fbc`.

### Historical website font variants

The previous `0.7.1+menu-fonts.2` image was SHA-256
`ef2b1a23a41de6fe7774464d7e7c6bfab21399843009493a3b5b1fe4edd41b1f`.
Its [font-only proof](menu-fonts.json), [symmetry delta](symmetry-delta.json)
and [focused builder](patch-menu-fonts.py) remain historical evidence for that
derived image. They are not transformations applied to the v0.7.2 or 0.8 image.
Canonical v0.7.1 tags/assets and the historical
[v0.7.1](qualification-v0.7.1.json),
[v0.7](qualification-v0.7-development.json) and
[v0.6](qualification-v0.6.json) reports retain their original identities.
