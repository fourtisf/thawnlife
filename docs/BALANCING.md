# Balancing guide

Every number the game uses lives in `packages/content`. Game code in `packages/shared`, the
server and the client reads it from there, so retuning never means hunting through logic. The
unit tests in `packages/shared/test` run the prototype's own functions (from
`docs/Thawline.html`) in a VM and compare. A change that drifts from the prototype fails a test,
unless the change is meant: then update the test along with it and note why below.

## Where the numbers live

| Source                                                    | What                                                                                                                                             | How to change                                                                                                                        |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `docs/GAME_DATA.json` → `packages/content/src/generated/` | Tables: buildings, research, heroes, troop tiers, Chief XP curve, gear costs, pets, skins, laws, achievements, tasks, quests, AFK camp, economy. | Edit the JSON, run `pnpm --filter @thawline/content gen` (it validates against `schema.ts`), commit both. CI fails if they disagree. |
| `packages/content/src/city.ts` (`CITY`)                   | City-map constants: gathering, furnace, pylons, heat/thaw, production, Hope, survivors, storms, chests, speed-ups.                               | Edit and rebuild (`pnpm --filter @thawline/content build`).                                                                          |
| `packages/content/src/army.ts` (`ARMY`)                   | Heroes, gacha, troops, battle, expedition, Chief, gear, pets, skins, power.                                                                      | Edit and rebuild.                                                                                                                    |
| `packages/content/src/pacing.ts` (`DEMO` / `PRODUCTION`)  | Every timer that differs between the prototype's demo speed and production (HANDOFF §7).                                                         | Edit the production profile. New cities pick their profile at creation (`City.profile`).                                             |

After any change, run:

```bash
pnpm --filter @thawline/content build && pnpm --filter @thawline/shared build && pnpm test
```

The server reads content at start-up, so a deploy (or `pm2 reload`) applies the change.

## Pacing profiles

`demo` keeps the prototype's speeds for side-by-side parity checks. `production` is the starting
point for real players:

| Item                       | Demo                      | Production                                                 |
| -------------------------- | ------------------------- | ---------------------------------------------------------- |
| Hero banner rotation       | 15 min                    | 7 days                                                     |
| Law cooldown               | 3 min (first law instant) | 12 h (first law instant)                                   |
| NPC raids                  | every 7–12 min            | none; 3-day newbie protection, then real PvP (M6)          |
| First blizzard / cycle     | 210 s / 200 s             | 10 min / 20–40 min, warning 60 s                           |
| Building times             | `10·(L+1)^1.6` s          | ×1 for L1–5, then ×3 → ×10 by L15 (`buildTimeMultByLevel`) |
| Troop training (per troop) | 1.2 / 1.8 / 2.7 / 4 s     | 6 / 12 / 24 / 40 s                                         |
| Titan rallies              | unlimited                 | 3 per day                                                  |
| Bait regeneration          | 2 min                     | 10 min                                                     |
| AFK camp cap               | 8 h                       | 12 h                                                       |
| Expedition energy          | 1 per 90 s                | 1 per 90 s (not in HANDOFF §7; tune with the funnel)       |

## City economy (M1–M2)

- **Buildings.**
  - Cost to go from L to L+1 is `scaleCost`: wood `base·1.65^L`, coal `max(10, base)·1.65^L`,
    meat `15·1.6^(L−2)` from L2. Upgrade time is `10·(L+1)^1.6` s.
  - Furnace: wood `40·1.72^(L−1)`, coal `15·1.78^(L−1)`, meat from L3. Time is `15·L^1.7`.
  - The tables in GAME_DATA were generated from these curves; tests assert they still agree.
