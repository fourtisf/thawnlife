# THAWLINE — Production Handoff

**Prototype version:** v0.7 (`Thawline.html`, single file, ~560 KB)
**Owner:** ALFA (Fourtis) · **Developer:** Michael · **Target:** iOS App Store + Google Play, free-to-play with in-app purchases
**Companion files:** `GAME_DATA.json` (every balance table and content list extracted from the prototype), `CLAUDE_CODE_PROMPT.md` (the build prompt), `Thawline.html` (the playable reference)

---

## 0. TL;DR

THAWLINE is a snow-survival city builder in the Whiteout Survival genre, with its own identity:

1. **Heat thaws the world.** The furnace's heat physically melts a frozen tile grid. Melting reveals trees, coal, frozen survivors, chests, a sealed hero and deep-ice treasure. Pylons push heat further. Blizzards refreeze the edges.
2. **You control the Chief directly** in the city (joystick / WASD). The Chief chops, mines, carries and feeds the furnace with a satisfying hit animation. Survivors automate this later.
3. **Frostpunk-style Laws and Hope** add city-management choices on top of the WOS meta.
4. **A story campaign** (5 frontier chapters with choices and artifacts), **ice fishing** and **treasure digging** fill the waiting time between timers.

The prototype is feature-complete as a single-player simulation of the full game. Everything social (alliances, rivals, rankings, arena, raids, rally allies, purchases) is **simulated locally** and must become real on a server.

Build the production game as: **TypeScript client (PixiJS + Capacitor) + Fastify/Prisma/PostgreSQL/Redis server + Next.js 14 admin**, server-authoritative, matching the prototype's look and feel 1:1.

---

## 1. How to run and read the prototype

- Open `Thawline.html` in Chrome (desktop or phone). It needs no server or internet: fonts are embedded and all art is drawn procedurally on canvas.
- Progress saves to `localStorage` under the key `thawline_save_v2`. **Start a new game** on the title screen resets it.
- A debug handle is exposed as `window.THAW` (state `S`, player `P`, buildings `B`, world map `WM`, plus many `open*()` screen functions). Use it to jump to any screen while studying behaviour.
- **Code map** (search the file for these `/* ===== NAME ===== */` headers):

| Section                                                                                    | What's inside                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GRID, STATE                                                                                | Tile grid constants, the global state object `S`                                                                                                                                           |
| CANVAS, SPRITES, GROUNDS                                                                   | Rendering setup and procedural sprite painters (`makeSprite`) for every building, tree, icon and character                                                                                 |
| WORLD, HEAT                                                                                | City map generation (seeded), heat sources, thaw mask, frontier melting, refreeze                                                                                                          |
| AUDIO                                                                                      | Procedural WebAudio SFX (`Snd.sfx(name)`); music is in v0.6 `Music`                                                                                                                        |
| INPUT, PLAYER, WORKERS                                                                     | Joystick/keyboard, Chief movement, gather actions (`updGather`, `impactGather`, `toolPose`), survivor AI                                                                                   |
| WORLD UPDATES, BLIZZARD, FROST COLOSSUS, SKILLS                                            | Trees/coal regrowth, blizzard cycle, city boss event, Flare/Overdrive/Hero ultimate                                                                                                        |
| SOCIAL / OFFERS, QUESTS                                                                    | Simulated alliance chat & helps, offer triggers, 43-step quest chain                                                                                                                       |
| LOOP, RENDER, EXTRA ANIMATION                                                              | Main loop (`frame0`), y-sorted world draw, lighting, particles                                                                                                                             |
| MINIMAP / HUD                                                                              | HUD updates, context button, minimap                                                                                                                                                       |
| BUILDING / RESEARCH, HEROES, BATTLE, ALLIANCE / EVENTS / PASS / VIP, SHOP / OFFERS / DAILY | All modal screens                                                                                                                                                                          |
| SAVE / LOAD                                                                                | Save format (`SKEYS` whitelist + buildings + warm-tile bitset), offline earnings                                                                                                           |
| v0.6 · WAR, TROOPS, MAIL, CHIEF                                                            | Troops, War Camp, wounded/heal, battle model `fight()`, mail, Chief level                                                                                                                  |
| v0.6 · WORLD MAP                                                                           | World map object `WM` (generation, rendering, input), marches, rival raids, march dialog                                                                                                   |
| v0.6 · PROFILE…                                                                            | Chief gear, pets, skins, achievements, rankings, mail UI, first top-up, music, extra sprites, `updWar`                                                                                     |
| v0.7 · …                                                                                   | Daily/weekly tasks, Hall of Chiefs, Frost Festival, Lucky Wheel, survivors & Hope & Laws, story & frontier & digging & artifacts, ice fishing, battle replay, AFK camp, alliance tech/shop |
| BOOT                                                                                       | Startup, save load, button wiring                                                                                                                                                          |

---

## 2. Game loops

**Moment to moment (seconds):** walk → stand next to a tree or coal rock → the Chief swings automatically (wind-up, strike, impact, recoil) → the log or coal flies into the backpack → walk into the glowing feed zone in front of the furnace → fuel goes up and resources bank → heat grows → ice melts → new things to collect.

**Session (minutes):** spend resources on building upgrades (timers, one builder), research, troop training, healing; send marches on the world map (gather, hunt beasts, raid rivals, dig, explore story sites); claim daily tasks and chests; fish while timers run; sign laws.

**Meta (days/weeks):** furnace level gates everything (building caps, heat radius, story chapters); heroes (gacha, levels, stars); Chief gear and pets; alliance tech; events (Hall of Chiefs daily theme, Frost Festival weekly shop, Colossus, Titan rallies); rankings; artifact sets; Frost Pass; VIP.

---

## 3. Systems specification

