# THAWLINE

Free-to-play snow-survival city builder for iOS and Android. Heat thaws the world: the furnace
melts a frozen tile grid and reveals trees, coal, survivors and treasure.

| Path               | What                                                                                                                        |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `apps/game`        | Client: Vite + TypeScript + PixiJS v8, wrapped with Capacitor 6 (iOS/Android/web)                                           |
| `apps/server`      | Server-authoritative API: Fastify + Prisma + PostgreSQL 16 + Redis 7 + BullMQ + WebSocket                                   |
| `apps/admin`       | Live-ops dashboard: Next.js 14 App Router                                                                                   |
| `packages/shared`  | Formulas, battle sim, march math, seeded RNG: the same code runs on client and server                                       |
| `packages/content` | Typed config generated from `docs/GAME_DATA.json`, pacing profiles, story text, i18n                                        |
| `infra`            | Nginx confs, PM2 ecosystem, docker-compose for local Postgres/Redis, backup scripts                                         |
| `docs`             | `HANDOFF.md` (spec), `GAME_DATA.json`, `Thawline.html` (prototype v0.7), `DEPLOY.md`, `API.md`, `BALANCING.md`, `progress/` |

## Quick start

```bash
corepack enable && pnpm install
```

```bash
pnpm db:up            # Postgres 16 + Redis 7 in Docker (or use local services)
```

```bash
cp .env.example .env
```

```bash
pnpm dev              # game on :5173, api on :4000, admin on :3000
```

Checks (the same ones CI runs):

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

```bash
pnpm --filter @thawline/game e2e
```

Change balance numbers in `docs/GAME_DATA.json`, then regenerate the typed config:

```bash
pnpm content:gen
```

Deployment: see [`docs/DEPLOY.md`](docs/DEPLOY.md). Milestone notes: [`docs/progress/`](docs/progress).