- **Later buildings** (`unlockF` on `CITY_PLOTS`): each needs a Furnace level as well as its quest.
  - Furnace Lv.4 Workshop, Lv.5 Sawmill II and Training Ground, Lv.6 Storehouse and Barracks, Lv.7
    Hunting Hut II and Coal Shed, Lv.8 Cookhouse and Hero Hall, Lv.9 Shelter II and Wagon Yard, Lv.10
    Coal Drill II and Palisade, Lv.11 Sawmill III and Medic Tent, Lv.12 Watchtower III and Pet Lodge,
    Lv.13 Lantern Hall, Lv.14 Hunting Hut III and Scout Outpost, Lv.15 Coal Drill III. Every Furnace
    level from 4 opens at least one building.
  - Copies add their level to the first (production, beds, tower levels).
  - Workshop: building and Furnace upgrades −2% time per level. Storehouse: 4% per level of wood,
    coal and meat out of raiders' and scouts' reach. Cookhouse: survivors eat 3% less per level
    (`CITY.workshop` / `storehouse` / `cookhouse`).
  - Training Ground: troops train 3% faster per level (`CITY.yard`). Coal Shed: the Furnace's coal
    tank holds 5% more per level, rounded down, and keeps it while the shed's ground is frozen
    (`CITY.coalshed`). Wagon Yard: gathering on the world map is 4% faster per level (`CITY.wagon`).
    Lantern Hall: Hope +1 per level (`CITY.hall`). Client and server apply each.
  - A building for each of the army's systems: Barracks +30 troops in each army per level
    (`CITY.barracks`, march cap); Hero Hall −3% tomes per hero level, rounded up (`CITY.herohall`);
    Palisade +4% attack and health per level for troops defending a raid, on top of the towers
    (`CITY.palisade`); Medic Tent −3% heal time and goods per level, never under the minimum
    (`CITY.medtent`); Pet Lodge −3% pet skill cooldown per level (`CITY.petlodge`); Scout Outpost +5%
    trip (AFK) camp loot per level (`CITY.outpost`). Client and server apply each.
  - Base costs: Workshop 200 wood / 60 coal, Storehouse 240 / 80, Cookhouse 300 / 90, Training
    Ground 220 / 70, Coal Shed 280 / 90, Wagon Yard 340 / 110, Lantern Hall 420 / 140, Barracks
    260 / 80, Hero Hall 320 / 100, Palisade 380 / 120, Medic Tent 400 / 130, Pet Lodge 440 / 140,
    Scout Outpost 480 / 160; copies cost what the first one does.
- **Town layout** (`CITY_PLOTS`, `TOWN_SPOTS`): the town is laid out wide, with room between the
  buildings, and every plot's ground stays clear of the map's edge (so what slides off a plot never
  sticks at the edge). Each plot opens on warm ground at its Furnace level (tests check this for
  several seeds):
  - quests 4–11 at Lv.2, the Lab at Lv.3, the Infirmary, Coal Drill and Watchtower II at Lv.4, the
    later buildings at their `unlockF`;
  - the four trees for the first wood are warm at Lv.1; two frozen survivors thaw at Lv.2, the first
    chest at Lv.3, the third survivor and the crashed pod at Lv.4.
  - World generation still uses the prototype's plot spots, so each seed makes the same map and
    every save index stays. `generateCity` then moves the starting objects to `TOWN_SPOTS` and clears
    the ground under every plot (trees, coal, ice, chests and wolf dens slide away, rocks go).
  - The server moves old cities' building rows to the new spots on load; a free pylon that would
    stand on a plot slides clear of it.
- **Furnace heat radius** (tiles, `meta.furnaceHeatRadiusTiles`): 11, 16, 19, 21.5, 24, 26, 28, 29.5,
  31, 32.5, 33.5, 34.5, 35.5, 36.5, 37.5. The early levels are wider than the prototype's (9, 12.5,
  15, …) so the wide town stays warm; Lv.15 is unchanged.
- **Production** per building level and second: sawmill 0.33 wood, drill 0.45 coal (was 0.28:
  coal was too scarce), lodge 0.22 meat. Multipliers:
  - Hope (0.8 at 0 Hope → 1.2 at 100);
  - monthly card ×1.5;
  - VIP 1 +10%, VIP 6 +20%;
  - Saws research +15% per level;
  - laws: Shifts ×1.2, Festival ×0.92;
  - alliance Hearth +4% per level.
- **Hand mining coal.** A rock holds 16 lumps (rich 32) and refills 8 s (rich 15 s) after it is
  emptied; a swing takes 0.46 s. Each lump that reaches the Furnace is worth 2 coal
  (`gather.coalPerLump`), for the Chief and for survivors on the coal job. (Was 8 / 16 lumps,
  16 s / 30 s, 0.54 s and 1 coal a lump: players found coal far too slow to gather.)
