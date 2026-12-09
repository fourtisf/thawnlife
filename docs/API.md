# THAWLINE API

HTTPS JSON API served by `apps/server` (Fastify) at `https://api.<domain>`, plus a WebSocket at
`/ws`. The server is authoritative: it owns resources, timers, survivors, storms, loot and
purchases. Clients send **intents** and render optimistically; every intent answers with the full
authoritative state.

The wire types live in `packages/shared/src/protocol.ts` (`SyncPayload`, `IntentResponse`,
`HarvestReportBody`, `GameEvent`, `PushMessage`, `AuthTokens`). Both the server and the client
compile against them.

## Conventions

| Topic       | Rule                                                                                                                                                                                                                                                                              |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth        | `Authorization: Bearer <accessToken>` on every route except `/health` and `/auth/*` sign-in routes.                                                                                                                                                                               |
| Errors      | Non-2xx bodies are `{ "error": "<code>", "message"?: "…" }`. Codes are stable (see below); 400 `bad_request` adds `issues` for schema errors.                                                                                                                                     |
| Intents     | `POST` routes that change the city answer `{ "result": <route result>, "state": SyncPayload }`.                                                                                                                                                                                   |
| Idempotency | Claims and speed-ups accept `Idempotency-Key: <string ≤128>`. The first result is stored and replayed for a retry with the same key. Harvest reports are idempotent by `seq`.                                                                                                     |
| Time        | All timestamps are server epoch milliseconds. The client derives its clock offset from `serverNow`; the device clock is never trusted.                                                                                                                                            |
| Days        | Daily resets (tasks, sign-in) happen at 00:00 UTC.                                                                                                                                                                                                                                |
| Rate limits | `RATE_LIMIT_PER_MIN` (default 240) per player on game routes; `AUTH_RATE_LIMIT_PER_MIN` (default 20) per client IP on sign-in routes (refresh: 1.5×). Exceeding answers 429 `rate_limited`.                                                                                       |
| CORS        | `CORS_ORIGINS` (the web host and the app WebViews, `capacitor://localhost` and `https://localhost`); methods GET, HEAD, POST and DELETE.                                                                                                                                          |
| Audit       | Every reward, claim, spend and purchase writes an `AuditLog` row (`reason`, `ref`, `delta`).                                                                                                                                                                                      |
| Version     | Builds send `X-Client: <ios\|android\|web>/<x.y.z>` (M8). Below live config's minimum for that platform, requests answer 426 `update_required` and the client opens the store. No header: no check. `/iap/*`, `/account/delete`, `/health`, `/admin/*` and `/ws` are never gated. |

## Lazy simulation

The city is not ticked on a timer. Each request first locks the player's city row
(`SELECT … FOR UPDATE`), then advances it from `lastTickAt` to now:

- **Online** (the previous request was less than 60 s ago): the economy is integrated in 0.25 s
  steps (fuel burn, auto-feed, pylon buffers, production, meat, Hope, furnace HP). Build/research
  timers, storm edges and overdrive end are split at their exact timestamps.
- **Offline** (away 60 s or more), as in the prototype: production only, at 60 % efficiency
  (100 % from VIP 5), capped at 8 h (12 h from VIP 5). The storm countdown is frozen, with at least
  60 s left on return. An `offline` event reports the earnings once.
- Storms start and end on server time. The reward is `stormReward(level)`; the next interval is
  seeded per city and level.
- Finished timers are also pushed: a BullMQ job (`thaw-timers`) fires at `endsAt`, ticks the city
  and publishes `timer.done`.

## Auth

| Method | Path            | Body                                                                           | Result                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------ | --------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/auth/guest`   | `{ deviceId }` (8–128 chars `[A-Za-z0-9._:-]`)                                 | `AuthTokens` (`isNew` true on first login). The same device id logs back into the same account.                                                                                                                                                                                                                                                                                                            |
| POST   | `/auth/apple`   | `{ idToken, deviceId?, authorizationCode? }`                                   | `AuthTokens`. The ID token is verified against Apple's JWKS (issuer, audience = `APPLE_CLIENT_IDS`). A new identity on a device whose guest has none of that provider links to that guest; otherwise it gets a new account (the device id stays with the account that has it). With `authorizationCode` (from the native button) the server keeps Apple's refresh token, sealed, to revoke it on deletion. |
| POST   | `/auth/google`  | `{ idToken, deviceId? }`                                                       | Same, with Google's JWKS and `GOOGLE_CLIENT_IDS`.                                                                                                                                                                                                                                                                                                                                                          |
| POST   | `/auth/link`    | `{ provider: 'apple'\|'google', idToken, authorizationCode? }` (authenticated) | `{ ok, provider }`. Attaches the identity to the current account (`identity_in_use` if it belongs to another). Apple's `authorizationCode` as on `/auth/apple`.                                                                                                                                                                                                                                            |
| POST   | `/auth/refresh` | `{ refreshToken }`                                                             | `AuthTokens`. Refresh tokens rotate on every use. Reusing an old one revokes the whole family (`refresh_reused`).                                                                                                                                                                                                                                                                                          |
| POST   | `/auth/logout`  | – (authenticated)                                                              | Revokes every refresh token of the player.                                                                                                                                                                                                                                                                                                                                                                 |

`AuthTokens = { playerId, isNew, accessToken, refreshToken, expiresIn }`. The access token is an
HS256 JWT (`JWT_ACCESS_TTL`, default 15 min). The refresh token is opaque, stored as SHA-256,
valid `JWT_REFRESH_TTL_DAYS` (default 60).

**Restoring an account on a new device.** Link Apple/Google once (`/auth/link`, Settings →
Account → LINK). After a reinstall, `/auth/apple` or `/auth/google` with a new `deviceId` (the start
screen's "Sign in with …") returns the same `playerId` and city. When `/auth/link` answers
`identity_in_use`, the client offers to open that account instead, with the same identity token.

**Signing out** (only offered once a sign-in is linked): the client unregisters its push token,
calls `/auth/logout`, then forgets its tokens **and** its device id, so the next `/auth/guest` starts
a new city instead of reopening the account the old device id belongs to.

## City

| Method | Path              | Body                                                                           | Result                                                                                                                                                     |
| ------ | ----------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/me/sync`        | –                                                                              | `SyncPayload` after a lazy tick (offline earnings are reported once in `events`).                                                                          |
| GET    | `/me/peek`        | –                                                                              | `SyncPayload` without ticking (tooling, tests).                                                                                                            |
| POST   | `/city/harvest`   | `HarvestReportBody`                                                            | `HarvestResultBody` + state.                                                                                                                               |
| POST   | `/city/feed`      | `{ n }`                                                                        | `{ fed }`. Moves stock coal into the furnace (limited by capacity).                                                                                        |
| POST   | `/city/skill`     | `{ id: 'over' }`                                                               | `{ id, until }`. Overdrive: triple burn and a wider heat radius for 15 s, then a 25 s cooldown (`cooldown`, `no_fuel`).                                    |
| POST   | `/build/start`    | `{ slot }`                                                                     | `{ slot, endsAt, toLvl }`. First construction of a plot (needs its unlock quest and thawed ground) or an upgrade (table cost, builder limit, furnace cap). |
| POST   | `/build/pylon`    | `{ x, y }`                                                                     | `{ slot, endsAt }`. Rules from the prototype: thawed ground, distance to the furnace and other buildings, pylon limit by furnace level.                    |
| POST   | `/build/speedup`  | `{ slot \| 'research', kind: 'free'\|'s5'\|'s60'\|'gem' }` + `Idempotency-Key` | `{ ok }`. `free` only within the VIP free-finish window; `gem` is priced by the server.                                                                    |
| POST   | `/research/start` | `{ id }`                                                                       | `{ id, endsAt }`. Needs the lab and a lab level ≥ the target level.                                                                                        |
| POST   | `/laws/sign`      | `{ id }`                                                                       | `{ id, cooldownUntil }`. Respects conflicts and the law cooldown.                                                                                          |
| POST   | `/survivors/job`  | `{ idx, job: 'wood'\|'coal' }`                                                 | `{ idx, job }`.                                                                                                                                            |
| POST   | `/quests/claim`   | `{ idx }` + `Idempotency-Key`                                                  | `{ idx, reward }`. Only the current quest, only when the server-side metric is met.                                                                        |
| POST   | `/quests/skip`    | `{ idx }`                                                                      | `{ idx }`. Only quests whose system ships in a later milestone.                                                                                            |