All numbers below are in `GAME_DATA.json` too. Where a value is marked _(proto)_ it was accelerated for the prototype demo and should be lengthened for production.

### 3.1 City map, furnace, heat and thaw

- City grid: tile 24 px, 104 × 78 tiles. The furnace sits at the centre.
- Furnace heat radius by level (tiles): `meta.furnaceHeatRadiusTiles`. Heat power = furnace level. **Deep ice** zones need heat power ≥ N to melt.
- Heat sources: furnace, Heat Pylons (fixed plot + player-placed pylons, radius `7.5 + 0.8*(lvl-1) + 0.8*research.pipes` tiles; a pylon needs coal in its buffer), Sera's Firestorm aura.
- Thawing spreads tile by tile from the warm frontier. Blizzards (every few minutes _(proto)_) refreeze outer tiles and increase cold. Warm tiles are stored as a bitset in the save.
- Fuel: the furnace burns 1 fuel every 8 s (×3 during Overdrive, Oren −25%, Furnace Alloys research, Hearth Watch law −15%). It auto-feeds from stored coal. If fuel hits 0 the fire goes out: heat stops, survivors get sick, Hope drops.
- Furnace HP: raiders (Ice Wraiths, wolves) attack it during blizzards; towers and the Chief defend.

### 3.2 Chief control and gathering

- Movement: virtual joystick (drag anywhere) or WASD/arrows. Speed boosted by Nika.
- Gather action: standing still within reach of a ready tree (62 px) or coal rock (72 px) starts an action. Duration 0.48 s (tree) / 0.46 s (coal), divided by `(1+0.15*axes research)*(Bram ×1.2)*(Pine Ranger skin ×1.03)`. Impact at 60% of the action: hit-stop 35 ms, screen shake, chips and splinters, the tree's spring sways, a notch deepens. A tree has 4 logs, then falls (crack, fall, bounce) and regrows from a sapling after 28 s. Coal rocks hold 16 lumps (rich: 32) and regenerate; each lump delivered is worth 2 coal.
- Backpack cap: 12 + research. Items fly to the backpack; walking into the feed zone deposits everything.
- Torch auto-attack: the Chief shoots a fire bolt at enemies within 150 px every ~0.85 s. Damage `2 + torch research + 0.6 × leader hero damage`, coloured by the leader hero.
- Skills: **Flare** (AoE stun, 7 s cooldown), **Overdrive** (furnace heat +30% for 15 s, burns coal ×3, 25 s cooldown), **Hero ultimate** (per leader hero, 18 s cooldown).

### 3.3 Survivors, Hope and Laws

- Survivors are rescued by melting their ice block. Each has a deterministic name and a **trait**: Hardy, Swift, Strong, Frugal, Cheerful (see `survivors.traits`). Each has a **job** (wood or coal) that the player can switch in CITY → SURVIVORS.
- Beds: `4 + 4 × shelter level (+2 Communal Tents law)`. Survivors without a bed idle.
- Food: 1 meat per survivor every 45 s (Frugal ½, Thin Soup ×0.7). No meat means hunger: slower and unhappy.
- Sickness: every 8 s, a cold survivor has a 22% chance to fall sick (Hardy ×0.35, Thin Soup ×1.2, Field Medicine research). The sick walk to the Infirmary and recover.
- **Hope** (0–100, starts 62): it drifts 0.35/s toward a target computed from laws, Cheerful survivors, fuel, food, sickness, storms and overcrowding (exact formula in `survivors.hope`). Production multiplier = `0.8 + 0.4 × Hope/100`. Hope is shown on the Chief card (♥).
- **Laws** (CITY → LAWS): 8 permanent laws. Two pairs exclude each other. One new law every 3 minutes _(proto; production: 12–24 h)_. Effects are listed in `laws`.

### 3.4 Buildings

- Plots and unlock quests: `buildings.plots` (dx/dy relative to the furnace). The first build pays the base cost by walking into the plot. Upgrades go through the building's panel (context button **E** when nearby).
- Costs and times per level: `buildings.others[kind].upgrades` and `buildings.furnace.levels`. Max level = furnace level (furnace max 15). Builders: 1 (+1 at VIP3, +1 with the Second Builder pack).
- Kinds: Furnace, Sawmill (wood/min), Hunter's Lodge (meat/min), Coal Drill (coal/min), Shelter (beds), Watchtower ×2 (shoots beasts, +5% city defense per level), Research Lab, Infirmary (sick survivors and wounded capacity), **War Camp** (troops), **Ice Fishing Hut** (pre-built, upgradeable), Heat Pylons.
- Production per minute is multiplied by `prodMul()` = Monthly Card ×1.5 · VIP · Steam Saws research · laws · Hope · Lighthouse artifact set · story choice · alliance Shared Hearth.
- Speed-ups: free under 1 min (3 min at VIP2). Gems = `ceil(remainingSeconds/20)`. Items: 5 min and 1 h speed-ups. Alliance help cuts 5% of the total (+2% per Mutual Aid level, minimum 10 s).
- Offline earnings: production accrues while away (50% efficiency, 100% at VIP5, capped).

### 3.5 Research

Nine techs in three branches (Economy, Survival, Defense). Costs, times and effects are in `research`. One research at a time.

### 3.6 Heroes and gacha