- **Furnace.**
  - Burns 1 fuel every 8 s, modified by: overdrive ×3, Oren ×0.75, Alloy research −10% per
    level, Hearth law ×0.85.
  - The tank holds `GAME_DATA.meta.fuelTank[L]`.
- **Survivors.**
  - Each eats 1 meat per 45 s; Frugal survivors eat half, Thin Soup ×0.7.
  - Beds: 4 + 4 per Shelter level.
  - Sickness: 22% chance every 8 s check (Hardy ×0.35).
- **Hope** drifts 0.35 per second toward a target: base 52, plus law effects, plus or minus
  conditions (fire out −18, no meat −20, sick share −20, storm −6, overcrowded −8, overdrive +4).
- **Storms.**
  - Duration `42 + 5·level` s.
  - Reward: wood `60 + 40·L`, coal `30 + 20·L`, gems `20 + 10·L` (+30 with the premium pass),
    one 5-min speed-up.
- **Offline earnings:** production only, 60% efficiency, up to 8 h. From VIP 5: 100% and 12 h.
- **Speed-ups:**
  - free finish under 60 s (180 s from VIP 2);
  - 1 gem per 20 s left;
  - items: 5 min and 1 h.
- **Harvest plausibility caps (server).** A report may claim at most
  `ceil((chiefRate + workerRate) · window · 1.35) + 8` actions, where:
  - `chiefRate = gatherMul / 0.48 s`;
  - `workerRate = healthy survivors / 0.9 s`;
  - `window` = seconds since the last report, at most 120.

  Spots must be warm and stocked, deliveries cannot exceed what is in transit, and chests and
  kills are rolled on the server. Raise `SLACK` / `BURST_ACTIONS` in
  `apps/server/src/game/harvest.ts` if legitimate players get clamped. Watch the `clamped` share
  in the audit log.

## Heroes and army (M3)

- **Heroes.**
  - Power `round(100 · rarity · base · (1 + 0.12·(L−1)) · (1 + 0.35·(S−1)))`, with rarity SSR 2,
    SR 1.4, R 1 (GAME_DATA `rarityPowerMult`; the prototype had 1.6 / 1.25 / 1) and each hero's own
    `base` (`ARMY.heroes.powBias`, 0.93–1.06). At Lv 1 ★1: Kenji 212, Sera 205, Kaia 198,
    Solenne 190; Torvin 148, Zara 146, Nika 143, Ivy 139, Bram 134, Lyra 130; Hal 106, Finn 102,
    Pip 100, Dax 97, Oren 95. The bases never let a hero pass the rarity above at the same level
    and stars.
  - Multiplier `(1 + 0.08·(L−1)) · (1 + 0.25·(S−1))`. It scales ultimates, torch bolts and the
    leader troop bonus (`rarity · 0.05 · mul`, health at 60% of that). The leader bonus keeps the
    prototype's rarity 1.6 / 1.25 / 1 (`leaderBonus.rarity`), so troop battles are unchanged.
  - Level cap `10 + 10·stars`. A level costs `8·L` tomes. Stars cost 10 / 20 / 40 / 80 shards.
- **Gacha.**
  - SSR 5% (70% of SSRs are the banner hero), SR 35%, R 60%. Pity at 50 guarantees the banner
    hero.
  - 100 gems ×1, 900 ×10. A duplicate gives +10 shards. The first recruit ever gives an unowned
    SR/R hero.
  - **Odds are shown on the recruit screen and must change together with these numbers** (store
    requirement).
  - Simulated over 1M rolls: effective SSR rate ≈ 5.4% with pity, 72.6% of them the banner
    hero.
- **Troops.**
  - Tiers 1–4 unlock at War Camp 1 / 3 / 6 / 9 (stats and costs in `troops.tiers`).
  - Batch `40 + 20·camp`. March capacity `120 + 60·camp + 10·Chief level`. Wounded capacity
    `300 + 150·infirmary`.
  - Training time is `n · secsEach / (1 + 0.08·(camp − 1))`, divided by 1.15 with Militia Drills,
    minimum 3 s.
  - Healing costs 40% of the wood and meat and takes 0.25 s per troop.