### Harvest reports

Chopping, mining and carrying run on the client for feel. Every ~10 s, before any spending
intent, and when the app is hidden, the client reports:

```json
{
  "seq": 12,
  "chops": [
    [41, 3],
    [57, 1]
  ],
  "mines": [[8, 2]],
  "chiefChops": 3,
  "chiefMines": 2,
  "delivered": { "w": 4, "c": 2 },
  "chests": [5],
  "kills": { "wolf": 1, "wraith": 0 }
}
```

The server clamps the report instead of trusting it:

- Action budget: `(chiefRate + workers/workSec) × window × 1.35 + 8`, with the window capped at
  120 s.
- Every spot must exist, stand on warm ground and still hold logs or coal (regrowth is tracked on
  the server).
- Deliveries can never exceed what was gathered and not yet delivered.
- Chests must be discovered and unopened.
- Kills are capped at `floor(window / 1.2) + 2`; wraiths count only during a storm.
- Chest loot and kill gems are rolled on the server with a logged seed.

The result shows what was accepted (`clamped: true` when anything was cut); the client then
re-reads the map. A repeated or older `seq` answers `duplicate: true` without applying anything,
so a report lost in transit is re-sent unchanged.

## Progression

| Method | Path                  | Body                                             | Result                                                         |
| ------ | --------------------- | ------------------------------------------------ | -------------------------------------------------------------- |
| GET    | `/tasks`              | –                                                | Daily/weekly task view (progress, points, chests, reset time). |
| POST   | `/tasks/claim`        | `{ id }` + `Idempotency-Key`                     | `{ points, daily }`.                                           |
| POST   | `/tasks/chest`        | `{ kind: 'day'\|'week', i }` + `Idempotency-Key` | `{ reward, daily }`.                                           |
| GET    | `/signin`             | –                                                | `{ day, canClaim, rewards, resetsAt }`.                        |
| POST   | `/signin/claim`       | – + `Idempotency-Key`                            | Reward of the day (VIP 6 adds 50 gems). One claim per UTC day. |
| GET    | `/achievements`       | –                                                | `[{ id, tiers, tier, value }]`.                                |
| POST   | `/achievements/claim` | `{ id }` + `Idempotency-Key`                     | Next tier's reward when its target is met.                     |

## Mail

| Method | Path             | Body     | Result                                                                              |
| ------ | ---------------- | -------- | ----------------------------------------------------------------------------------- |
| GET    | `/mail/list`     | –        | `MailListBody`: `{ mails: MailWire[], unread }` (unexpired, newest 100). See below. |
| POST   | `/mail/read`     | `{ id }` | `{ ok, changed }`.                                                                  |
| POST   | `/mail/claim`    | `{ id }` | `{ id, reward }`. Naturally idempotent (`already_claimed`).                         |
| POST   | `/mail/claimAll` | –        | `{ claimed, reward }`: every unclaimed attachment, and their total.                 |

A `MailWire` is `{ id, cat, title, body, params, scene, attachments, createdAt, expiresAt, read,
claimed, report }`. `cat` is `system`, `report`, `alliance` or `event` (older `reward` mails show
as `system`). `title` and `body` are i18n keys interpolated with `params`. A `params` string
starting with `@` is itself an i18n key, translated first (for example
`{ target: '@world.beast.wolf', lv: 3 }`). `scene` links a frontier story chapter (READ CHAPTER).
`report` is the structured `BattleReport` of a world battle (with its `replay`).
`SyncPayload.mail.unread` carries the unread count.

## Account

| Method | Path              | Body                                              | Result                                                                                                                                                                                                    |
| ------ | ----------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/account`        | –                                                 | `AccountInfo = { id, name, linked: { apple, google }, createdAt }` (M8, Settings → Account: the id support asks for). `account_gone` (401) once deleted, even with a live access token.                   |
| POST   | `/account/name`   | `{ name }` (2–16 letters, digits, space, `_ . -`) | `{ name }`; `name_not_allowed` (400) for a name with a filtered word (M8).                                                                                                                                |
| POST   | `/account/delete` | `{ confirm: 'DELETE' }`                           | Hard-deletes the player and everything it owns (App Store 5.1.1(v)): revokes its Sign in with Apple token, leaves the alliance, calls off raids, drops its rows; its analytics events lose the player id. |

### Moderation (M8)

Players report what they see and block whom they do not want to hear (App Store 1.2, Play UGC
policy). Chief names, alliance tags and names are refused with `name_not_allowed` when they hold a
filtered word; chat lines and alliance descriptions are stored with the word masked (`***`). The
filter (`packages/shared/src/moderation`) folds case, accents and look-alike digits (`4→a`,
`3→e`…), joins spelled-out letters (`f u c k`), matches short words only as whole words
(`assassin`, `asuransi` pass) and keeps an allow list against the remaining false hits
(`Scunthorpe`). The word lists are in `packages/content/src/moderation.ts` (English and
Indonesian); live ops add words without a release (admin `PUT /admin/config/words`).

| Method | Path          | Body                                                                        | Result                                                                                                                                                                       |
| ------ | ------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/report`     | `{ kind: 'chat' \| 'player' \| 'alliance', targetId, ref?, reason, note? }` | `{ id, duplicate }`. `chat`: `targetId` is the writer, `ref` the line id (a line of my alliance written by them). The text is copied, so a deleted line can still be judged. |
| GET    | `/blocks`     | –                                                                           | `{ blocks: [{ id, name, at }] }`.                                                                                                                                            |
| POST   | `/blocks`     | `{ playerId }`                                                              | `{ blocks }`. Idempotent. Their chat lines no longer reach me (history and live), nothing else changes.                                                                      |
| DELETE | `/blocks/:id` | –                                                                           | `{ blocks }`.                                                                                                                                                                |

`reason` is one of `spam`, `abuse`, `hate`, `sexual`, `cheating`, `name`, `other`; `note` is free
text, kept to its first 300 characters. The same report twice answers the first one with
`duplicate: true`. Errors: `cannot_report_self`, `cannot_block_self`, `block_limit` (100 blocks),
`report_limit` (429, 20 reports a day), `message_not_found`, `player_not_found`,
`alliance_not_found` (404). Reports go to the admin queue (`/admin/reports`).

## Heroes and army (M3)

Every rule lives in the shared army module (`packages/shared/src/army`). The server runs the same
actions as the client and local mode, against its own state and clock. The army is stored in the
`Army` table: troops, wounded, the training and healing queues, gear, pets, skins, the expedition
stage, energy and the AFK clock. Heroes stay in `Hero`. The leader, team, pity and Chief level stay
in `PlayerMeta`. A player from before M3 gets an army on their next request, and its AFK clock
starts then.

