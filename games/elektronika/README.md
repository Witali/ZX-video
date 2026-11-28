# Elektronika — 18 games

The 640 KiB [TR-DOS image](../../elektronika-pause.trd) contains 18
Elektronika games with 19 skin variants. Its main menu offers Russian and
English, full menu music, and the CLASSIC LCD skin for Nu Pogodi by default.
The online library places this disk immediately after Expedition 33.

[Play in the online Spectrum emulator](https://witali.github.io/ZX-video/?disk=elektronika-pause.trd).
Select **Play disk** and allow the TR-DOS loader to finish. Use the menu's
displayed controls to select and launch a game. Press Space in a game to
open its pause overlay, which lists that game's actual keys. Press Space
again to resume, 0 to return to the main menu, or Enter to reset the game.
Game audio uses the raw Spectrum beeper.

## Release identity and verification

The imported image is exactly 655,360 bytes, with SHA-256
`504197cfd83f0e44b378f8f3b3bc5cae4aab6047362d918364c41eed4cbc6963`.
It was copied from the Game_and_Watch release artifact on 2026-11-28.
Its original tape input snapshot is
`843e5a02708b1c25b06fb2a45a7288980a027bcb`.

The source project's completed release checks cover real Fuse 48K and
128K with Beta Disk. Both execute all 18 games, 19 menu/skin variants,
19 returns to menu, and 19 held-key pause/resume checks. The full menu
music loop passes on 128K, with silent fallback when AY is absent on 48K.
The native
pause-screen restoration check covers all 19 variants in 48K, 128K and
Pentagon configurations. The source project's disk privacy check covers
48 disk files and all 19 decompressed game payloads.
The [release record](release.json) binds these results to this disk hash.