- **Battle** (deterministic; GAME_DATA `battleModel`):
  - Damage `Σ A_k · (1 + 0.35·share(beats k) − 0.25·share(beaten by k)) · atk`.
  - The lower time-to-kill wins.
  - The winner loses `min(0.85, 0.5 · tWin/tLose)`. A losing attacker loses 75%, a losing
    defender all.
  - The test suite compares 3,000 random battles with the prototype.
- **Expedition.**
  - Enemy power `220 · 1.2^(stage−1) · 1.12`, softened on the first 10 stages (`earlyRamp`, ×0.4
    on stage 1). The ×1.12 (`enemyPow.scale`) came with the wider hero rarities: a usual early team
    (Bram and 5–10 recruits) is about 7–15% stronger than before, so fights stay as hard. Players
    with more SSRs come out ahead, which is the point of the change.
  - Beasts per stage: three wolves; from stage 4 the third is a wraith; every 5th stage (boss) a
    titan, a wraith and a wolf (`stageBeasts`).
  - Trip lineup (`lineup`): each hero leads one troop type (their own by default, or the player's
    pick on the prep sheet). Shieldwall beats wolves, Lancers wraiths, Crossbows titans. Team
    power × `(1 + 0.15 · share of the stage's beasts countered)`; a type counts only with at least
    one soldier of it at home. So up to +15% power on a trip (the arena has no such bonus).
  - Win chance `clamp(0.5 + (team/enemy − 1) · 1.6, 4%, 97%)`.
  - Battle skills (client only, `battle-replay.ts`): each hero's skill (5–6 s charge) and their
    troops' skill (4 s). They play the decided fight's blows sooner, heal, guard or stun; they
    never change the result.
  - Win reward: tomes `10 + 2·stage`, 5 gems (+20 on every 5th, boss stage), 5 shards of a random
    hero on bosses, 15 Chief XP.
  - Energy cap 10 (+5 at VIP 4).
- **AFK camp** per hour × stage: 300 wood, 160 coal, 200 meat, 8 tomes, 3 alloy. Capped by the
  pacing profile.
- **Chief level.**
  - XP needed per level: `chief.xpPerLevel` (the prototype curve `120·1.32^(L−1)` beyond the
    table), max level 60.
  - XP from: wood 1, mined 1, fed 1, rescue 15, kill 4, research 40, chest 10, expedition win 15,
    arena win 12; +25 per building level, +20 per quest, +1 per 5 troops trained.
  - A level-up gives `10·L` gems and `5·L` alloy. Lv 5 brings the Frost Owl.
- **Gear.**
  - 6 slots, levels 0–40, alloy and coal per `gearCostByLevel`. Ascending every 8 levels costs
    40 / 80 / 120 / 160 gems.
  - +0.5% of the slot's stat per level (boots: march speed ×1.2), +60 power.
- **Pets.**
  - Feed `5·L + 5` pet food, max level 30, +90 power per level.
  - Fox +2% world gathering per level; Forage gives `250·L` wood and coal every 10 min.
  - Owl +2% march speed per level (Lv 5 or 300 gems).
  - Hound +1.5% troop attack per level, Warcry +20% (980 gems or the first top-up gift).
- **Skins:** Pine Ranger 480 gems (+3% chop and mine speed), Aurora Seer 880 gems (+5% march
  speed), Ember Lord from the first top-up only (+5% troop attack).
- **Hero outfits (M10):** one per hero in `ARMY.heroSkins`; worn, the hero's power is
  ×1.08 (rounded). Sera and Kaia (SSR) 1,980 gems, Bram, Nika and Lyra (SR) 1,680, Oren and Dax
  (R) 1,280. The hero must be recruited first. Only the look and the +8% change; skills stay.
- **Chief power** = furnace·1200 + building levels·450 + survivors·150 + hero power·4 + warm
  cells·1.5 + troop power + gear·60 + pet levels·90 + Chief level·200.

## World map (M4)

The tuning lives in `packages/content/src/world.ts` (`WORLD`). GAME_DATA holds the tables (nodes,
beasts, story, artifacts, fish). The shared world module reads both, so local mode, the server and
the tests use the same numbers.