- Seven heroes (`heroes`): SSR Sera and Kaia, SR Bram, Nika and Lyra, R Oren and Dax. Each has a passive "leader" bonus, a combat element and an ultimate.
- The **leader hero** (Heroes → SET AS LEADER) gives its passive to the city and the Chief, and its ultimate to the HERO skill button. **Heroes do not walk on the city map** (ALFA explicitly rejected a following bodyguard).
- Gacha: SSR 5% (70% of SSR pulls give the banner hero), SR 35%, R 60%. Pity 50. 100 gems ×1, 900 ×10. A duplicate gives +10 shards. Stars need `[10,20,40,80]` shards. Levels cost `8 × lvl` tomes. Banner rotates every 15 min _(proto; production: 7 days)_. **Odds must be shown in the UI (store requirement)**: the Rates & rules box on the RECRUIT tab shows them under the recruit buttons.
- Heroes screen (`hud/screens/heroes.ts`) has two tabs. **RECRUIT** is the gacha page: the limited banner hero, a CSS gift box on a lit stage, ×1 / ×10 buttons (×10 shows its saving, `tenPullSaving`), the gem wallet, a pity bar that ends in a gift with the banner hero (`pullsToBanner`), and **Rates & rules**: each rarity with every hero's own chance (`heroOdds` / `oddsRows` in army-model) plus the banner, pity, duplicate and first-recruit rules. **MY HEROES** is the roster with the detail card (level, power, shards). Tapping a locked hero switches to RECRUIT, scrolls to the gacha and shows "Want X?" with that hero's odds (the Day-7 gift button for the sign-in hero). A recruit opens with the gift box shaking and bursting open in the colour of the best rarity (`bestRarity`); a tap skips it. New players (fewer than 3 heroes) land on RECRUIT.
- Team of up to 3 heroes for Expedition and Arena.

### 3.7 Troops and the War Camp

- Three types with a counter triangle: **Shieldwall > Lancers > Crossbows > Shieldwall**. Four tiers (Recruit, Veteran, Elite, Warden) unlocked at War Camp Lv 1/3/6/9. Stats, costs and training time are in `troops.tiers`.
- One training queue. Batch size `40 + 20 × camp level`. Training time formula is in `troops.rules`.
- Wounded troops go to the Infirmary (capacity `300 + 150 × infirmary level`; overflow dies). Healing costs 40% of the wood and meat training cost and 0.25 s per troop.
- New players start with 60 Shieldwall, 40 Lancers and 40 Crossbows so the world map is usable immediately.
- Troop power counts toward Chief Power.

### 3.8 Battle model (must be deterministic and server-side)

See `battleModel`. Summary:

- Per side and per type: `A = Σ n·atk`, `H = Σ n·hp`.
- Damage dealt = `Σ_k A_k × (1 + 0.35 × enemyShare(beats(k)) − 0.25 × enemyShare(beatenBy(k))) × atkBonus`.
- Time to kill = `enemyH × enemyHpBonus / damage`. The side with the lower time wins.
- The winner loses `min(0.85, 0.5 × tWin/tLose)`. The loser loses 75% (attacker) or 100% (defender).
- Bonuses: Chief gear, pets (Ember Hound), leader hero (`rarityMult × 0.05 × heroMul`), Ember Lord skin, Warcry, artifact sets, alliance Iron Discipline, watchtowers when defending.
- Every battle produces a **report** (mail) and a **replay** record `{k, bt, m, lm, e, le, win, h}` (troop counts by type, losses, beast type, hero). The client animates the replay (5 s: formations, projectiles, the hero's ultimate card, VICTORY/DEFEAT).

### 3.9 World map

- One world map per **State** (server shard). Size 2600 × 1900 map units. Your city sits in the centre in the prototype. In production, each player has a city tile on the shared state map.
- Objects (prototype generation is in `WM.gen`):
  - **Resource nodes** (wood, coal, meat, alloy; Lv 1–5, amounts in `world.nodes`).
  - **Beast camps** (wolf, bear, raider; Lv 1–10; the composition favours one type, so the counter is shown as a tip).
  - **Rival cities** (become real players).
  - **Ice Titan** (rally boss).
  - **Snow mounds** (dig).
  - **Frontier sites** (story chapters).
- Marches: pick troops (sliders, Quick Select favours the counter type) and a lead hero, then travel time = distance / march speed. States: rally (15 s) → out → work (gathering/digging) → back. Recall returns early with partial loot. Slots: 2 (+1 at VIP3).
- Gathering: load = Σ troops × tier load (alloy = load/20). Rate is in `world.gatherRate`.
- PvP raid: scout first (30 meat) to see the army. A win plunders up to 35% of the target's lootable resources, capped by carry load. Shielded cities can't be attacked.
- Incoming raids: a 45 s warning (banner, red march line, WORLD badge), resolved against home troops + watchtowers. A loss costs 15% of wood/coal/meat. **Peace Shield** (2 h) blocks raids: 120 gems or 300 alliance coins.
- Ice Titan rally: requires an alliance. Allies join during the 15 s rally. Damage tiers give rewards. Killing it levels it up.

### 3.10 Chief progression

- **Chief level**: XP per level is in `chief.xpPerLevel`. XP comes from chopping, mining, feeding, rescues, kills, research, chests, expedition and arena wins, building levels, quests and troop training. Level-ups give gems and alloy. Lv 5 unlocks the Frost Owl.
- **Chief gear**: 6 slots (Hood, Coat, Gauntlets, Torch Charm, Boots, Belt). Levels 0–40. Quality Common → Uncommon → Rare → Epic → Legendary every 8 levels; ascending costs gems. Costs per level are in `chief.gearCostByLevel` (alloy + coal + gems at ascension). Each level is +0.5% of the slot's stat and +60 power.
- **Pets** (stay home, never follow on the map): Snow Fox (gather speed; skill Forage), Frost Owl (march speed; skill Tailwind = all marches arrive instantly), Ember Hound (troop attack; skill Warcry = +20% next battle). Feed with pet food, max level 30.
- **Skins** (Chief outfits recolour the in-city Chief and the portrait): Frost Warden (default), Pine Ranger (480 gems, +3% chop), Aurora Seer (880 gems or 600 festival tokens, +5% march speed), Ember Lord (first top-up exclusive, +5% troop attack).
- **Hero outfits** (M10): one alternate costume per hero, bought with gems on the hero card or in the shop, shown in every portrait and in battle; worn, +8% Hero Power. `ARMY.heroSkins`, routes `/heroskins/buy` and `/heroskins/wear`.
- **Profile** (tap the Chief card) has tabs: CHIEF (name, level, power breakdown, settings), GEAR, PETS, SKINS, STORY, CODEX, ACHIEVEMENTS.

### 3.11 Retention features

- **Quests**: a 43-step guided chain with arrow targeting (`quests`).
- **Daily tasks**: 11 tasks with activity points, chests at 20/40/60/80/100, weekly chests at 100/250/400/550 points (`dailyTasks`, `dailyChests`, `weeklyChests`). Reset at local midnight in the prototype; **use server reset (00:00 UTC) in production**.
- **Daily sign-in**: 7 days, day 7 = SSR hero Sera.
- **Achievements**: 14 lines × 3 tiers.
- **Frost Pass**: 20 tiers, free + premium tracks, XP from activity.
- **AFK Expedition camp**: fills for up to 8 h at a per-stage hourly rate (`afkCamp`). Collect in BATTLE.
- **Expedition stages**: team power vs `220 × 1.2^(stage−1)`, 1 energy each. Squad Power equal to or above the stage's power always wins; below it the Win Rate is `1 − (1 − team/enemy) × 4` (at least 4%), so 10% weaker wins 60% of the time (`winChance`, also the arena). BATTLE opens a prep sheet first: the stage's beasts and the troops that beat each, the heroes and the troop type each leads (saved with the team, `/heroes/team` `troops`), up to +15% power for countering every beast. In the fight each hero and their troops have a skill (tap or AUTO); skills replay the decided fight faster and never change its result.
- The prep sheet shows every squad as a living scene (`canvas[data-squad]`, `render/painters/squad-scene.ts`, value from `squadKey`): the whole beast with its pack (wolves, wisps, ice golems) facing left, the hero with the troops they lead (type, tier, up to 5 soldiers and a banner) facing right, breathing, with the leader striking every few seconds (slash, shot, bite, shard, slam) on the portraits' shared clock. Under each: DAMAGE, HP and ARMY / PACK (`squadNums`): a squad's power is its share of its side (heroes by hero power with the counter bonus, beasts by weight: titan 2, wraith 1.25, wolf 1), damage is `0.8 ×` and HP `4 ×` that power, and the fight's damage numbers count down the same HP (`FightView.share`). Packs of the same beast kind show as one enemy card (`LineupBeast.n` packs, damage, HP and pack added up), so stage 1's three wolf packs are one Frost Wolf ×9. Two heroes leading the same troop type share its soldiers (`splitTroops`). Each slot also lists the hero's skill and the troops' skill.
- **Arena**: async PvP vs simulated opponents (becomes real).

### 3.12 Events

- **Hall of Chiefs** (daily): the theme rotates across City Builder, War Drills, Beast Hunt, Provider and Hero Day. Points come from the day's activity deltas, with 5 milestone rewards and a daily leaderboard.
- **Frost Festival** (weekly): a shop that sells for festival tokens (earned from chests, fishing, digging, wheel and story). Stock resets on Monday.
- **Lucky Wheel**: 1 free spin per day, then 50 gems. Weighted prizes, jackpot 500 gems.
- **Frost Colossus**: a city-map boss with alliance damage leaderboard tiers.
- **Blizzard**: a recurring storm with refreeze, cold, raiders and "Survive" quests.
- **Limited hero banner**.
- **State vs State**: planned for production (needs real servers); shown as "coming".

### 3.13 Story, frontier sites and artifacts

- Five chapters (`story`): The Silent Lighthouse → The Iron Orchard → Whispers Under the Ice → The Observatory → Heart of the Winter Engine. Each needs a furnace level and the previous chapter.
- Exploring sends 10 scouts. On arrival, a scene opens with a painted header, narration and **two choices**. Choices give immediate rewards or permanent buffs. Each chapter grants one artifact.
- **Artifacts**: 4 sets × 3 (`artifacts`, `artifactSources`). A complete set gives a permanent bonus: +5% production, +10% gathering, +5% troop attack, or +5% march speed and troop health. Duplicates convert to 20 festival tokens.

### 3.14 Ice fishing

- The Ice Fishing Hut (in town, pre-built) or Events → Ice Fishing opens the minigame.
- Flow: cast (1 bait) → wait 1.4–3.8 s → bite (the "!" window is 0.95 s) → hook → reel bar (hold to push the green zone right; it drifts left when released; keep the fish inside to fill progress) → catch card.
- Five species from Common to Legendary (Golden Koi). Rewards include meat, pet food, tokens, alloy and gems; Rare+ catches have an 18% artifact chance. Bait regenerates (max `8 + 2 × hut level`, +1 every 120 s) or costs 30 gems for 5.

### 3.15 Alliance

- Join from a list (prototype: 3 simulated alliances). Tabs: CHAT, MEMBERS, HELP & GIFTS, TECH, SHOP.
- Help requests on timers; members help automatically _(proto)_.
- Gifts arrive when members buy packs.
- **Tech**: 4 techs × 5 levels, progressed by donations (members also donate).
- **Shop**: buy with alliance coins (help +10, donate +15, rally +30).
- Rallies: Ice Titan on the world map, Frost Colossus in the city.

### 3.16 Mail, reports and replays

Categories: Reports, System, Alliance. Attachments can be claimed one at a time or with "Read all & claim". Reports carry an optional replay (▶ WATCH REPLAY). Story mails link to their chapter.

### 3.17 Shop and monetization

- **Packs** (prototype prices in IDR, see `economy.shopPacksIDR`): Chief's Welcome Pack (one-time), Monthly Card (+300 gems, production ×1.5), Frost Pass Premium, Second Builder (permanent), Speed-up Bundle, Hero Growth, gem tiers 160/980/4000, Coal Crate.
- **First top-up gift**: any purchase unlocks Ember Lord + Ember Hound + 500 gems + 80 alloy + 2 × 1 h speed-ups + 20 pet food.
- **Triggered offers** (`economy.offers`): out of coal, builder busy, no gems, and others, each with a countdown.
- **VIP**: thresholds `[0,100,300,700,1500,3000,6000]` points; 1 point per US cent of the reference price (USD, cheapest $3.99). Perks are in `economy.vipPerks`.
- Gem sinks: speed-ups, gacha, Peace Shield, bait, pet adoption, skins, wheel spins, gear ascension.
- **All purchases in production go through Apple and Google IAP.** Grant items only after server-side receipt validation (idempotent by transaction ID).

### 3.18 Audio

- SFX are procedural WebAudio (chop, mine, whoosh, creak, timber, coin, win, hurt, build, ult, flare, …).
- Music is procedural (D-minor progression i–VI–III–VII with pad, bass, pentatonic plucks and bells). It gets tenser during storms, raids and battles. Toggles live in Profile → Settings.
- Production may keep the procedural audio or replace it with recorded assets. Keep the same triggers.

### 3.19 UI and art direction

- Visual style: soft, rounded, readable mobile-game 2D. Deep-navy glass panels (`rgba(16,36,56,.86)` → `rgba(7,16,28,.82)`, 1 px ice-blue border), ember-orange primary buttons, ice-blue secondary buttons. Fonts: **Inter** (UI) and **Cinzel** (titles), embedded.
- **Never** use black-and-gold schemes or white/light backgrounds (ALFA's standing preference).
- HUD layout:
  - Top-left: Chief card (avatar, VIP, power, furnace level and temperature, fuel bar, Hope) with the quest card under it.
  - Top-centre: storm timer and event chips.
  - Top-right: resource pills.
  - Right column: EVENTS, PASS, SHOP, DAILY, 1ST TOP-UP, then the town zoom + / − (hidden under 520 px tall).
  - Bottom-centre nav: CITY, HEROES, TROOPS, **WORLD** (raised globe), BATTLE, ALLIANCE, MAIL.
  - Above the nav: the building context button, HP bar and backpack.
  - Bottom-right: skills (Hero, Overdrive, Flare). Bottom-left: minimap.
- Responsive rules: **phone portrait** (≤600 px wide, portrait) uses a dedicated layout (full-width nav bar, quest card bottom-left, skills bottom-right). **Everything else** uses one layout scaled by `--ui = clamp(min(w/1280, h/820), 0.75, 1)`. Under 980 px wide, the nav moves left and the minimap hides. Modals are glass sheets, max 92 vh, scrollable.
- **Game language**: every screen speaks professional mobile-strategy game English and Indonesian, with one standard term per concept (Expedition, Idle Rewards, Stamina, EXP Tomes, Blizzard, Beasts, Lineup, Squad Power, Win Rate, Heat Pylon, Infirmary, State, Garrison, Reinforce, Duplicate, Skin, Collection, Disband). The rules and word lists are `packages/content/src/i18n/STYLE.en.md` and `GLOSSARY.id.md` (Indonesian uses formal "Anda" and always "Hero"); follow them for every new string.
- **Expedition screen** (`hud/screens/battle.ts`, `.xb` / `.xl` / `.xi`): a stage card (your lead squad against the stage's strongest beast, both animated `data-squad` scenes with a VS badge, the stage number and BOSS tag, the Win Rate, a Squad Power vs Enemy Power bar, the Victory Rewards from `stageRewards` and BATTLE with Stamina and a live "+1 in" countdown from `staminaNextSec`), then the lineup cards (portrait, stars, level, the troops each leads, COUNTER), then the Idle Rewards chest with its loot and COLLECT.
- **Town wall** (`packages/shared/src/city/wall.ts`, drawn by `apps/game/src/render/world/wall.ts`): the building `palisade` is shown to players as **Town Gate** (ID: **Gerbang Kota**); the id, sprite and code keep `palisade`. Once the Palisade is built, a ring of sharpened logs (`TOWN_WALL`, a superellipse round the Furnace) encloses every plot. The Palisade's plot is its main gate on the front side; three side gates (E, W, N) have torch posts; level 3 adds a stone footing, 5 watchtowers (kept clear of gates and buildings), 9 roofed towers. Cosmetic only: logs in front of the Chief turn see-through. The gate stands in the snow, so the Palisade never freezes and needs no warm ground (`neverFreezes` / `needsWarmLand`, client and server). `layOutTown` keeps coal, ice, chests, dens and rocks off the wall's line and dens off the gate (state indexes unchanged). The minimap draws the ring.
- Building palettes: houses use painted boards (falu red sawmills, green hunter lodges, teal workshop, ochre storehouse, navy barracks, lavender wagon yard, sky-blue Lantern Hall, coral pet lodge, turquoise fishing hut) with white corner boards (`HouseOpts.trimCol`), so the town is not all brown logs.
- Training Ground: the `yard` sprite (painters/town.ts) is a stone-rimmed sand arena with an armoury, banner pole, bunting, archery target and braziers; `render/world/yard.ts` draws the live scene over it off the frame clock: a spearman drilling on a rocking straw dummy, crossbowmen (a second from level 5) whose bolts stick in the target, straw chips, brazier fire and night lights. Prop positions live in `YARD` and must match the painter. Frozen yards show a still, snowy dummy and no fire.
- War Camp: the `camp` sprite (painters/town.ts) is a stake palisade with a barred gate under a painted crest, two striped pavilions with lamp-lit doorways, a spear rack, a war drum and a stone-ringed fire pit with spit forks; `render/world/camp.ts` draws the live scene off the frame clock: the campfire and a turning roast, gate torches, the war standard and tent pennants in the wind, two strings of paper lanterns, doorway and ground glow, soldiers warming at the fire (a second from Lv.3, laughing now and then), a gate guard from Lv.5 (troop kit by `yardTier`), embers, smoke and night lights (`campLights`). Spots live in `CAMP` and must match the painter. Frozen camps show a snowed-over fire, an empty spit, unlit lanterns and nobody about. `troopFigure` (yard.ts) draws the soldiers of both scenes.
- Building actions: `buildingAct` / `buildingActNow` (hud/model.ts) give a building's own action besides UPGRADE: War Camp, Training Ground and Barracks RECRUIT (troop screen), Medic Tent HEAL (troop screen, scrolled to the hospital), Hero Hall HEROES, Lab RESEARCH, fishing hut FISH. It shows as a green button beside the floating UPGRADE pill (`#ctxAct`, key R; stacked under it on portrait phones) and as the panel button (`runBuildingAct` in screens/city.ts). Army buildings must be built first.
- Frost Colossus: switched off (`CITY.colossus.enabled = false`, the owner did not want it). `updColossus` never arms or starts a fight, `colossusIn` is null, the Events list drops its row, and main quest 23 asks for Expedition stage 6 instead of Colossus damage. The server still keeps a schedule; the client ignores it. The rules, art and server routes stay; set `enabled: true` to bring it back (its tests switch it on themselves). Its stand is dx -580, dy -250 on open snow, clear of every building.
- Player view settings (`apps/game/src/core/view-scale.ts`, kept per device): the **town zoom** (in to 1.8× the screen-fit zoom, out until the whole town fits: the view is at most `WORLD_FIT` = 1.8× the town across; past the town's edge the frozen ground is mirrored under a thickening whiteout) follows a two-finger pinch, the mouse wheel (or a trackpad pinch), the + / − keys and the + / − buttons, and is saved as `thawline.zoom`. **HUD size** (Profile → Settings: Tiny 0.8, Small 0.9, Normal 1, Big 1.12) sets `--ui-pick`, which the CSS turns into `--ui`; screens under 520 px tall cap it at 1. Portrait phones scale their HUD blocks with CSS `zoom`, everything else with the `--ui` transforms.
- Juice that must survive the port: the hit-stop and shake on impacts, flying resource icons into HUD pills, building pop-in, tree spring sway and fall, snow particles, aurora, dynamic lighting at night, thaw edge glow, the march lines on the world map, and replay animation.

---

## 4. What is simulated in the prototype (must become real)

| Prototype                                          | Production                                                                        |
| -------------------------------------------------- | --------------------------------------------------------------------------------- |
| `localStorage` save                                | Server accounts and state (PostgreSQL), client cache only                         |
| All timers on the client clock                     | Server timestamps; the client only displays them                                  |
| `Math.random()` battles and loot                   | Server RNG, seeded and logged                                                     |
| 3 fake alliances, scripted chat, auto-helps, gifts | Real alliances, WebSocket chat, real helps and gifts                              |
| 11 rival cities, raids every 7–12 min              | Real players on the state map; real attacks; optional NPC raiders for new players |
| Rankings from generated names                      | Real leaderboards (Redis sorted sets)                                             |
| Arena opponents                                    | Async PvP vs real defense snapshots                                               |
| Titan rally allies                                 | Real alliance members joining a rally                                             |
| Shop "purchases"                                   | Apple/Google IAP with receipt validation                                          |
| Accelerated timers _(proto)_                       | Production pacing: see §7                                                         |

---

## 5. Production architecture

### 5.1 Repository (pnpm + Turborepo monorepo)

```
thawline/
  apps/
    game/      # Vite + TypeScript + PixiJS v8 client, wrapped with Capacitor 6 for iOS/Android (also a web build)
    server/    # Fastify + Prisma + PostgreSQL + Redis + BullMQ + @fastify/websocket
    admin/     # Next.js 14 (App Router) live-ops dashboard
  packages/
    shared/    # types, formulas, battle sim, march math, reward tables: the SAME code runs on client and server
    content/   # GAME_DATA.json → typed config, story text, i18n strings (EN first, ID next)
  infra/       # nginx confs, PM2 ecosystem, docker-compose for local Postgres/Redis, backup scripts
  docs/        # this handoff, API reference, balancing notes
```

This matches Michael's stack: Next.js 14 · Fastify · Prisma · PostgreSQL · Redis on the Hostinger VPS with PM2 + Nginx.

### 5.2 Client (`apps/game`)

- **PixiJS v8** for rendering (WebGL with a Canvas fallback). Port each procedural painter from the prototype (`makeSprite(...)` blocks) into a **sprite factory** that draws to canvases at boot and uploads them as textures. This keeps the exact look with zero art assets; artist sprites can replace them later.
- Layers: ground (frozen/thawed blend via a mask render texture), y-sorted world objects, particles, lighting (a darkness render texture with erase-blend lights plus additive glows), weather, HUD (DOM overlay or Pixi UI; the DOM is fine and lets you reuse the prototype CSS).
- Game logic in plain TS modules (ECS-light). Fixed 60 Hz update. Port these first: `updGather`, `toolPose`, the heat/thaw grid, worker AI, the blizzard and the camera.
- **Capacitor 6**: portrait on phones (landscape allowed on tablets), safe areas, Haptics on impacts, `@capacitor/push-notifications` (FCM/APNs), `@capacitor/app` (pause/resume → resync), IAP via **RevenueCat** (`@revenuecat/purchases-capacitor`) or `cordova-plugin-purchase`.
- Performance budget: 60 fps on a mid-range Android (Snapdragon 6-series), DPR capped at 2, half-resolution lighting, pooled particles, culling. Every animation loop is capped at 60 fps (90–144 Hz screens included), and on Auto graphics the game lightens itself while the page shows under 42 fps: blur behind panels off, then resolution down to 1, then the Low tier's painting (`render/adaptive.ts`, QA_DEVICE.md).
- Networking: REST for actions, WebSocket for pushes. **Optimistic UI**: show instantly, roll back if the server rejects.

### 5.3 Server (`apps/server`)

- **Authority:** the server owns resources, timers, troops, marches, battles, loot, gacha, purchases and rankings. The client sends **intents**.
- **Lazy simulation:** store `lastTick` per city. On each request, advance production, fuel, Hope and finished timers up to `now`. No per-second server loops per player.
- **Hand gathering** (chop/mine/feed is client-side and fast): the client batches harvest reports (for example every 10 s or on deposit). The server validates against plausibility caps (actions per minute from action duration, carry cap, available trees/coal in thawed tiles, heat state) and clamps.
- **Jobs (BullMQ on Redis):** march arrival and resolution at `arriveAt`, rally launch, raid resolution, push notifications for finished timers, daily/weekly resets, event rotation, titan respawn, festival stock reset.
- **Realtime (WebSocket):** `city.updated`, `timer.done`, `march.updated`, `raid.incoming`, `report.new`, `mail.new`, `alliance.chat`, `alliance.help`, `rally.updated`, `event.updated`.
- **States:** each state is a world-map shard (target 1,500–3,000 players). Open a new state when the current one fills. The world map tiles and objects live in PostgreSQL with a Redis cache, and are viewport-queried by bounding box.
- **Security:** JWT (short-lived) plus refresh tokens. Rate limits per route. Idempotency keys on all purchase and claim endpoints. Audit log for currency changes.

### 5.4 Data model (Prisma outline)

```
Player(id, deviceId, appleSub?, googleSub?, name, createdAt, stateId, vipPts, gems, lastSeenAt, banned)
City(playerId PK, x, y, furnaceLvl, fuel, hope, warmBits Bytes, wood, coal, meat, alloy, petFood, tokens, allianceCoins, bait, lastTickAt, shieldUntil)
Building(id, cityId, kind, slot, lvl, built, buildEndsAt?, buildToLvl?)
Survivor(id, cityId, idx, name, trait, job, sickUntil?)
Law(cityId, lawId, signedAt)            ResearchLevel(cityId, techId, lvl)   ResearchQueue(cityId, techId, toLvl, endsAt)
Troops(cityId, type, tier, count, wounded)   TrainQueue(cityId, type, tier, n, endsAt)   HealQueue(cityId, json, endsAt)
Hero(id, playerId, heroId, lvl, stars, shards)   PlayerMeta(playerId, leaderHeroId, team Json, pity, tomes, sp5, sp60)
Gear(playerId, slot, lvl)   Pet(playerId, petId, lvl, skillReadyAt)   Skin(playerId, skinId)   Artifact(playerId, artId)
March(id, playerId, kind, targetType, targetId, troops Json, heroId?, startAt, arriveAt, workEndAt?, returnAt?, state, loot Json?)
WorldObject(id, stateId, kind, x, y, lvl, data Json, respawnAt?)    Report(id, playerId, kind, title, body Json, replay Json, createdAt)
Mail(id, playerId, cat, title, body, attachments Json?, readAt?, claimedAt?, expiresAt)
Alliance(id, stateId, tag, name, lvl, desc, lang)   AllianceMember(allianceId, playerId, rank)   AllianceTech(allianceId, techId, lvl, progress)
ChatMessage(id, allianceId, playerId, text, createdAt)   HelpRequest(id, playerId, timerRef, helpsGiven, max)
Rally(id, allianceId, leaderId, targetId, gatherEndsAt, members Json)
DailyTasks(playerId, day, base Json, done Json, points, chests Json, week, weekPoints, weekChests Json)
EventProgress(playerId, eventKey, period, points, claimed Json)   Achievement(playerId, achId, tier)   QuestProgress(playerId, idx, base)
StoryProgress(playerId, chapter, choice, doneAt)   FishCatch(playerId, fishId, count)
Purchase(id, playerId, store, productId, transactionId UNIQUE, amountMicros, currency, grantedAt, raw Json)
LeaderboardSnapshot(stateId, board, period, data Json)
```

### 5.5 API surface (REST, all POST unless noted)

`/auth/guest` · `/auth/apple` · `/auth/google` · `/auth/refresh` · `GET /me/sync` (the full city state after a lazy tick) · `/city/harvest` (batched gathering) · `/city/feed` · `/build/start` · `/build/speedup` · `/research/start` · `/troops/train` · `/troops/heal` · `/laws/sign` · `/survivors/job` · `/heroes/recruit` · `/heroes/levelup` · `/heroes/starup` · `/heroes/leader` · `/gear/upgrade` · `/pets/feed` · `/pets/skill` · `/skins/buy` · `/skins/wear` · `GET /world/view?x&y&w&h` · `/march/send` · `/march/recall` · `/scout` · `/shield/activate` · `/rally/start` · `/rally/join` · `/fishing/cast` (server rolls the fish) · `/fishing/resolve` (with client reel result; server caps rarity by roll) · `/story/explore` · `/story/choose` · `/tasks/claim` · `/tasks/chest` · `/signin/claim` · `/achievements/claim` · `/events/:key/claim` · `/festival/buy` · `/wheel/spin` · `/afk/collect` · `/expedition/battle` · `/arena/battle` · `/mail/list` (GET) · `/mail/claim` · `/alliance/*` (create, join, leave, help, donate, shop, chat via WS) · `/iap/validate` (or a RevenueCat webhook) · `/account/delete`

### 5.6 Live-ops admin (`apps/admin`, Next.js 14)

Player lookup, edit and compensate; ban; broadcast mail with attachments; event schedule (Hall of Chiefs themes, festival stock, banners, wheel table); offer configuration; product catalog; state management (open a new state); KPI dashboard (DAU, retention D1/D7/D30, ARPDAU, conversion, top spenders, funnel through the quest chain).

### 5.7 Analytics

Track at least: `install`, `tutorial_step`, `quest_complete(idx)`, `building_upgrade(kind,lvl)`, `furnace_level`, `gather_session_length`, `march_send(kind)`, `battle(kind,win)`, `gacha_pull(n)`, `iap_view(product)`, `iap_purchase(product,price)`, `offer_shown/accepted(id)`, `daily_chest(i)`, `fishing_catch(rarity)`, `law_signed(id)`, `story_choice(ch,choice)`, `alliance_join`, `session_start/end`. Self-hosted PostHog on the VPS or Firebase Analytics.

### 5.8 Hosting (Hostinger VPS)

- Nginx: `play.<domain>` (static web build and prototype demo), `api.<domain>` (reverse proxy to Fastify on :4000, WebSocket upgrade), `admin.<domain>` (Next.js on :3000, behind basic auth or SSO). TLS via certbot.
- PM2 ecosystem: `thawline-api` (cluster ×N), `thawline-worker` (BullMQ), `thawline-admin`.
- PostgreSQL 16 and Redis 7 on the VPS (or managed). Nightly `pg_dump` to off-box storage.
- Environment variables are in `.env.example` (DB, Redis, JWT secrets, Apple/Google keys, RevenueCat webhook secret, FCM key).

---

## 6. Store compliance checklist

- **Apple 3.1.1 / Google Play Payments:** digital goods only via IAP.
- **Gacha odds disclosure** before purchase (shown under the recruit buttons; keep it).
- **Account deletion** inside the app (Apple 5.1.1(v)); Sign in with Apple is required if Google sign-in is offered on iOS.
- Privacy policy URL, App Privacy labels / Play Data safety form, age rating questionnaire (simulated gambling: the Lucky Wheel uses earned currency or gems; review the rating impact).
- Indonesia: PSE registration with Kominfo for an app serving Indonesian users; local currency pricing.
- Push permission prompt only after the tutorial; respect quiet hours.

---

## 7. Production pacing (replace the prototype's demo speeds)

| Item                 | Prototype         | Production starting point                               |
| -------------------- | ----------------- | ------------------------------------------------------- |
| Hero banner rotation | 15 min            | 7 days                                                  |
| Law cooldown         | 3 min             | 12 h (first law instant)                                |
| NPC raids            | every 7–12 min    | none for new players (protection 3 days), then real PvP |
| Blizzard cycle       | ~3.5 min          | 20–40 min, warn 60 s                                    |
| Building times       | `10*(L+1)^1.6` s  | keep for L1–5, then ×3–×10 curve to hours/days by L15   |
| Troop training       | 1.2–4 s per troop | 6–40 s per troop                                        |
| Titan respawn        | instant re-level  | daily window, 3 rallies per day                         |
| Bait regen           | 2 min             | 10 min                                                  |
| AFK camp             | 8 h max           | 12 h max (VIP extends)                                  |

Re-tune the economy with the analytics funnel during soft launch.

---

## 8. Milestones and acceptance criteria

- **M0 Setup and demo (1–2 days):** monorepo, CI, lint and test, local docker-compose. Deploy `Thawline.html` as-is to `play.<domain>` so ALFA can share a playtest link.
- **M1 City client (single-player parity):** the PixiJS port of the city (grid, heat/thaw, furnace and fuel, Chief control and gather animation, trees and coal, survivors with traits/jobs/sickness/food, Hope, laws, buildings with timers, blizzard and raiders, skills, quests, HUD and responsive layout, audio). **Pass:** side-by-side with the prototype, the same feel and visuals on Android and iOS at 60 fps.
- **M2 Server foundation:** auth (guest + Apple + Google), sync, lazy tick, server timers, harvest validation, mail, daily tasks, sign-in, achievements, offline earnings. **Pass:** reinstall + login restores the city; clock tampering has no effect.
- **M3 Heroes and army:** gacha with server RNG and odds UI, levels/stars/leader, troops/training/healing, expedition, AFK, gear, pets, skins, Chief level.
- **M4 World map:** state shards, world objects, marches, gather, beasts, digs, frontier story chapters and artifacts, reports and replays, fishing (server-rolled).
- **M5 Alliance:** create/join, WebSocket chat, helps, gifts, tech, shop, Titan rally, Colossus.
- **M6 PvP and rankings:** real cities on the state map, scout, raids, Peace Shield, newbie protection, leaderboards, async arena.
- **M7 Monetization and live ops:** IAP (all packs, first top-up, monthly card, pass), VIP, offers, Hall of Chiefs, festival, wheel, admin dashboard, push, analytics.
- **M8 Launch prep:** performance pass, EN + ID localization, store assets, compliance, soft launch in 1–2 countries.

---

## 9. Known prototype shortcuts (do not copy)

- A single global `S` object and string-built HTML: refactor into typed modules and components.
- Patches layered across versions (v0.4 → v0.7), for example `drawImage` guarded globally for zero-size canvases and a frame-loop try/catch. Fix the root causes in the port.
- Rival, alliance and ranking data are deterministic from the save seed. Replace them with server data.
- The balance has been played through roughly the first hours only. The late game (furnace 10–15, tier 4 troops, gear 40) needs a balancing pass.
