# Claude Code prompt — THAWLINE production build

Copy everything below the line into Claude Code, opened in an empty folder that contains `HANDOFF.md`, `GAME_DATA.json` and `Thawline.html` (put them in `docs/`).

---

You are building **THAWLINE**, a free-to-play snow-survival city builder for iOS and Android, from a finished HTML prototype. Work autonomously, milestone by milestone, and keep going without asking unless you are truly blocked (missing credentials or a decision that cannot be undone).

## Read first

1. `docs/HANDOFF.md`: the full product and technical specification. It is the source of truth for scope, architecture, milestones and acceptance criteria.
2. `docs/GAME_DATA.json`: every balance table and content list (buildings, research, heroes, troops, battle model, world, gear, pets, skins, tasks, events, laws, story text, fishing, alliance, economy, quests). Convert it into typed config in `packages/content`. Never hard-code numbers that exist there.
3. `docs/Thawline.html`: the playable prototype (v0.7). Open it in a browser and play it. Use `window.THAW` to jump to screens. It defines the **look, feel, animation and UX** you must match. Port its procedural sprite painters (`makeSprite` blocks), its gather animation (`toolPose`, `impactGather`, `drawToolArms`), its heat/thaw grid, its world-map renderer and its CSS design language. The rendering code may be studied and ported. The architecture (a global state object, string-built HTML, localStorage, client-side timers and RNG) must **not** be copied.

## Stack (do not change)

- Monorepo: pnpm workspaces + Turborepo, TypeScript strict everywhere, ESLint + Prettier, Vitest, Playwright.
- `apps/game`: Vite + TypeScript + **PixiJS v8**, wrapped with **Capacitor 6** for iOS and Android (also builds for web). HUD can be DOM (reuse the prototype CSS: navy glass panels, ember-orange primary, ice-blue secondary, Inter + Cinzel fonts embedded, **no black-and-gold, no light backgrounds**).
- `apps/server`: **Fastify** + **Prisma** + **PostgreSQL 16** + **Redis 7** + **BullMQ** + `@fastify/websocket`. Server-authoritative. Lazy simulation from timestamps.
- `apps/admin`: **Next.js 14** App Router live-ops dashboard.
- `packages/shared`: formulas, battle simulation, march math and reward tables used by BOTH client and server (deterministic, seeded RNG, unit-tested).
- `packages/content`: typed game config generated from `GAME_DATA.json`, story text, i18n (EN now, ID later).
- Deploy target: Hostinger VPS with Nginx + PM2 (provide `infra/nginx/*.conf`, `infra/ecosystem.config.cjs`, `infra/docker-compose.dev.yml`, `.env.example`, backup script).

## Order of work

Follow the milestones in HANDOFF §8 exactly. For each milestone:

1. Write a short plan in `docs/progress/M<n>.md`.
2. Implement it.
3. Add tests: unit tests for every formula you port (compare against values in `GAME_DATA.json`) and the battle model (replicate prototype outcomes), API tests for every endpoint, and Playwright smoke tests for the web build.
4. Run lint, typecheck and tests until green.
5. Commit with a clear message.
6. Update `docs/progress/M<n>.md` with what was done, how to verify it, and any deviation.

**Start with M0:** scaffold the monorepo, set up CI (GitHub Actions: lint, typecheck, test, build), local Postgres/Redis via docker-compose, and **deploy the prototype as-is** as a static site (`infra/nginx/play.conf` serving `docs/Thawline.html` as `index.html`, with gzip and long cache for the file) so the owner can share a playtest link immediately. Give the exact VPS commands in `docs/DEPLOY.md`.

**Then M1 (client parity):** the city must look and feel like the prototype side by side. That includes the Chief's chop and mine animation (wind-up, strike, hit-stop, recoil, tree sway, notch, fall), flying resource icons into HUD pills, thaw edges, night lighting, snow, the HUD layout (phone portrait layout plus the scaled layout for everything else) and audio. Target 60 fps on mid-range Android.

## Rules

- The server owns resources, timers, troops, marches, battles, loot, gacha rolls, fishing rolls and purchases. The client sends intents and renders optimistically. Hand-gathering is reported in batches and validated with plausibility caps (see HANDOFF §5.3).
- Every reward/claim/purchase endpoint is idempotent (idempotency key or unique constraint) and writes an audit row.
- Gacha odds are visible in the UI before every pull. IAP only through Apple and Google (RevenueCat or native), and items are granted only after server-side validation.
- Heroes and pets never follow the Chief on the city map (explicit owner decision).
- Use production pacing from HANDOFF §7, not the prototype's demo speeds. Keep all pacing values in `packages/content` so live-ops can tune them.
- Keep the UI English-first with all strings in i18n files.
- When something in HANDOFF is ambiguous, choose the option closest to the prototype's behaviour, note it in the milestone progress file, and continue.

## Definition of done (whole project)

All milestones M0–M8 pass their acceptance criteria. The Android and iOS builds run from `apps/game` with Capacitor. The server and admin are deployable to the VPS with the provided Nginx and PM2 configs. `docs/DEPLOY.md`, `docs/API.md` and `docs/BALANCING.md` are up to date.