- **States.**
  - 12 × 12 sectors of 2600 × 1900, with up to 16 city slots per sector: about 2,300 cities a
    state (HANDOFF: 1,500–3,000).
  - Each sector is generated like the prototype map (7 lakes, 6 ranges, 34 woods; 25 nodes, 18
    beast camps, an Ice Titan, 6 mounds). Object rings move out by 160 to leave the centre to the
    cities; levels subtract it again, so the level mix matches the prototype.
- **Marches.**
  - Speed `55 · (1 + boots·1.2 + owl + aurora 5%) · Starfall 1.05 · Under the Ice 1.08` units/s.
  - 2 march slots, 3 from VIP 3. Capacity is the army march cap.
  - Dig and explore send 10 scouts. Digging takes 8 s.
- **Gathering.**
  - Node amounts per level come from GAME_DATA (`world.nodes.<type>.amt`), Lv 1–5.
  - Load per troop by tier; alloy load ÷ 20.
  - Rate `60 · (1 + 0.1·lv)` per second (alloy 3), +2%/Lv with the fox, ×1.1 with the Miner's
    Legacy set. At least 4 s.
  - An emptied node regrows after 180 s.
- **Beasts.**
  - Power `260 · 1.55^(lv−1)`. Max troop tier `floor((lv−1)/3)`.
  - Win reward: wood `110·lv`, coal `60·lv`, meat `80·lv`, alloy `6·lv + 4`, XP `14·lv`. Pet food
    `ceil(lv/2)` from Lv 2; gems `5·(lv − 4)` from Lv 5.
  - Artifacts from Lv 5: 6% for Fang or Claw. Respawn 120 s.
- **Mounds.** 300–700 wood, 150–350 coal, 8 tokens, 4–10 alloy, a 35% chance of 5–20 gems, and a
  28% chance of an artifact. Back after 600 s.
- **Ice Titan.**
  - HP `400,000 · 1.8^(lv−1)`. Army `5000 · 1.6^(lv−1)` (shield-heavy, tier 4).
  - Rallied by alliances (M5, below).
- **Frontier story.**
  - Five chapters at Furnace 1–5.
  - Scouts bring 10 tokens. A choice gives 120 XP and 30 tokens, plus its own effect (GAME_DATA
    story).
  - Permanent perks: Iron Orchard +10% production, Under the Ice +8% march speed, Winter Engine
    +5 Hope.
- **Artifacts.**
  - Four sets of three. A duplicate becomes 20 tokens.
  - Set bonuses: Lighthouse +5% production, Miner's Legacy +10% gathering, Fauna +5% troop attack,
    Starfall +5% march speed and troop health.
- **Ice fishing.**
  - Bait max `8 + 2·max(1, hut)`. Bait regenerates per the pacing profile; +5 bait costs 30 gems.
  - Rare+ weights ×`(1 + 0.15·(hut − 1))`.
  - Bite after 1.4–3.8 s, a 0.95 s hook window. Reel from 40%: +40%/s in the zone, −15%/s
    outside, so the fastest catch is 1.5 s after the bite.
  - Rare+ fish: an 18% artifact chance (Log, Key, Fang).

## Alliance (M5)

The tuning lives in `packages/content/src/alliance.ts` (`ALLIANCE`); GAME_DATA holds the tech and
shop tables. Pacing adds `rallyGatherSec` and `colossusIntervalSec`. The shared alliance module
reads them, so the server, local mode and the tests use the same numbers.

- **Membership.** 50 members. Founding is free (`createCostGems: 0`). The first membership (founding
  or joining) pays 50 gems once.
- **Techs.** Shared Hearth +4% production, Iron Discipline +3% troop attack, Swift Roads +4% march
  speed, Mutual Aid +2% help cut, per level. 5 levels each; a level needs `100 + 60·lv` progress.
- **Donations.** `300 + 150·lv` wood for +12 progress and +15 coins. 10 held at most, one back every
  6 min (360 s).
- **Coins.** +10 per help request (100 a day at most), +10 per HELP ALL, +15 per donation, +30 per
  rally.
- **Helps.** Each help cuts `max(5% + 2%·Mutual Aid, 10 s)` of the timer's total. A request takes 5
  helps. HELP ALL: 1 gem per request helped, 60 s cooldown; rewards stop after 60 helps a day.
