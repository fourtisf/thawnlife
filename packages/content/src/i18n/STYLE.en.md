# English style

Rules for the English text (`en.*.ts`, and the display text in `docs/GAME_DATA.json` and
`src/city.ts` that becomes `en.data.ts`). THAWLINE speaks like a polished, top-grossing mobile
strategy game: **professional game English**, with the standard terms players already know from
other survival, 4X and hero games. Many players read English as a second language (the first market
is Indonesia), so it stays concise and clear, never flowery.

## Voice

- Concise and precise. Floating text and hints: about 6–8 words at most. Descriptions: one or two
  sentences that state the effect.
- Neutral and confident, like a game UI, not a friend: "Insufficient Stamina", not "You're out of
  energy!". No slang, no chatty asides ("stuff", "yay", "oops", "by itself"), no rhetorical questions
  ("Lost?" → "Defeated?" is fine as a heading, but never as chat).
- One term per concept, everywhere (see the word list). Do not mix "team" and "lineup", or "monster"
  and "beast".
- Commands for actions: "Collect", "Deploy", "Upgrade the Furnace to Lv. 5", "Tap to claim".
- Effects as numbers first, the standard way: "+10% troop ATK", "Building speed +15%",
  "Cooldown 30s".
- No idioms, poetry or drama in system text. Story text and flavour lines may have character, but
  stay short.
- Standard game words: Level / Lv., Upgrade, Hero, Skill, Ultimate (short: Ult), Quest, Event, Boost,
  Speedup, Gems, VIP, Top-up, Shop, Pass, Daily, Rewards, Claim, Collect, Troops, Tier, Power, ATK,
  DEF, HP, Attack, March, Rally, Scout, Gather, Garrison, Reinforce, Alliance, Arena, PvP, Rank,
  Season, Shards, Recruit, Summon, Banner, SSR / SR / R, EXP, Buff, Debuff, Stun, Cooldown, Stage,
  Boss, Formation, Lineup, Idle Rewards, Stamina.

## Capitalization

- Screen titles, tabs, section headers, labels, stat names and buttons: Title Case ("Edit Lineup",
  "Idle Rewards", "Win Rate", "Squad Power").
- Sentences (descriptions, hints, toasts, errors): sentence case, with game terms capitalized
  (Furnace, Stamina, Gems, Hero Shards, EXP Tomes, Idle Rewards, Expedition).
- ALL CAPS stays ALL CAPS.

## Keep exactly

- Every key. Only values change.
- Every `{placeholder}` (each one must still appear), every `<b>…</b>` pair, emoji, leading or
  trailing spaces and separators (`·`, `—`).
- Buttons, tags and HUD labels must not get longer than they are (they sit in tight spaces); shorter
  is better.
- Keyboard hints (`E`, `WASD`), numbers and units.

## Names that stay

THAWLINE, the Furnace (the main building), Chief (the player's title), hero names (Sera Emberveil,
…), pet names, skin names, shop product and bundle names (Welcome Pack, Daily Deal, Growth Fund,
War Chest, Monthly Card, Phoenix of the Thaw, Winter King, …), event names (Frost Pass, Frost
Festival, Hall of Chiefs, Lucky Wheel), Frost Colossus, the Frostlands, Hope (the city's mood),
survivors, alliance tags, the Chief skills BLAST and HEAT UP, Dax's ult Speed Up.

## Word list

| Do not use                              | Use                                 |
| --------------------------------------- | ----------------------------------- |
| trip, trip camp                         | Expedition, Idle Rewards            |
| loot (the idle camp), "{t} of loot"     | Idle Rewards, "{t} accumulated"     |
| energy (battle cost)                    | Stamina                             |
| XP book(s), XP                          | EXP Tome(s), EXP                    |
| storm                                   | Blizzard                            |
| monster(s)                              | Beast(s)                            |
| team (the battle heroes)                | Lineup ("Edit Lineup")              |
| team power / your power                 | Squad Power                         |
| enemy power                             | Enemy Power                         |
| win chance                              | Win Rate                            |
| knocked out                             | Defeated                            |
| Heater                                  | Heat Pylon                          |
| hospital                                | Infirmary                           |
| server (the player's world number)      | State ("State 12", "Cross-State")   |
| defenders                               | Garrison                            |
| send help, helpers                      | Reinforce, Reinforcements           |
| extra copy                              | Duplicate                           |
| outfit(s)                               | Skin(s)                             |
| album                                   | Collection                          |
| close (an alliance)                     | Disband                             |
| stop(ped) (a raid)                      | Repel(led)                          |
| heat level, Heat Lv.                    | Heat Power                          |
| heat range                              | Heat Radius                         |
| speed-up, speed up (the item or action) | Speedup (noun), Speed Up (button)   |
| not enough X                            | Insufficient X                      |
| by itself, on its own                   | automatically                       |
| refills over time                       | regenerates over time               |
| get stronger, make stronger             | upgrade, power up                   |
| level up (a hero)                       | Level Up                            |
| try again                               | Retry                               |
| money, cash                             | Gems (in game) / price (real money) |
| boss stage                              | Boss Stage                          |
| hero bits, pieces                       | Hero Shards                         |
| sign (a law), active                    | enact, in effect                    |

Simple words stay simple when they are already the standard game word (Wood, Coal, Meat, Gems,
Build, Upgrade, Collect, Claim, Steel).
