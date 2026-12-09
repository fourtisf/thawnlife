# Audio credits

Every recorded sound and music file the game ships, in `apps/game/public/audio/`. Which file plays
for which sound id (and its volume, pitch spread and cooldown) is in
`apps/game/src/core/audio-bank.ts`. Any id whose file is missing or fails to load falls back to the
game's own Web Audio synthesizer.

All sources were downloaded from OpenGameArt.org. Each item's license was checked on its page. Only
CC0 1.0 and CC BY 3.0 material is used. Nothing here is CC BY-SA, NC, GPL or unlicensed. "Battle
Sound Effects" is offered under several licenses, and we use it under its CC0 option.

## Attribution required (CC BY 3.0)

Two files are by Matthew Pablo under CC BY 3.0. They must be credited wherever the game's credits
are shown. The in-game Settings → Credits note does this.

- `music/town.mp3`: **"Snowland Town"** by Matthew Pablo (http://www.matthewpablo.com), from
  https://opengameart.org/content/snowland-town, licensed under CC BY 3.0
  (https://creativecommons.org/licenses/by/3.0/). Edited: the "Snowland Loop Short" version, padded
  for gapless looping, loudness-normalized and re-encoded as MP3.
- `sfx/victory.mp3`: **"Lively Meadow (Victory Fanfare and Song)"** by Matthew Pablo
  (http://www.matthewpablo.com), from
  https://opengameart.org/content/lively-meadow-victory-fanfare-and-song, licensed under CC BY 3.0
  (https://creativecommons.org/licenses/by/3.0/). Edited: the first 7 s of "Lively Meadow Victory
  Fanfare" with a fade-out, loudness-normalized and re-encoded as MP3.

## Processing (all files)

Each file was decoded with ffmpeg. Silence was trimmed, and a file was layered from several sources
where the table says so. It was then normalized to a target loudness (EBU R128) through a limiter
and encoded with LAME:

- Sound effects: mono, 44.1 kHz, 64 kbps (80 kbps for the longer fanfares: upgrade, win, victory and
  defeat).
- Music: stereo, 44.1 kHz, 96 kbps.
- Blizzard ambience: mono, 22.05 kHz, 48 kbps.

Each loop file holds 0.5 s of wrapped audio before and after the loop, so the loop points in
`audio-bank.ts` repeat without a gap. Total size: 2,361,482 bytes across 47 files.

## Sources

| Key | Item (OpenGameArt page)                                                                                            | Author                               | License                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------ | ----------------------------------------------------------------------- |
| KI  | [Interface Sounds](https://opengameart.org/content/interface-sounds)                                               | Kenney                               | CC0                                                                     |
| KR  | [50 RPG sound effects](https://opengameart.org/content/50-rpg-sound-effects)                                       | Kenney                               | CC0                                                                     |
| KJ  | [85 Short music jingles](https://opengameart.org/content/85-short-music-jingles)                                   | Kenney                               | CC0                                                                     |
| R80 | [80 CC0 RPG SFX](https://opengameart.org/content/80-cc0-rpg-sfx)                                                   | rubberduck                           | CC0                                                                     |
| R75 | [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx)             | rubberduck                           | CC0                                                                     |
| R00 | [100 CC0 metal and wood SFX](https://opengameart.org/content/100-cc0-metal-and-wood-sfx)                           | rubberduck                           | CC0                                                                     |
| C   | [150 Combat Sound Effects](https://opengameart.org/content/150-combat-sound-effects)                               | untamedpixels                        | CC0 (a compilation: the original author is noted per file below)        |
| SW  | [Swishes Sound Pack](https://opengameart.org/content/swishes-sound-pack)                                           | artisticdude                         | CC0                                                                     |
| RP  | [RPG Sound Pack](https://opengameart.org/content/rpg-sound-pack)                                                   | artisticdude                         | CC0                                                                     |
| BS  | [Battle Sound Effects](https://opengameart.org/content/battle-sound-effects)                                       | artisticdude (submitted by Ogrebane) | CC0 (used under that option; also offered as CC BY / BY-SA / GPL)       |
| TC  | [tree chop fall thud](https://opengameart.org/content/tree-chop-fall-thud)                                         | kheetor                              | CC0                                                                     |
| CF  | [Catching fire](https://opengameart.org/content/catching-fire)                                                     | themightyglider                      | CC0 (derived from qubodup, freesound.org/people/qubodup/sounds/159725/) |
| IS  | [Ice breaking/shattering](https://opengameart.org/content/ice-breakingshattering)                                  | IgnasD                               | CC0                                                                     |
| HN  | [Their Coming (generic horn sound)](https://opengameart.org/content/their-coming-generic-horn-sound)               | StumpyStrust                         | CC0                                                                     |
| WS  | [Win sound effect](https://opengameart.org/content/win-sound-effect)                                               | Listener                             | CC0                                                                     |
| CZ  | [Cozy Puzzle Jingle & Result](https://opengameart.org/content/cozy-puzzle-jingle-result)                           | MintoDog                             | CC0                                                                     |
| LM  | [Lively Meadow (Victory Fanfare and Song)](https://opengameart.org/content/lively-meadow-victory-fanfare-and-song) | Matthew Pablo                        | CC BY 3.0                                                               |
| SN  | [Snowland Town](https://opengameart.org/content/snowland-town)                                                     | Matthew Pablo                        | CC BY 3.0                                                               |
| HO  | [Hope (Orchestral battle music)](https://opengameart.org/content/hopeorchestral-battle-music)                      | MintoDog                             | CC0                                                                     |
| SA  | [Storm Arwen 2022](https://opengameart.org/content/storm-arwen-2022)                                               | Tsorthan Grove                       | CC0                                                                     |

The files in "150 Combat Sound Effects" credit their original CC0 sources, given by the `_sNN`
suffix in each file name: s02 is Kenney's "Impact Sounds" (https://kenney.nl/assets/impact-sounds),
s06 is lentikula's "Basic Spell Impacts", s07 is lentikula's "Druid Spell Impacts" and s08 is
lentikula's "Healing Spell Impacts" (https://lentikula.itch.io).

## Files

| File                   | Sound id(s)  | Source file(s) → edit                                                                     | Author(s)                                | License   |
| ---------------------- | ------------ | ----------------------------------------------------------------------------------------- | ---------------------------------------- | --------- |
| `sfx/ui.mp3`           | ui           | KI `click_001.ogg`                                                                        | Kenney                                   | CC0       |
| `sfx/open.mp3`         | open         | KI `open_002.ogg`                                                                         | Kenney                                   | CC0       |
| `sfx/close.mp3`        | close        | KI `close_002.ogg`                                                                        | Kenney                                   | CC0       |
| `sfx/deny.mp3`         | deny         | KI `error_005.ogg`                                                                        | Kenney                                   | CC0       |
| `sfx/chop-1.mp3`       | chop         | KR `chop.ogg`                                                                             | Kenney                                   | CC0       |
| `sfx/chop-2.mp3`       | chop         | TC `chop-tree-fall.ogg`, 0–0.24 s (the axe blow)                                          | kheetor                                  | CC0       |
| `sfx/whoosh-1.mp3`     | whoosh       | SW `swish-3.wav`                                                                          | artisticdude                             | CC0       |
| `sfx/whoosh-2.mp3`     | whoosh       | SW `swish-7.wav`                                                                          | artisticdude                             | CC0       |
| `sfx/creak.mp3`        | creak        | TC `chop-tree-fall.ogg`, 0.42–1.46 s (the trunk creaking)                                 | kheetor                                  | CC0       |
| `sfx/timber.mp3`       | timber       | TC `chop-tree-fall.ogg`, 1.44–2.45 s (the tree landing)                                   | kheetor                                  | CC0       |
| `sfx/mine-1.mp3`       | mine         | R75 `bfh1_rock_hit_01.ogg`                                                                | rubberduck                               | CC0       |
| `sfx/mine-2.mp3`       | mine         | R80 `stones_04.ogg`                                                                       | rubberduck                               | CC0       |
| `sfx/feed.mp3`         | feed         | R80 `stones_04.ogg` (coal tipped in) layered with CF `flame_0.ogg` (the fire flaring)     | rubberduck, themightyglider              | CC0       |
| `sfx/wood.mp3`         | wood         | R80 `item_wood_02.ogg` layered with CF `flame_0.ogg`, quieter                             | rubberduck, themightyglider              | CC0       |
| `sfx/coin-1.mp3`       | coin         | R80 `item_coins_01.ogg`                                                                   | rubberduck                               | CC0       |
| `sfx/coin-2.mp3`       | coin         | R80 `item_coins_03.ogg`                                                                   | rubberduck                               | CC0       |
| `sfx/coin-3.mp3`       | coin         | RP `inventory/coin3.wav`                                                                  | artisticdude                             | CC0       |
| `sfx/fire.mp3`         | fire         | R80 `spell_fire_07.ogg`                                                                   | rubberduck                               | CC0       |
| `sfx/hit-1.mp3`        | hit          | C `impact_punch_medium_000…_s02.wav` layered with R80 `blade_01.ogg`                      | Kenney (via untamedpixels), rubberduck   | CC0       |
| `sfx/hit-2.mp3`        | hit          | C `impact_punch_medium_002…_s02.wav` layered with R80 `blade_02.ogg`                      | Kenney (via untamedpixels), rubberduck   | CC0       |
| `sfx/hit-3.mp3`        | hit          | C `impact_punch_medium_004…_s02.wav` layered with R80 `blade_03.ogg`                      | Kenney (via untamedpixels), rubberduck   | CC0       |
| `sfx/arrow.mp3`        | arrow        | BS `Bow.wav`, then C `impact_punch_medium_001…_s02.wav` (the arrow landing)               | artisticdude, Kenney (via untamedpixels) | CC0       |
| `sfx/hurt.mp3`         | hurt         | C `impact_punch_heavy_002…_s02.wav`                                                       | Kenney (via untamedpixels)               | CC0       |
| `sfx/rescue.mp3`       | rescue       | C `Healing Spell Impact 1_s08.wav`, first 2.0 s                                           | lentikula (via untamedpixels)            | CC0       |
| `sfx/crack-1.mp3`      | crack        | IS `LedasLuzta.ogg`                                                                       | IgnasD                                   | CC0       |
| `sfx/crack-2.mp3`      | crack        | IS `LedasLuzta2.ogg`                                                                      | IgnasD                                   | CC0       |
| `sfx/chest.mp3`        | chest        | KR `metalLatch.ogg` + KR `creak3.ogg` + R80 `item_coins_02.ogg`, layered in sequence      | Kenney, rubberduck                       | CC0       |
| `sfx/found.mp3`        | found        | R80 `item_gem_01.ogg`                                                                     | rubberduck                               | CC0       |
| `sfx/build.mp3`        | build        | R00 `wood_hammer_01.ogg`, `wood_hammer_02.ogg`, `wood_hammer_01.ogg` (three hammer blows) | rubberduck                               | CC0       |
| `sfx/done.mp3`         | done         | KJ `jingles_PIZZA10.ogg`                                                                  | Kenney                                   | CC0       |
| `sfx/quest.mp3`        | quest        | KI `confirmation_004.ogg`                                                                 | Kenney                                   | CC0       |
| `sfx/upgrade.mp3`      | upgrade      | CZ `Cozy Puzzle Clear (Jingle).ogg`, first 4.9 s                                          | MintoDog                                 | CC0       |
| `sfx/storm.mp3`        | storm        | HN `theircoming_0.ogg`, first 3.3 s                                                       | StumpyStrust                             | CC0       |
| `sfx/flare.mp3`        | flare        | C `Fire Spell Impact 4_s06.wav`, first 1.2 s                                              | lentikula (via untamedpixels)            | CC0       |
| `sfx/over.mp3`         | over         | C `Fire Spell Impact 2_s06.wav`, first 2.3 s                                              | lentikula (via untamedpixels)            | CC0       |
| `sfx/ult.mp3`          | ult          | C `Ice Spell Impact 3_s06.wav`, first 1.6 s                                               | lentikula (via untamedpixels)            | CC0       |
| `sfx/win.mp3`          | win          | WS `Win sound.wav`, first 2.3 s                                                           | Listener                                 | CC0       |
| `sfx/gacha.mp3`        | gacha        | RP `battle/magic1.wav`                                                                    | artisticdude                             | CC0       |
| `sfx/rare.mp3`         | rare         | C `Healing Spell Impact 2_s08.wav`, first 1.6 s                                           | lentikula (via untamedpixels)            | CC0       |
| `sfx/legend.mp3`       | legend       | C `Healing Spell Impact 3_s08.wav` layered with KJ `jingles_PIZZA02.ogg`                  | lentikula (via untamedpixels), Kenney    | CC0       |
| `sfx/victory.mp3`      | victory      | LM `Lively Meadow Victory Fanfare.wav`, first 7.0 s, faded out                            | Matthew Pablo                            | CC BY 3.0 |
| `sfx/defeat.mp3`       | defeat       | CZ `Cozy Puzzle Failure (Jingle).ogg`, first 5.4 s                                        | MintoDog                                 | CC0       |
| `sfx/slam.mp3`         | slam         | C `Earth Spell Impact 2_s07.wav`, first 1.25 s                                            | lentikula (via untamedpixels)            | CC0       |
| `sfx/zap.mp3`          | zap          | C `Lightning Spell Impact 1_s06.wav`, first 1.8 s                                         | lentikula (via untamedpixels)            | CC0       |
| `music/town.mp3`       | town music   | SN `Snowland Loop Short.wav`, whole loop (73.41 s)                                        | Matthew Pablo                            | CC BY 3.0 |
| `music/battle.mp3`     | battle music | HO `hope_orchestral_battle_music_bpm165_0.ogg`, whole loop (69.82 s, 48 bars at 165 bpm)  | MintoDog                                 | CC0       |
| `ambient/blizzard.mp3` | wind bed     | SA `storm_arwen_2022.flac`, 40–68 s, made into a loop with a 3 s equal-power crossfade    | Tsorthan Grove                           | CC0       |
