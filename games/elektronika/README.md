# Elektronika 0.6 — 18 games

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

Version **0.6** is the exact 655,360-byte source release artifact, copied on
2026-11-30 as `elektronika.trd`, with SHA-256
`03ff0d4cdf38ecf9d193cc80f65a60738ebd813e4c248c1e22806dd1c86f167e`.
Its immutable source tag is `v0.6`, commit
`cf0bd5c68a8dbcca6fbc855db9223cebf02260b7`.
The [release record](release.json) binds the image to the compact
[source qualification](qualification-v0.6.json).

The release fixes Slalom collision slowdown using shared, ROM-recognized
sound kernels. Game AY remains off, and the accepted menu arrangement is
retained. Source qualification covers 76 native launch/control cases and
66 Fuse checks, including 38 cold launches. All 19 variants pass 20-second
48K Game A and 128K-with-ULA Game B workloads with exact guest edge stamps
and final states, zero wrong levels, AY writes or overflow. Slalom also
passes a 60-second 128K-with-ULA workload.

Sound synchronization is tone-local. ULA waits, startup catch-up, the final
IRQ window and some rests retain measured jitter; unsupported sound shapes
keep ordinary interpreter timing. This qualification is not exhaustive or
a claim of global cycle-exact sound.

The [web smoke report](browser-smoke.json) uses the exact final image,
real Spectrum/TR-DOS ROMs, the default WASM Z80/AY and physical keyboard
matrix values. In 32.76 emulated seconds it covers cold boot, stereo menu
audio, Russian/English switching, cursor selection, Enter launch/reset,
Space pause/resume with a frozen guest clock, and 0 returning to an exact
copy of the initial menu screen. Reproduce with
`node web/tools/check-elektronika.mjs .tmp/web-site` after building the site.
The site keeps the same file/card name and placement. Its versioned download
URL uses the image SHA-256, and the catalogue is revalidated on page load.