| Method | Path                 | Body                                                  | Result                                                                                                                                                                                                                                                                                              |
| ------ | -------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/heroes/recruit`    | `{ n: 1\|10 }` + `Idempotency-Key` (**required**)     | `RecruitResultBody` `{ ids, news, pity, banner }`. Gems are paid first. The first recruit ever gives an unowned SR/R hero. Duplicates become shards.                                                                                                                                                |
| POST   | `/expedition/battle` | `{}` + `Idempotency-Key` (**required**)               | `ExpeditionResultBody` `{ stage, boss, team, teamPow, enemyPow, chance, win, reward, anim, levelUps }`. Costs 1 energy. A win advances the stage and pays out.                                                                                                                                      |
| POST   | `/heroes/levelup`    | `{ id }`                                              | `HeroState` `{ lvl, stars, shards }`. Costs tomes, capped by stars.                                                                                                                                                                                                                                 |
| POST   | `/heroes/starup`     | `{ id }`                                              | `HeroState`. Costs shards.                                                                                                                                                                                                                                                                          |
| POST   | `/heroes/leader`     | `{ id }`                                              | `{ leader }`. The leader's passive applies to the city (Bram gathering, Oren burn, Dax builds, …).                                                                                                                                                                                                  |
| POST   | `/heroes/team`       | `{ ids: HeroId[] }` (≤ 3, owned, distinct)            | `{ team }`.                                                                                                                                                                                                                                                                                         |
| POST   | `/troops/train`      | `{ k: 'shield'\|'lance'\|'bow', tier: 0–3, n }`       | `TrainQueue` `{ k, t, n, startAt, endAt, totalMs }`. Needs a War Camp. Tiers unlock with its level. `n` is clamped to the camp's batch size.                                                                                                                                                        |
| POST   | `/troops/heal`       | `{}`                                                  | `HealQueue` `{ tr, n, startAt, endAt, totalMs }`. Heals every wounded troop the infirmary can take.                                                                                                                                                                                                 |
| POST   | `/afk/collect`       | `{}` + `Idempotency-Key`                              | `{ loot, hours }`. Loot since the last collect, capped at `pacing.afkMaxHours` (12 h in production).                                                                                                                                                                                                |
| POST   | `/gear/upgrade`      | `{ slot }` + `Idempotency-Key`                        | `{ slot, lvl }`. Costs alloy and coal (the last level also costs gems).                                                                                                                                                                                                                             |
| POST   | `/pets/feed`         | `{ id }`                                              | `{ id, lv }`. Costs pet food.                                                                                                                                                                                                                                                                       |
| POST   | `/pets/adopt`        | `{ id }` + `Idempotency-Key`                          | `{ id }`. Gem price from content. The Frost Owl is not for sale: it arrives at Chief Lv.5.                                                                                                                                                                                                          |
| POST   | `/pets/skill`        | `{ id }` + `Idempotency-Key`                          | `{ id, reward?, tailwind?, warcry? }`. Fox: Forage (wood and coal). Hound: Warcry for the next world battle. Owl: Tailwind (marches arrive in M4).                                                                                                                                                  |
| POST   | `/skins/buy`         | `{ id }` + `Idempotency-Key`                          | `{ id }`. Wears the skin. Gift-only skins (Ember Lord) answer `skin_gift_only`; legendary skins (bundles, M10) `skin_bundle_only`.                                                                                                                                                                  |
| POST   | `/skins/wear`        | `{ id }`                                              | `{ id }`. Pine adds the gathering bonus to harvest reports.                                                                                                                                                                                                                                         |
| POST   | `/heroskins/buy`     | `{ id }` + `Idempotency-Key`                          | `{ id }`. A hero outfit (M10) for gems at the `ARMY.heroSkins` price; the hero puts it on. `hero_not_owned` before the hero is recruited, `skin_owned` when bought.                                                                                                                                 |
| POST   | `/heroskins/wear`    | `{ hero, id \| null }`                                | `{ hero, id }`. Puts on a bought outfit of that hero (`skin_not_owned`, `bad_request` for another hero's), or `null` for their own clothes. The worn outfit adds its Hero Power bonus.                                                                                                              |
| POST   | `/boosts/buy`        | `{ id, n: 1–10 }` + `Idempotency-Key`                 | `{ id, held }`. Combat boost items (M10) for gems at the `ARMY.boosts` price. At most 99 of an item (`boost_full`).                                                                                                                                                                                 |
| POST   | `/boosts/use`        | `{ id }` + `Idempotency-Key`                          | `{ id, kind, v, until }`. Starts the item's timed bonus (troop attack, troop health or Chief damage). One boost per kind: the same item adds time up to 24 h (`boost_max_time`), a stronger one replaces a weaker one, a weaker one waits (`boost_stronger_active`); `boost_none` without the item. |
| POST   | `/build/speedup`     | `{ slot: 'train'\|'heal', kind }` + `Idempotency-Key` | `{ ok }`. Same kinds and gem price as buildings. The queue then finishes in the same request when it reaches zero.                                                                                                                                                                                  |
| POST   | `/city/skill`        | `{ id: 'ult' }`                                       | `{ id, hero, until }`. The leader's ultimate (18 s cooldown): Oren refuels the furnace, Dax takes 60 s off every build and research, Lyra cures the sick.                                                                                                                                           |

Rules:

- **Bodies** are the intent without `t` (`armyIntentBody`), validated with zod. Unknown keys are
  dropped.
- **Randomness:** recruits and expedition battles draw from a fresh server seed (`rngFor(seed, …)`).
  The audit row stores the seed, so a draw can be replayed. Without an `Idempotency-Key` they
  answer 400 `idempotency_required`. A retry with the same key replays the stored result and never
  draws again.
- **Idempotent intents:** the gem- and loot-spending intents (`ARMY_IDEMPOTENT`: AFK collect, gear,
  pet adopt and skill, skin buy, boost buy and use) store their result when an `Idempotency-Key` is
  sent.
- **Combat boosts (M10)** count in every fight the moment it is fought: `armyBonus` adds the running
  attack and health boosts (beasts, PvP raids and defence, rallies) and `chiefDamageMul` the Chief
  one (city hits, and the Colossus damage cap at the fight's start and end).
- **Queues:** training and healing end on server time inside the lazy tick. Each end emits
  `timer.done` (kind `train` / `heal`) and `army.trained` / `army.healed`. The BullMQ worker
  schedules a job at `endAt`, so the push arrives without a request.
- **Energy** regenerates by 1 every `pacing.energyRegenSec` (90 s) up to `army.energyCap`
  (VIP-dependent).
- **Chief XP:** after every request, city progress (stats, quests, building levels) becomes Chief
  XP. Rewards with `xp` add to it too. A level-up grants gems and alloy, emits `chief.level`, and
  writes a `chief.level` audit row (`ref: L<lv>`). At Lv.5 the Frost Owl joins, and an owl mail
  (`mail.owl.title` / `mail.owl.body`) is sent.
- **Big chests** in harvest reports also give shards of the current banner hero.
- **Audit:** each spend or grant writes one row. The reason is the intent type
  (`heroes.recruit`, `expedition.battle`, `troops.train`, …), and the delta is the wallet change.
  Chief level-up rewards are not in that delta: they have their own row.

`SyncPayload.army` is an `ArmyWire`: `ArmyData` without the XP bookkeeping, plus `banner`,
`bannerEndsAt`, `energyCap` and the `power` breakdown (`chiefPower`). `heroes` and `leaderHeroId`
are derived from it. `items` (boost items held) and `boosts` (the running boost per kind,
`{ v, until }`) arrived in M10.

Army errors answer **409** with the shared `ArmyError` code. A malformed request (`bad_request`)
answers 400.

## World map (M4)

Every rule lives in the shared world module (`packages/shared/src/world`). The server runs the same
actions as local mode, on its own clock, with server seeds that are never sent to clients.

**States.** A state is a world-map shard: `sectorsX × sectorsY` sectors (12 × 12 by default),
each the size of the prototype's map (2600 × 1900), with up to 16 city slots around each sector's
centre. Terrain, object positions and city slots are generated from the state seed
(`sectorDefs(seed, sx, sy)`), so the client draws the map itself. Only live object state is stored
(`WorldObject`: units left, respawn time, occupant, Titan HP; a row appears the first time a march
needs the object). New cities fill the newest open state from the centre outwards (one of the first
three free slots); a full state closes and the next one opens. Cities from before M4 get a slot on
their first request.

**`SyncPayload.world`** is a `WorldWire`:
`{ stateId, seed, sectorsX, sectorsY, home, slot, slots, speed, marches, sites, story, arts, fish,
baitMax, baitAt, cast }`. `marches` are `MarchWire` (a `March` without its seed), with absolute
server times: `t0` sent, `ta` arrival, `tw` work done, `tb0`/`tb` return start/end, and `st`
(`out`, `work`, `back`). `sites` are the player's five personal frontier sites.
`cast` is an open fishing cast (species and bite time, no seed), or null.

| Method | Path               | Body                                                                             | Result                                                                                                                                                                                                                                                                                                                                                                             |
| ------ | ------------------ | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/world/view`      | query `x, y, w, h` (box ≤ 9000 × 7000)                                           | `WorldViewBody`: `{ serverNow, stateId, objs: WorldObjWire[], cities: CityTile[] }` for every sector the box touches. Sector views are cached for 15 s (Redis `wv:<state>:<sx>.<sy>`) and dropped when a march changes them. Abandoned starter cities (chief not seen for 3 days, furnace below Lv.5) are left out; a chief without a name is shown as `Chief NNNN` by the client. |
| POST   | `/march/send`      | `{ k: 'gather'\|'beast'\|'dig'\|'explore', tid, n?, hero? }` + `Idempotency-Key` | `{ march }`. `tid` is an object id (`"sx.sy.n3"`) or `site:<chapter>`. Gather and beast choose troops by type (`n`, highest tier first). Dig and explore send 10 scouts.                                                                                                                                                                                                           |
| POST   | `/march/recall`    | `{ id }`                                                                         | `{ march }` heading home. A gathering march keeps what it has gathered so far.                                                                                                                                                                                                                                                                                                     |
| POST   | `/story/choose`    | `{ ch, choice }` (+ optional `Idempotency-Key`)                                  | `StoryChoiceResult`: `{ reward, art, effect, next }`. City effects apply at once (full furnace, survivors, Hope); perks are permanent.                                                                                                                                                                                                                                             |
| POST   | `/fishing/cast`    | – + `Idempotency-Key`                                                            | `{ id, fish, at, biteAt }`. One bait. The species is rolled now.                                                                                                                                                                                                                                                                                                                   |
| POST   | `/fishing/resolve` | `{ id, ok }` + `Idempotency-Key`                                                 | `CatchResult`: `{ fish, ok, reward, art }`. A catch faster than `biteAt + minReelMs() − 300 ms` is refused (`too_fast`). Casts lapse after 90 s.                                                                                                                                                                                                                                   |
| POST   | `/fishing/bait`    | – + `Idempotency-Key`                                                            | +5 bait for 30 gems.                                                                                                                                                                                                                                                                                                                                                               |

