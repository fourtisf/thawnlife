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
- **Production** per building level and second: sawmill 0.33 wood, drill 0.28 coal, lodge 0.22
  meat. Multipliers:
  - Hope (0.8 at 0 Hope → 1.2 at 100);
  - monthly card ×1.5;
  - VIP 1 +10%, VIP 6 +20%;
  - Saws research +15% per level;
  - laws: Shifts ×1.2, Festival ×0.92;
  - alliance Hearth +4% per level.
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
  - Power `round(100 · rarity · (1 + 0.12·(L−1)) · (1 + 0.35·(S−1)))`, with rarity SSR 1.6,
    SR 1.25, R 1.
  - Multiplier `(1 + 0.08·(L−1)) · (1 + 0.25·(S−1))`. It scales ultimates, torch bolts and the
    leader troop bonus (`rarity · 0.05 · mul`, health at 60% of that).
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
  - Enemy power `220 · 1.2^(stage−1)`.
  - Win chance `clamp(0.5 + (team/enemy − 1) · 1.6, 4%, 97%)`.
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
- **Chief power** = furnace·1200 + building levels·450 + survivors·150 + hero power·4 + warm
  cells·1.5 + troop power + gear·60 + pet levels·90 + Chief level·200.

## Known gaps to tune in soft launch

- The prototype was balanced for roughly the first hours (HANDOFF §9). Furnace 10–15, tier 4
  troops and gear 40 need a pass with real retention data.
- Energy regeneration and expedition rewards have no production values in HANDOFF §7; they keep
  the prototype's numbers.
- Watch these funnel points once analytics land (M7):
  - time to War Camp;
  - first recruit;
  - expedition stage by day 1, 3 and 7;
  - gem balance at day 3;
  - the share of clamped harvest reports.