- **Gifts.** 10–30 gems each; one 5-min speed-up at 50% per claim. They expire after 3 days. A titan
  kill sends every member one gift.
- **Shop** (alliance coins). 5-min speed-up ×3: 60 · Bait ×5: 40 · Alloy ×40: 90 · Pet food ×8: 70 ·
  1 h speed-up: 160 · Peace Shield 2 h: 300.
- **Titan rally.**
  - Gather 15 s (demo) / 60 s (production), then the rally travels at the leader's speed.
  - Damage `round(dA × (win ? 1.6 : 1) × 40)`. Tiers above 30K, 80K and 200K damage (1–4).
  - Reward per tier t: alloy `15t + 10`, gems `20t`, wood `600t`, coal `300t`, XP `40t`, pet food
    `2t`, tomes `10t`, +30 coins. A kill adds 200 gems and 100 alloy and levels the titan up.
  - 3 rallies started or joined per player per day in production (unlimited in demo).
- **Frost Colossus.**
  - Armed at quest 11; the first fight at most 240 s later. 60 s fights every 420 s (demo) / 4 h
    (production).
  - Tiers at 30K, 80K, 150K, 300K and 600K damage. Reward `20 + 25·tier` gems, `20 + 30·tier`
    tomes, `tier` 5-min speed-ups, and `5·tier` banner-hero shards from tier 3.
  - Damage cap: every source (torch bolts, watchtowers, Flare, the leader's ultimate) at its fastest
    for the whole fight, the best hit roll, +25% headroom.

## PvP and rankings (M6)

Numbers live in `packages/content/src/pvp.ts` (`PVP`) and the pacing profiles
(`arenaTicketRegenSec`).

- **Protection.** 3 days of newbie protection from account creation, given up by the first raid
  sent. Peace Shield: 120 gems for 2 h; a second one adds 2 h on top. Sending a raid drops the
  shield.
- **Scouting.** 30 meat. A report counts as fresh for 10 minutes. The target is told.
- **Raids.**
  - Battle: the prototype march battle (attack against HP with troop-type counters, no luck roll). The defender fights
    with the troops at home, its own troop bonus and +5% attack and defence per watchtower level.
  - Losses: the defender's dead are 80% wounded, the attacker's 50%.
  - Plunder (win only): `min(35%, load ÷ total stock)` of each resource.
  - Win reward: 60 Chief XP and 12 alloy.
- **Local rivals (offline play).** The prototype's rival cities, kept for local play: power
  `max(6000, my power) × factor` with a ±2% wobble every 10 minutes, an army of 18% of that, loot
  of 22% / 12% / 15% (wood / coal / meat). Damage and loot recover over 10 minutes. NPC raids start
  at Chief level 4 from rivals up to 1.4× my power, with a 45 s warning.
- **Arena.**
  - 5 tickets; one back every 120 s (demo) / 2 h (production).
  - Opponents around 0.8×, 1× and 1.22× my team power (at least 150), real teams within 0.7–1.45×
    of each target, generated ones (±8%) otherwise.
  - Win chance: the expedition formula `clamp(0.5 + (team ÷ enemy − 1) × 1.6, 0.04, 0.97)`.
  - Win +18–32 points, 10 gems and the `arenaWins` Chief XP; loss −6–12 points (floor 0). A real
    defender moves by half the attacker's change, the other way.
- **Seasons.** Weekly from Monday 2026-01-05 00:00 UTC. Rewards in gems:
  - Chief power (per state): #1 500, #2 300, #3 200, #4–10 100.
  - Arena (cross-state): #1 300, #2–3 200, #4–10 100, #11–100 30.
  - Alliances: ranked by summed member power, no reward yet.

## Shop and live ops (M7)

Numbers live in `packages/content/src/shop.ts` (`PRODUCTS`, `SHOP`, `PASS`), `live.ts` (`HALL`,
`FESTIVAL`, `WHEEL`, `PUSH`, `ANALYTICS`), GAME_DATA `economy` and the pacing profiles
(`offerShowSec`, `offerCooldownSec`).

- **Prices.** Reference prices in US dollars (`cents` in `PRODUCTS`, cheapest $3.99; GAME_DATA's
  `shopPacksIDR` is no longer used); each store sets local prices from its own tiers. VIP points: 1
  per US cent of the reference price (Welcome Pack 399, Pouch of Gems 499). VIP levels at 100 / 300
  / 700 / 1500 / 3000 / 6000.
- **Gem packs.** 170 gems a dollar plus a bonus that grows with the pack: $3.99 → 680, $4.99 →
  1,000 (+150), $9.99 → 2,100 (+400, most popular), $19.99 → 4,500 (+1,100), $49.99 → 12,000
  (+3,500), $99.99 → 26,000 (+9,000, best value).
- **Value ribbons.** A pack's "+N% VALUE" compares what its gems, speed-ups, boosts and Growth
  Fund gems would cost in gems in the game (`gemWorth`) with what its price buys at the base rate
  of 170 gems a dollar (`SHOP.gemsPerDollar`), rounded down: twice the gems is +100%. Resources,
  shards, perks and outfits count for nothing; below +30% no ribbon shows.
- **Duplicates.** Something owned bought again becomes gems at 2 a US cent (Welcome Pack → 798
  gems).
- **Monthly Card.** 300 gems at once and production ×1.5 for 30 days; a second card adds 30 days.
- **First top-up.** 500 gems, 80 alloy, 2 one-hour speed-ups, 20 pet food, the Ember Lord outfit
  (+5% troop attack) and the Ember Hound.
- **Offers.** On screen 90 s / 30 min (demo / production); the same offer again after 240 s / 24 h.
- **Frost Pass.** 20 tiers × 100 XP over 28 days. XP: build 5, research 30, kill 2, rescue 10,
  storm 120, Colossus 100, quest 60, expedition win 25, arena win 15, 1 per 10 troops trained.
  Rewards from GAME_DATA `passFree` / `passPremium`.
- **Hall of Chiefs.** Themes and scoring as the prototype (`HOC`); milestones 150 / 400 / 900 /
  1800 / 3000 with the GAME_DATA rewards.
- **Frost Festival.** GAME_DATA `festivalShop`; weekly limits reset on Monday.
- **Lucky Wheel.** GAME_DATA weights (jackpot 500 gems at 1%); free once a day, then 50 gems, at most
  30 paid spins a day (the prototype had no limit).
- **Push.** At most 6 a day outside raids, one per category per 15 minutes, quiet 22:00–08:00.

## Moderation (M8)

Numbers live in `packages/content/src/moderation.ts` (`MODERATION`); extra words come from live
config (`words`, admin Config page) and reach every API process within 30 s.

- **Reports.** 20 a day per player (UTC); the note keeps 300 characters; the same report twice is
  answered with the first. The admin queue shows open reports oldest first, with how many open
  reports the target has.
- **Blocks.** At most 100 per player.
- **Word list.** Built-in English and Indonesian words and stems, plus up to 500 extra words of 2
  to 32 characters. Names are refused; chat and alliance descriptions are masked. Add a word
  with care: a short word with `*` matches inside every longer word.

## Known gaps to tune in soft launch

- The prototype was balanced for roughly the first hours (HANDOFF §9). Furnace 10–15, tier 4
  troops and gear 40 need a pass with real retention data.
- Energy regeneration and expedition rewards have no production values in HANDOFF §7; they keep
  the prototype's numbers.
- Watch these funnel points in the analytics (M7):
  - time to War Camp;
  - first recruit;
  - expedition stage by day 1, 3 and 7;
  - gem balance at day 3;
  - the share of clamped harvest reports;
  - marches per day, beast level reached, and chapters explored by day 1, 3 and 7.
- World march and gather speeds have no production values in HANDOFF §7; they keep the
  prototype's numbers.
- PvP: raid frequency, plunder share and the 2 h arena ticket refill need live data; the season
  rewards are placeholders until the economy pass.
- Shop: conversion by offer, first-purchase day, the share of Pass buyers who finish the premium
  track in 28 days, and gems from the wheel against gems spent on it.
- Moderation: reports per 1,000 daily players and the share actioned; widen the word list from
  the dismissed and actioned reports of the soft launch (both languages).