**Marches resolve on server time.** Every request ticks the city and settles marches in time order
(arrival, battle, work, return). The timer worker also runs each march's next stage at its exact
time and pushes events. A march locks the world objects it touches (after the player's own city
row), so two players cannot take the same units or kill the same camp:

- A march that finds its node taken or empty, or its camp or mound gone, turns back
  (`march.updated` with `why`).
- A gathering march reserves its load at the node on arrival. The node regrows 180 s after it
  empties.
- Beast fights happen on arrival. The report is mailed (`report.new`) and the camp respawns after
  120 s. Spoils come home with the troops.
- Scouts that reach a frontier site make its chapter ready (`story.found`, plus a story mail with
  `scene`). Choosing a chapter mails the next lead.
- The Frost Owl's Tailwind (`/pets/skill { id: 'owl' }`) brings every march on the road in at once
  (`result.tailwind` = marches sped up).

Audit rows: `march.send` (seed, target, troops, hero), `world.march` (loot and artifacts brought
home), `story.choose`, `fishing.cast` (seed, species), `fishing.catch`, `fishing.bait`.

World errors answer **409**: `march_slots_full`, `already_there`, `no_troops`,
`not_enough_troops`, `march_cap`, `hero_busy`, `needs_alliance` (the Ice Titan needs an alliance
rally, M5), `bad_target`, `node_depleted`, `beast_gone`, `dig_gone`, `need_scouts`, `site_locked`,
`needs_furnace`, `march_not_found`, `already_returning`, `story_done`, `story_not_ready`,
`no_bait`, `no_cast`, `cast_expired`, `too_fast`, `hut_required`, `view_too_big`.

## Alliance (M5)

Rules live in the shared alliance module (`packages/shared/src/alliance`); the server persists them
(`apps/server/src/game/alliance.ts`, `rally.ts`). Alliances belong to a state, and only cities of
that state can join. Membership: R5 leader, R4 officers, R1–R3 members, 50 members at most.

**`SyncPayload.alliance`** (`AllianceSync`): membership (`id`, `tag`, `name`, `rank`), tech levels
(`tech`, zeros outside an alliance), donations (`don`, `donAt`, `donMax`, `donRegenSec`), unclaimed
`gifts`, requests I can help (`helpable`) and when HELP ALL is ready (`helpReadyAt`), my open
requests (`myHelps`), rallies today (`rallies: { today, limit }`, limit null = unlimited),
`joinedOnce`, and the Frost Colossus (`colossus: { n, at, best, cap }`).

