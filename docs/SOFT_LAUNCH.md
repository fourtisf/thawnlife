# Soft launch plan

THAWLINE soft-launches in two countries before any wider release: the **Philippines** first, then
**Indonesia**. The goal is to prove retention, monetization and stability with real players, tune
the pacing in content, and fix what breaks, while the audience is small enough to change things.

## Why these two countries

- **Philippines (phase A).** English-speaking, so it runs on the English build. Android-heavy,
  with phones and networks close to Indonesia's, and cheap installs. No registration is needed
  before launch.
- **Indonesia (phase B).** The main market: prices are set in IDR (`docs/COMPLIANCE.md`), and the
  game is localized to Indonesian in M8 part 2. It needs PSE registration with Komdigi and the game
  classification **before** launch, so it comes second, once those are done and the Indonesian build
  has passed QA.

Both are in the same time zone band (UTC+7 to +8): live ops, resets at 00:00 UTC (07:00 / 08:00
local) and the 18:00 nudge land at the same hours for both.

## Before phase A (launch gates)

All of these must be true. Each links to where it is checked.

| Gate                                                                                            | Check                                                                 |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| M8 part 3 client items done: deletion, sign-in buttons, report/block, legal links, version gate | `docs/COMPLIANCE.md` checklist has no "to do"                         |
| Android and iOS release builds pass `docs/QA_DEVICE.md` on a low-end Android                    | QA sheet signed off                                                   |
| Purchases tested end to end with sandbox / license testers, including refunds                   | admin → Purchases shows `sandbox` rows, refunds take items back       |
| Pushes arrive on both platforms; quiet hours and categories respected                           | QA sheet                                                              |
| Legal pages published with the publisher's details                                              | DEPLOY §5.8 check loop answers 200                                    |
| Load test on the production VPS (staging database) within budget                                | DEPLOY §5.10, p95 < 300 ms at 2× the expected peak concurrent players |
| Backups run and a restore was rehearsed                                                         | DEPLOY §5.7                                                           |
| Log rotation at 14 days                                                                         | DEPLOY §5.9                                                           |
| Store listings, screenshots and ratings filled in                                               | `docs/STORE.md`, `docs/COMPLIANCE.md`                                 |
| Someone owns the report queue and the support inbox daily                                       | Named in the launch checklist                                         |

## Rollout

1. **Internal test (1 week).** TestFlight internal testers and Play internal testing. The team plays
   daily on production servers (sandbox purchases). Fix crashes and blockers.
2. **Closed test (2 weeks).** TestFlight external (needs Beta App Review) and Play closed testing,
   50 to 200 players. A Play developer account opened as a personal account must run a closed
   test with at least 12 testers for 14 days before it can publish to production; an organization
   account need not, but run it anyway.
3. **Phase A: Philippines (4 to 6 weeks).** App Store availability and Play production limited to
   the Philippines. Small paid campaigns for a steady 300 to 500 installs a day, enough for a
   1,000-install cohort every few days. Weekly balance releases.
4. **Phase B: + Indonesia (4 to 6 weeks).** After PSE registration, the game classification and
   the Indonesian build. Same budget split between both countries; compare cohorts side by side.
5. **Decision.** Go wider only when the KPI gates below hold for two weekly cohorts in a row in at
   least one country. Otherwise iterate, or stop.

Ship each update to both stores together. When a release changes the protocol, raise the minimum
version (admin → Config → Minimum app version) only after the new build is live in both stores.

## KPI gates

Benchmarks for a mid-core strategy game in Southeast Asia, to revisit with real data. Read them
from admin → KPI (installs, DAU, D1/D7/D30, payers, revenue, the quest funnel) and the store consoles.

| Metric                               | Iterate below | Scale above  | Source                                               |
| ------------------------------------ | ------------- | ------------ | ---------------------------------------------------- |
| D1 retention                         | 30%           | 40%          | admin KPI `d1`                                       |
| D7 retention                         | 10%           | 15%          | admin KPI `d7`                                       |
| D30 retention                        | 3%            | 6%           | admin KPI `d30`                                      |
| Tutorial finished (quest 10 reached) | 65%           | 80%          | admin KPI quest funnel                               |
| Payers by day 7 (share of installs)  | 1%            | 2.5%         | admin KPI `payers` by install cohort                 |
| User-perceived crash rate (Android)  | above 1%      | under 0.5%   | Play Console → Android vitals                        |
| User-perceived ANR rate (Android)    | above 0.45%   | under 0.2%   | Play Console → Android vitals                        |
| Crashes (iOS)                        | trend up      | flat         | App Store Connect / Xcode Organizer                  |
| API p95 latency                      | above 300 ms  | under 150 ms | `responseTime` in the API log (one line per request) |
| API 5xx share                        | above 0.5%    | under 0.1%   | Nginx access log for `api.<domain>`                  |
| Reports per 1,000 DAU per day        | above 20      | under 5      | admin → Reports                                      |

Payback (revenue per install against cost per install) decides the wider launch's budget, not the
go/no-go: retention first.

## Funnel to watch

From the analytics events (`packages/content/src/live.ts`, `ANALYTICS_EVENTS`) and the server's
own events:

1. Install → first `session_start` (store install count against new players in admin KPI).
2. `tutorial_step` through the first ten quests (the push prompt waits for them).
3. War Camp built, first recruit, first expedition stage (game audit rows).
4. First alliance joined, first chat line.
5. `shop_open` → `offer_shown` / `offer_click` → `purchase_start` → `purchase_complete` (or
   `purchase_cancel` / `purchase_fail`).
6. `day_active` on day 1, 7 and 30 (retention).
7. `push_open` by category: which pushes bring players back.

`docs/BALANCING.md` lists the balance questions for soft launch ("Known gaps"). Each weekly release
changes pacing in `packages/content` only, so the server and the client stay in step and the change
shows up in review.

## Weekly rhythm

- **Monday:** review last week's cohorts and funnel; pick at most three changes.
- **Tuesday to Wednesday:** make them in content, test, submit builds (Apple review is usually
  under two days).
- **Thursday:** deploy the server (DEPLOY §6); the client follows when the stores approve it.
- **Every day:** report queue, support inbox, crash and ANR dashboards, `pm2 status`.

Live ops stay on their own clocks: Hall of Chiefs daily, Frost Festival weekly (Monday), Frost
Pass seasons of 28 days, Lucky Wheel free spin daily. Admin → Config switches each off if it
misbehaves; the message of the day announces maintenance.

## When something breaks

| Symptom                     | First step                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| API down or slow            | `sudo -u deploy pm2 status`, `pm2 logs thawline-api --lines 200`; `/health`; PostgreSQL and Redis up?                    |
| Bad deploy                  | Check out the previous release commit, build, `pm2 reload` (migrations only add, so the old code runs on the new schema) |
| A client build misbehaves   | Switch off the feature in admin → Config if it has a switch; ship a fix; raise the minimum version                       |
| Purchases not granted       | admin → Purchases and the API log for `iap` errors; store notification URLs (DEPLOY §5.2)                                |
| An exploit                  | Ban the accounts (admin), fix, then compensation mail to affected honest players if needed                               |
| Abuse wave in chat or names | Add words (admin → Config), act on reports, ban repeat offenders                                                         |
| Data loss                   | Restore the latest dump (DEPLOY §5.7) to a new database, compare, then switch                                            |

Announce player-facing incidents with the message of the day and, after a fix, a broadcast mail
with compensation (admin → Broadcast).