| Method | Path                    | Body                                      | Result                                                                                                                                            |
| ------ | ----------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/alliance/list`        | query `q` (tag or name, optional)         | `{ alliances: AllianceSummary[] }`: the state's alliances, strongest first (50 at most).                                                          |
| GET    | `/alliance/me`          | –                                         | `AllianceMeBody`: `{ alliance, members, helps, rallies }` (nulls and empty lists outside an alliance). No city lock.                              |
| POST   | `/alliance/create`      | `{ tag, name, desc?, lang? }` + key       | `AllianceResultBody` `{ alliance, gems? }`. The first membership ever pays 50 gems once (founding or joining).                                    |
| POST   | `/alliance/join`        | `{ id }` + key                            | `AllianceResultBody` `{ alliance, gems? }`.                                                                                                       |
| POST   | `/alliance/leave`       | – (optional key)                          | `{ alliance: null, disbanded? }`. A leaving leader hands R5 to the strongest member; the last member out disbands it.                             |
| POST   | `/alliance/kick`        | `{ playerId }`                            | `AllianceMeBody`. R4+ removes lower ranks.                                                                                                        |
| POST   | `/alliance/rank`        | `{ playerId, rank }`                      | `AllianceMeBody`. Leader only; rank 5 hands over the leadership (the old leader becomes R4).                                                      |
| GET    | `/alliance/chat`        | query `before` (message id, optional)     | `ChatPageBody` `{ messages, more }`, newest last, 50 per page. System lines have `from: null`, an i18n `key` and `params`.                        |
| POST   | `/alliance/chat`        | `{ text }`                                | `{ message: ChatWire }` (not an intent: no city lock). The socket also takes `{ "type": "chat", "text": "…" }`. 120 characters; 5 lines per 10 s. |
| POST   | `/alliance/help`        | – + key                                   | `HelpAllResultBody` `{ helped, gems, coins }`: one help on every member request I have not helped yet. 60 s cooldown.                             |
| POST   | `/alliance/gifts/claim` | – + key                                   | `GiftClaimResultBody` `{ n, reward }`: opens every waiting gift (10–30 gems each, a 5-min speed-up at 50%).                                       |
| POST   | `/alliance/donate`      | `{ tech }` + key                          | `DonateResultBody` `{ tech, wood, coins, levelUp, techs }`.                                                                                       |
| POST   | `/alliance/shop`        | `{ id }` + key                            | `AllianceShopResultBody` `{ id, reward, shieldUntil }`. Paid in alliance coins; `sh` is a 2 h Peace Shield.                                       |
| POST   | `/rally/start`          | `{ tid, n, hero? }` + key                 | `RallyResultBody` `{ rally, march }`. `tid` is the titan (`"sx.sy.titan"`).                                                                       |
| POST   | `/rally/join`           | `{ id, n, hero? }` + key                  | `RallyResultBody`.                                                                                                                                |
| POST   | `/march/recall`         | `{ id }` of a rally march still gathering | `{ march }`: the troops come home at once; the leader's recall cancels the rally for everyone. After the gather: `rally_marching`.                |
| POST   | `/colossus/finish`      | `{ n, dmg }` + key                        | `ColossusFinish` `{ n, dmg, clamped, tier, reward, best }`.                                                                                       |

"key" = `Idempotency-Key` header, required (400 `idempotency_required` without it).

**Help requests.** A build or research that starts while the player is in an alliance asks for help
(+10 alliance coins, at most 100 a day). Helpers only increment the request row; the owner's next
transaction applies the cuts before its tick (each help: 5% of the timer's total, +2% per Mutual
Aid level, at least 10 s), and a timer job ticks the owner right away. No transaction locks
another player's city. A timer that finishes or is sped up closes or updates its request. HELP ALL
pays 1 gem per request helped and 10 coins, up to 60 helps a day; helping past the cap still works.

**Rallies.** The leader's troops wait for the gather (`pacing.rallyGatherSec`: 60 s in production),
then every member's troops reach the titan together at the leader's travel time and come home at
their own speed. The battle runs once, under the `Rally` row lock and then the titan's object lock,
in whichever member's transaction reaches the arrival first (a request or a march job). Every
member's city applies the stored result to its own march: its share of the losses (wounded to the
infirmary), a report mail (`mail.report.rally.title`, `report.kind = 'rally'`) and the tier reward
on return. A kill levels the titan up at full HP and sends every member one gift. Rallies started
or joined count against `pacing.titanRalliesPerDay` (3 in production); leaving while gathering
gives the rally back.

**Frost Colossus.** The schedule is per city: armed once the quest chain reaches quest 11 (the first
fight starts at most 240 s later), each fight lasts 60 s, then `pacing.colossusIntervalSec`
follows (4 h in production). The client fights it and reports its damage. The server accepts a
finish from 5 s before the end to 120 s after it, caps the damage at `colossus.cap` (everything the
city could deal at its fastest), grants the tier reward once and keeps the best damage (the
alliance board). A missed fight rolls over.

**Lock order:** the player's City row → march objects → the Alliance row → help requests and rallies
→ the titan's object. Messages for other players are sent after commit.

Audit rows: `alliance.create`, `alliance.join`, `alliance.firstJoin`, `alliance.leave`,
`alliance.kick`, `alliance.rank`, `alliance.donate`, `alliance.shop`, `alliance.shop.item`,
`alliance.help`, `alliance.helpRequest`, `alliance.gifts` (count and seed), `rally.start` /
`rally.join` (seed, troops, hero), `rally.leave`, `colossus.finish`, `colossus.damage` (sent,
accepted, clamped, tier). Rally loot is audited with the march's return (`world.march`).

Alliance errors answer **409**: `not_in_alliance`, `already_in_alliance`, `alliance_gone`,
`alliance_full`, `wrong_state`, `bad_tag`, `bad_alliance_name`, `tag_taken`, `name_taken`,
`not_allowed`, `not_member`, `bad_rank`, `chat_empty`, `chat_rate`, `help_cooldown`,
`nothing_to_help`, `no_gifts`, `no_donations`, `not_enough_wood`, `tech_max`, `bad_tech`,
`bad_item`, `not_enough_coins`, `rally_limit`, `rally_exists`, `rally_gone`, `rally_closed`,
`already_in_rally`, `rally_marching`, `not_titan`, `colossus_locked`, `colossus_live`,
`colossus_gone`, `bad_damage`.

## PvP and rankings (M6)

Rules live in `packages/shared/src/pvp` (raid battle, plunder, protection, arena, seasons) and the
raid march in the shared world module. The server side is `apps/server/src/game/pvp.ts` (raids,
scouting, shield), `arena.ts`, `boards.ts` (leaderboards and seasons) and `ranks.ts` (sorted sets).

**`SyncPayload.pvp`** (`PvpSync`): `shieldUntil` (Peace Shield), `newbieUntil` (0 once given up),
`incoming` raids (`IncomingRaid`: attacker, start point, `t0`, `ta`, troop count) and recent
`scouts` (target id → when). World-map city tiles carry the chief's `id`, alliance `tag` and
`protectedUntil` (shield or newbie protection).

| Method | Path               | Body                           | Result                                                                                                                                        |
| ------ | ------------------ | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/scout`           | `{ playerId }` + key           | `ScoutResultBody` `{ report, mailId }`: 30 meat; the army at home, stock, watchtowers and power. The target gets a `mail.scouted.title` mail. |
| POST   | `/raid/send`       | `{ playerId, n, hero? }` + key | `RaidSendResultBody` `{ march, raidId }`: a `pvp` march to the target's city. Sending ends my own shield and newbie protection.               |
| POST   | `/march/recall`    | `{ id }` of a raid march       | `{ march }`: before the arrival only (`raid_arrived` after it); the target's warning goes away.                                               |
| POST   | `/shield/activate` | – + key                        | `ShieldResultBody` `{ shieldUntil }`: 120 gems, 2 h, added on top of a shield already up.                                                     |
| GET    | `/rank/:board`     | `power`, `alliance`, `arena`   | `RankBody` `{ board, season, endsAt, stateId, rows, me, rewards }`: the top 50 and my row (my alliance's on the alliance board).              |
| GET    | `/arena`           | –                              | `ArenaBody`: season, points, rank, wins, losses, tickets (and regeneration), team, team power and the three offered opponents.                |
| POST   | `/arena/refresh`   | –                              | `ArenaBody` with a new list; at most once every 5 s (`refresh_cooldown`).                                                                     |
| POST   | `/arena/battle`    | `{ i }` + key                  | Intent `{ result: ArenaBattleResultBody, state }`: `{ win, chance, delta, points, reward, opp, team, teamPow, anim, arena }`. One ticket.     |

**Targets.** Scouts and raids reach cities of my own state only, never my own alliance, and never a
protected city: a Peace Shield or the 3-day newbie protection (`newbieUntil`, from account creation;
given up by the first raid I send). Shielded or protected targets answer `target_protected`.

**Raids.** `/raid/send` writes my march and a `Raid` row (troops, hero and troop bonus at send),
warns the defender (`raid.incoming`) and queues a timer job on the defender's city at the arrival.
The defender's own transaction (that job, or any request of theirs after the arrival) fights the
raid against the troops at home with their defence bonus plus 5% per watchtower level. The
defender's dead go 80% to the infirmary, the attacker's 50%. The winner's plunder is at most 35%
of each resource and no more than the march can carry. The defender's transaction stores the
result on the row, mails a `def` report and queues a job on the attacker. The attacker's march
waits for the result, then turns home with the plunder, a `pvp` report and, for a win, 60 Chief XP
and 12 alloy. A shield raised before the arrival sends the raid home untouched
(`note: 'shielded'`). Tailwind does not speed up a raid's way out. No transaction locks two
cities: raid rows are locked after the City row, in id order.

**Leaderboards.** Redis sorted sets: `lb:power:<state>` (each saved city updates its Chief power),
`lb:alliance:<state>` (rebuilt from SQL at most once a minute) and `lb:arena:<season>`
(cross-state, updated by every fight). A board whose marker is gone is rebuilt from the database.
Without Redis the same sets live in memory.

**Seasons.** Weekly, from Monday 2026-01-05 00:00 UTC (`seasonOf`). The worker closes the
previous season every 10 minutes, and arena requests close it before touching points. One
transaction per board writes a `LeaderboardSnapshot` (unique per state, board and season; top 100) and the reward mails (`mail.season.title`, gems attached, deduplicated per board and season).
Chief power is snapshotted when the season closes.

**Arena.** Every player's row keeps a defence snapshot (team and power), updated on their own arena
requests. The offered list takes the closest real teams around 0.8×, 1× and 1.22× my team power
(within 0.7–1.45× of each target); generated teams fill the gaps. A fight rolls the prototype
chance on a server seed: a win gives 18–32 points, 10 gems and Chief XP, a loss costs 6–12 points
(never below 0). A real defender moves by half the attacker's change the other way. Tickets: 5,
one back every `pacing.arenaTicketRegenSec` (2 h in production). A new list follows every fight.
Points reset the first time a row is used in a new season.

Audit rows: `pvp.scout`, `pvp.shield`, `raid.send`, `raid.recall`, `raid.defend`, `raid.shielded`,
`arena.battle` (seed, chance, deltas), `arena.win` (reward). Raid loot is audited with the march's
return (`world.march`).

PvP errors answer **409** (`bad_board` 400, `target_not_found` 404): `cannot_attack_self`,
`same_alliance`, `target_protected`, `other_state`, `raid_arrived`, `no_tickets`, `bad_opponent`,
`refresh_cooldown`, `no_team`.

## Shop and live ops (M7)

Rules live in `packages/shared/src/live` (purchases and perks, first top-up, offers, Frost Pass,
Hall of Chiefs, Frost Festival, Lucky Wheel) and the content in `packages/content/src/shop.ts` and
`live.ts`. The server side is `apps/server/src/game/live.ts` (views, perks), `game/iap.ts` (grant
and refund), `iap/verify.ts` (Apple and Google), `push/push.ts`, `routes/shop.ts` and
`routes/live.ts`. The player's live progress is the `PlayerMeta.live` JSON (`LiveData`), rolled
over to the current UTC day, week (Monday) and Pass season (28 days from 2026-01-05) at the start
of every city transaction, before the request changes anything.

**`SyncPayload.live`** (`LiveSync`): `firstTopUp` (0 never paid, 1 gift waiting, 2 claimed), the
`offer` on screen (`{ id, until }` or null), `passXp`, `passClaimable`, `hallPoints`,
`hallClaimable`, `wheelFree` and `fundClaimable` (Growth Fund milestones ready, M10). `perks.passPrem`
is Frost Pass Premium for the current season.

| Method | Path                 | Body                                                     | Result                                                                                                                                                                                                   |
| ------ | -------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/shop`              | –                                                        | `ShopBody` `{ products, vip, firstTopUp, firstTopUpGift, monthlyUntil, offer, fund }`: every product with its store id (`sku`) and `owned`; `fund` is the Growth Fund `{ on, got[], furnaceLvl }` (M10). |
| POST   | `/iap/validate`      | `{ platform: 'apple' \| 'google', sku, receipt }`        | Intent `{ result: PurchaseResultBody, state }`: `{ product, reward, duplicateGems, vipPts, vip, firstTopUp, replay, skin?, boosts? }` (`skin` and `boosts`: what an M10 bundle added).                   |
| POST   | `/firsttopup/claim`  | – + key                                                  | Intent `FirstTopUpResultBody` `{ reward, skin: 'ember', pet: 'hound' }`, once, after any purchase.                                                                                                       |
| POST   | `/fund/claim`        | `{ i }` + key (**required**)                             | Intent `{ reward: { g }, view: FundBody }`: Growth Fund milestone `i` (`FUND.milestones`), once the fund is bought and the furnace has reached its level.                                                |
| POST   | `/offers/trigger`    | `{ trigger }`                                            | Intent `OfferResultBody` `{ offer }`: `fire_out`, `storm_start`, `builders_busy`, `not_enough_gems`, `expedition_loss`; null when not shown.                                                             |
| GET    | `/pass`              | –                                                        | `PassBody` `{ season, endsAt, xp, tier, xpPerTier, premium, free[], prem[] }` (each tier `{ reward, claimed }`).                                                                                         |
| POST   | `/pass/claim`        | `{ track: 'free' \| 'prem', i }` + key                   | Intent `{ reward, view: PassBody }`.                                                                                                                                                                     |
| GET    | `/hall`              | –                                                        | `HallBody` `{ theme, day, resetsAt, points, milestones[], top, me }`: today's leaders of my state.                                                                                                       |
| POST   | `/hall/claim`        | `{ i }` + key                                            | Intent `{ reward, view }`.                                                                                                                                                                               |
| GET    | `/festival`          | –                                                        | `FestivalBody` `{ week, endsAt, tokens, items[] }` (each `{ id, cost, limit, bought, reward, skin, owned }`).                                                                                            |
| POST   | `/festival/buy`      | `{ id }` + key                                           | Intent `{ reward, view }` (the outfit goes to `army.skins`).                                                                                                                                             |
| GET    | `/wheel`             | –                                                        | `WheelBody` `{ free, cost, paidLeft, segments[] }`: each segment's reward, colour and **odds**.                                                                                                          |
| POST   | `/wheel/spin`        | – + key                                                  | Intent `WheelSpinResultBody` `{ i, reward, cost, wheel }`: the day's free spin, then 50 gems (30 paid spins a day).                                                                                      |
| POST   | `/push/register`     | `{ platform, token, tzOffsetMin, locale, off[], quiet }` | `{ ok }`: this device's push token and switches (the latest account to register a token owns it).                                                                                                        |
| POST   | `/push/unregister`   | `{ token }`                                              | `{ ok }` (sign-out).                                                                                                                                                                                     |
| POST   | `/analytics/batch`   | `{ events: [{ name, at, props? }] }` (≤ 50)              | `{ accepted, dropped }`: names outside `ANALYTICS_EVENTS` are dropped; 600 a player an hour. Strings ≤ 1,500, cut to 100 (`error`: `msg` 300, `stack` 1,500).                                            |
| POST   | `/iap/notify/apple`  | `{ signedPayload }` (no auth)                            | App Store Server Notifications v2: `REFUND` / `REVOKE` take the purchase back.                                                                                                                           |
| POST   | `/iap/notify/google` | Pub/Sub push `?token=<GOOGLE_RTDN_TOKEN>` (no auth)      | Play real-time developer notifications: a voided purchase takes the purchase back.                                                                                                                       |
| GET    | `/live/config`       | –                                                        | `{ offers, wheel, festival, hall, motd }`: the admin switches (booleans) and the message of the day (null when none or expired).                                                                         |

**Purchases.** The client buys through StoreKit 2 or Play Billing and sends the store's proof: on
iOS the signed transaction (JWS), on Android the purchase token. The client should tie purchases
to the account: StoreKit `appAccountToken` = the player id; Play `obfuscatedAccountId` = SHA-256
hex of the player id. A proof tied to another account answers `receipt_other_account`: the
client leaves that store transaction open, so the account that bought it gets it when it signs in
again (Google refunds it after three days if nobody does). A transaction already granted to another
player answers `receipt_used`, and the client finishes it. The server checks
the proof with the store before it grants anything:

- Apple: the JWS `x5c` chain must end in Apple Root CA - G3 (pinned by SHA-256,
  `APPLE_ROOT_CA_SHA256`), with Apple's marker extensions on the intermediate and leaf; the ES256
  signature, bundle id, product id and revocation are checked.
- Google: the token is looked up with the Play Developer API (`purchaseState` 0; 2 answers
  `receipt_pending`). After the grant commits the purchase is consumed, or acknowledged for
  one-time products. The worker retries unfinished ones every hour; Play refunds purchases left
  unfinished for three days.
- Store sandbox purchases (TestFlight, App Review, Play license testers) are accepted with
  `IAP_ALLOW_SANDBOX=1` and stored with `env: 'sandbox'`. `IAP_TEST_MODE=1` (never in production)
  accepts `test:<id>` receipts.

One `Purchase` row per store transaction (`platform` + `storeTxId`) makes the grant idempotent: a
retry, a second device or a restore replays the first result with `replay: true`. A product
already owned (Welcome Pack, Second Builder, this season's Pass) is never lost: its reference price
comes back as gems at 2 a US cent (`duplicateGems`). VIP points: 1 per US cent of the
reference price, so every country earns the same. The first purchase makes the first top-up gift
claimable. A refund takes back the VIP points, the perk (Monthly Card: its 30 days) and the gems
granted, as far as the balance allows; the rest is written to the audit (`gemsShort`).

**M10 products.**

- **Legendary outfit bundles** (`bundle.phoenix`, `bundle.winterking`, `bundle.stormcaller`,
  `bundle.frostempress`, `bundle.sunforge`, `bundle.shadowfang`, one-time): gems, combat
  boost items, and the outfit, added to `army.skins` and worn. A bundle whose outfit is owned
  already comes back as gems.
- **War Chest** (`warchest`, repeatable): gems and 11 boost items.
- **Daily Deal** (`daily`, consumable): once per UTC day (`LiveData.deal`, reset at the day's
  rollover); a second one the same day comes back as gems.
- **Growth Fund** (`fund`, one-time): grants nothing at once. It turns on `LiveData.fund`, after
  which `/fund/claim` pays 300–1,400 gems at furnace Lv.3, 5, 7, 9, 11, 13 and 15 (5,000 in all).
  The fund never rolls over.
- **Boost items** granted by a purchase are capped at 99 held per item.
- **Refunds:**
  - a bundle's outfit is removed (the default outfit is worn if it was on);
  - the boost items still held are taken back;
  - a refunded fund stops paying.

**Offers.** The client reports the moment; the server checks what it can (the furnace is out, a
storm is on, every builder is busy) and paces offers: one on screen at a time, for
`pacing.offerShowSec` (90 s demo, 30 min production), and the same offer again only after
`pacing.offerCooldownSec` (240 s demo, 24 h production). The Second Builder offer never shows to
a player who owns it. Buying an offer after it left the screen still grants it.

**Frost Pass.** 20 tiers of 100 XP, a free and a premium track. XP is counted from the city's
counters since the season started (`PASS.xp`: build 5, research 30, kill 2, rescue 10, storm 120,
Colossus 100, quest 60, expedition win 25, arena win 15, 1 per 10 troops trained).

**Hall of Chiefs.** One theme a UTC day (the prototype's rotation), scored from the day's first
request: City Builder, War Drills, Beast Hunt, Provider, Hero Day. Five milestones a day. The day's
board per state is the Redis set `lb:hall:<state>:<day>` (two days), written after each commit.

**Frost Festival and Lucky Wheel.** Festival stock resets every Monday 00:00 UTC; prices are in
festival tokens. The wheel's odds come from the GAME_DATA weights and are returned by `GET /wheel`;
every roll is audited with its seed.

**Push.** FCM HTTP v1 (iOS through FCM's APNs bridge). Categories `raid` (a raid set off for my
city), `storm` (the storm warning when the furnace is under a quarter full), `timers` (a building
or research finished while away), `alliance` (a Titan rally started), `events` (18:00 on the
device after 12 h away: the day's Hall theme and the free spin). Each device can switch categories
off; quiet hours 22:00–08:00 on the device's clock hold everything but `raid`; 6 a day outside
`raid`; one per category per 15 minutes. Tokens FCM reports as unregistered are deleted.

Audit rows: `iap.<product>` (items), `iap.purchase` (with `skin` and `boosts` for M10 bundles),
`iap.refund`, `fund.claim` (ref: the milestone), `firsttopup`,
`firsttopup.gift`, `offer.shown`, `pass.free` / `pass.prem`, `hall.milestone`, `festival.buy`,
`festival.item`, `festival.skin`, `wheel.spin` (gems), `wheel.prize`, `wheel.roll` (seed, segment).
Analytics rows the server writes itself: `purchase_complete`, `refund`, `wheel_spin`, and
`day_active` (at account creation and on each later UTC day's first city request: the DAU and
retention source).

**Admin switches.** While an event is switched off in the dashboard, `/wheel/spin`,
`/festival/buy` and `/hall/claim` answer `event_closed` (409); the views still answer and Hall
points keep counting. With offers off, `/offers/trigger` answers `{ offer: null }`. Each API
process reads the switches at most 30 s late.

Shop errors: `unknown_product` (400), `receipt_invalid` (400), `receipt_pending`, `receipt_used`,
`receipt_other_account`,
`store_unavailable` (503), `already_owned`, `nothing_to_claim`, `already_claimed`,
`pass_tier_locked`, `premium_required`, `milestone_locked`, `sold_out`, `not_enough_tokens`,
`not_enough_gems`, `wheel_limit`, `event_closed`, `fund_locked`, `fund_lv_locked` (409 unless noted).

## Admin (M7)

For the live-ops dashboard (`apps/admin`), which calls these from its own server. Admins are
configured in `ADMIN_USERS` (scrypt hashes). The admin token is separate from player tokens
(`ADMIN_JWT_SECRET`, audience `thawline-admin`, 12 hours): neither works in place of the other,
and an admin removed from `ADMIN_USERS` is refused at once. Every change writes an `AdminAudit`
row (`admin`, `action`, `target`, `params`).

| Method | Path                         | Body / query                                                        | Result                                                                                                                                                                                                                                                                                 |
| ------ | ---------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/admin/login`               | `{ name, password }` (rate limited per IP)                          | `{ token, name }`; `admin_login_failed` (401). Audited as `login`.                                                                                                                                                                                                                     |
| GET    | `/admin/kpi`                 | `?days=1..90` (14), `&sandbox=true` to count store-tester purchases | `{ days[], topSpenders[], questFunnel[] }`. Each day (UTC, newest first): `dau`, `installs`, `revenueIdr`, `payers`, `purchases`, `d1`, `d7`, `d30`.                                                                                                                                   |
| GET    | `/admin/errors`              | `?days=1..90` (7), `&sort=count\|last`, `&limit=1..200` (100)       | `{ days, sort, from, total, players, distinct, groups[] }`: client `error` events of the last `days` × 24 h by `where` + `msg`; each group `{ where, msg, count, players, firstSeen, lastSeen, stack, builds[], platforms[] }` (latest stack, top 3 builds and platforms).             |
| GET    | `/admin/funnel`              | `?days=1..90` (7)                                                   | `{ days, from, to, tutorialQuests, starters, steps[], daily[], retention }`: new players (first `session_start` in the last `days` UTC days), the tutorial steps they reached, D1 / D7 return (below).                                                                                 |
| GET    | `/admin/players`             | `?q=` name (contains), player id or device id                       | `{ players[] }` (25 at most, last seen first).                                                                                                                                                                                                                                         |
| GET    | `/admin/players/:id`         | –                                                                   | `{ player, purchases[], audits[], adminActions[] }` (store tokens left out; sign-ins as booleans).                                                                                                                                                                                     |
| POST   | `/admin/players/:id/ban`     | `{ banned, reason }`                                                | `{ ok }`. A ban deletes every refresh token (access tokens run out within `JWT_ACCESS_TTL`); sign-in answers `banned`.                                                                                                                                                                 |
| POST   | `/admin/players/:id/delete`  | `{ confirm: 'DELETE', reason }`                                     | `{ ok, appleRevoked }`: the same deletion as `/account/delete`, for a request made on the web page or to support. `appleRevoked`: null (no Apple token), true, or false (ask the player to remove THAWLINE under Apple ID settings). Audited as `delete` (id, reason, `appleRevoked`). |
| POST   | `/admin/players/:id/rename`  | `{ name, reason }`                                                  | `{ ok }`: forces a name (the city, the arena board and the alliance follow). Audited as `rename` (`from`, `to`, `reason`).                                                                                                                                                             |
| POST   | `/admin/players/:id/mail`    | `{ title, body, reward \| null }`                                   | `{ mailId }`: a mail with attachments (`w c m g a t s5 s60 pf tok bait`, each bounded).                                                                                                                                                                                                |
| POST   | `/admin/broadcast`           | `{ title, body, reward \| null, stateId \| null, ttlDays }`         | `{ sent, key }`: one mail per player (of one state, or all), in batches of 1,000.                                                                                                                                                                                                      |
| GET    | `/admin/purchases`           | `?limit=1..200`                                                     | `{ purchases[] }`, newest first.                                                                                                                                                                                                                                                       |
| GET    | `/admin/reports`             | `?status=open\|dismissed\|actioned\|all&limit=1..200`               | `{ reports[] }` with `reporterName`, `targetName`, `targetBanned` and `targetReports` (open reports on the target). Open: oldest first.                                                                                                                                                |
| POST   | `/admin/reports/:id/resolve` | `{ status: 'dismissed' \| 'actioned', resolution }`                 | `{ resolved }`: closes this report and every open report of the same thing. Audited as `report.<status>`. `report_not_found` (404).                                                                                                                                                    |
| POST   | `/admin/chat/:id/delete`     | `{ reason }`                                                        | `{ ok }`: deletes an alliance chat line; members get `alliance.chat.deleted`. Audited as `chat.delete` with the text. `message_not_found` (404).                                                                                                                                       |
| GET    | `/admin/config`              | –                                                                   | `{ values }`: `offers`, `wheel`, `festival`, `hall` (`{ enabled }`), `motd` (`{ text, until }`), `words` (`{ extra[] }`, M8), `client` (`{ minVersion: { ios, android, web } }`, M8).                                                                                                  |
| PUT    | `/admin/config/:key`         | `{ value }`                                                         | `{ values }` after the change.                                                                                                                                                                                                                                                         |
| GET    | `/admin/audit`               | `?limit=1..200`                                                     | `{ actions[] }`, newest first.                                                                                                                                                                                                                                                         |

Retention `dN` is the share of that day's installs with a `day_active` event N days later; it is
null until that day has passed. Revenue sums the reference USD prices (in cents, `revenueCents`) of granted purchases
(`env = production`, plus `sandbox` and `test` with `sandbox=true`). Errors: `admin_token_invalid`
(401), `player_not_found` (404), `bad_request` (400).

Funnel `steps[]`: `{ step, players, ofStarters, drop }` for tutorial quests 1..`TUTORIAL_QUESTS`; a
player counts at every step up to the furthest `tutorial_step` they reported, and `drop` is the share
lost since the step before (step 1: since the first session). `daily[]` (newest first): `day`,
`newPlayers`, `d1Players`, `d7Players`, `d1`, `d7` (back with a `session_start` the next day / 7 days
later; null until that day has passed); `retention` `{ d1, d7 }` weights the days by new players.

## WebSocket `/ws?token=<accessToken>`

Browsers cannot set headers on a WebSocket, so the access token goes in the query. A bad token
closes the socket with code **4401**; the client refreshes its token and reconnects. Send the
text frame `ping` to get `{ type: 'pong', serverNow }`; the client does this every 25 s through
proxies. The socket also takes alliance chat lines, `{ "type": "chat", "text": "…" }`; a
refused line answers `{ type: 'error', code }`. Messages (`PushMessage`):

| `type`                                                     | When                                                                     |
| ---------------------------------------------------------- | ------------------------------------------------------------------------ |
| `hello`                                                    | On connect, with `serverNow`.                                            |
| `city.updated`                                             | After any intent on this player (other devices re-sync).                 |
| `timer.done`                                               | A build, research, training or healing finished (from the timer worker). |
| `storm.start` / `storm.end`                                | Storm edges, with level and reward.                                      |
| `survivor.rescued`, `quest.done`, `furnace.out`, `offline` | City events from a tick.                                                 |
| `march.updated` / `march.done`                             | A march changed stage (`why` when it turned back) / came home with loot. |
| `report.new`, `story.found`, `mail.new`                    | A battle report was mailed, scouts found a chapter, a new mail arrived.  |
| `alliance.chat`                                            | A chat line (`{ message: ChatWire }`), including my own.                 |
| `alliance.chat.deleted`                                    | A moderator deleted a chat line (`{ id }`): drop it from the log.        |
| `alliance.help`                                            | Members helped my timers (`{ from, n }`); a re-sync shows the cut.       |
| `alliance.updated`                                         | Membership, rank or tech changed (`reason`).                             |
| `alliance.gift`                                            | Gifts arrived (`{ n }`).                                                 |
| `rally.updated`                                            | A rally started, changed members, was cancelled or resolved.             |
| `raid.incoming` / `raid.cancelled`                         | A raid set off for my city (`{ raid: IncomingRaid }`) / was recalled.    |
| `raid.defended`                                            | My city fought a raid (`{ id, raided, from, lost }`), with its report.   |
| `city.scouted`                                             | Someone scouted my city (`{ by: { name, tag } }`).                       |

Fan-out uses Redis pub/sub (`thaw:p:<playerId>`) across API instances, or an in-process hub when
`REDIS_URL` is empty.

## Error codes

Codes by area:

- **Auth:** `token_missing`, `token_invalid`, `refresh_invalid`, `refresh_expired`,
  `refresh_reused`, `id_token_invalid`, `provider_disabled`, `identity_in_use`, `banned`,
  `account_gone`.
- **Resources:** `not_enough_resources`, `not_enough_gems`, `not_enough_items`,
  `not_enough_points`.
- **Buildings:** `builders_busy`, `already_building`, `max_level`, `plot_locked`, `plot_frozen`,
  `not_a_plot`, `building_not_found`, `no_timer`, `not_free_yet`.
- **Pylons:** `pylon_limit`, `pylon_needs_thaw`, `pylon_too_close`, `pylon_too_close_furnace`,
  `pylon_blocked`.
- **Research:** `lab_required`, `lab_level_required`, `already_researching`, `unknown_research`.
- **Laws:** `law_cooldown`, `law_blocked`, `law_in_force`, `unknown_law`.
- **Survivors:** `unknown_job`, `survivor_not_found`.
- **Quests:** `quest_not_current`, `quest_incomplete`, `quest_not_skippable`, `no_more_quests`.
- **Tasks and achievements:** `unknown_task`, `task_incomplete`, `not_enough_points`,
  `unknown_tier`, `unknown_achievement`, `achievement_incomplete`, `already_claimed`,
  `nothing_to_claim`.
- **Sign-in:** `signin_tomorrow`, `signin_complete`.
- **Mail:** `mail_not_found`, `mail_expired`.
- **City state:** `unknown_chest`, `cooldown`, `no_fuel`, `city_not_found`.
- **Heroes and army (409):** `hero_not_owned`, `hero_max_level`, `hero_max_stars`,
  `not_enough_tomes`, `not_enough_shards`, `bad_team`, `no_team`, `no_energy`, `camp_required`,
  `tier_locked`, `train_busy`, `heal_busy`, `nothing_to_heal`, `nothing_to_collect`, `gear_max`,
  `not_enough_alloy`, `not_enough_pet_food`, `pet_locked`, `pet_owned`, `pet_not_owned`,
  `pet_max_level`, `skin_owned`, `skin_not_owned`, `skin_gift_only`, `skin_bundle_only`, `boost_none`,
  `boost_full`, `boost_stronger_active`, `boost_max_time`; `idempotency_required` (400).
- **World (409):** see [World map](#world-map-m4).
- **Alliance (409):** see [Alliance](#alliance-m5).
- **PvP (409):** see [PvP and rankings](#pvp-and-rankings-m6).
- **Shop and live ops:** see [Shop and live ops](#shop-and-live-ops-m7).
- **Account and moderation:** `name_not_allowed` (400), `cannot_report_self`,
  `cannot_block_self`, `block_limit`, `report_limit` (429), `message_not_found` (404); see
  [Moderation](#moderation-m8).
- **Admin:** see [Admin](#admin-m7); also `report_not_found` (404).
- **Generic:** `bad_request`, `rate_limited`, `update_required` (426), `internal`.
