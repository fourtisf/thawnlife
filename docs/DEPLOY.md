# Deploying THAWLINE to the Hostinger VPS

Target: one Ubuntu 22.04/24.04 VPS running Nginx, PM2, PostgreSQL 16 and Redis 7.

| Host             | Serves                                                   | Upstream                                 |
| ---------------- | -------------------------------------------------------- | ---------------------------------------- |
| `play.<domain>`  | Prototype at `/` (M0), PixiJS web build at `/app/` (M1+) | static files in `/var/www/thawline`      |
| `api.<domain>`   | Fastify REST + WebSocket (`/ws`)                         | PM2 `thawline-api` on `127.0.0.1:4000`   |
| `admin.<domain>` | Next.js live-ops dashboard (basic auth)                  | PM2 `thawline-admin` on `127.0.0.1:3000` |

All commands below run on the VPS. Replace `thawline.example` with the real domain and
`<git-url>` with the repository URL.

---

## 1. DNS

At your DNS provider, create **A records** pointing to the VPS IP for `play`, `api` and `admin`
(for example `play.thawline.example`). Wait until `dig +short play.thawline.example` returns the IP.

## 2. Base system (once)

```bash
ssh root@<vps-ip>
```

```bash
adduser --disabled-password --gecos "" deploy && usermod -aG sudo deploy && rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy
```

```bash
apt-get update && apt-get -y upgrade && apt-get install -y git rsync curl ufw nginx certbot python3-certbot-nginx apache2-utils
```

```bash
ufw allow OpenSSH && ufw allow 'Nginx Full' && ufw --force enable
```

Node 22 + pnpm + PM2:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs
```

```bash
corepack enable && corepack prepare pnpm@10.28.0 --activate && npm install -g pm2
```

## 3. Get the code

```bash
mkdir -p /srv/thawline /var/www/thawline && chown deploy:deploy /srv/thawline /var/www/thawline
```

```bash
sudo -u deploy git clone <git-url> /srv/thawline
```

---

## 4. M0: publish the prototype (playtest link)

This needs only Nginx. No database, no Node build.

```bash
cd /srv/thawline && sudo -u deploy infra/scripts/publish-play.sh /var/www/thawline
```

```bash
sed 's/thawline\.example/YOURDOMAIN.com/g' /srv/thawline/infra/nginx/play.conf > /etc/nginx/sites-available/thawline-play.conf
```

```bash
ln -sf /etc/nginx/sites-available/thawline-play.conf /etc/nginx/sites-enabled/thawline-play.conf && nginx -t && systemctl reload nginx
```

```bash
certbot --nginx -d play.YOURDOMAIN.com --redirect --agree-tos -m you@YOURDOMAIN.com --no-eff-email
```

Check it:

```bash
curl -sI https://play.YOURDOMAIN.com/ | grep -iE 'HTTP/|cache-control|content-encoding|etag'
```

```bash
curl -s -H 'Accept-Encoding: gzip' -o /dev/null -w '%{size_download} bytes gzipped\n' https://play.YOURDOMAIN.com/
```

Share `https://play.YOURDOMAIN.com/?v=0.7`. The file is cached for 7 days with an ETag; after
publishing a new prototype, share the link with a new `?v=` value so testers get the fresh copy
immediately.

Update the prototype later:

```bash
cd /srv/thawline && sudo -u deploy git pull && sudo -u deploy infra/scripts/publish-play.sh /var/www/thawline
```

---

## 5. Full stack (M2 onward)

### 5.1 PostgreSQL 16 and Redis 7

```bash
install -d /usr/share/postgresql-common/pgdg && curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc
```

```bash
echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" > /etc/apt/sources.list.d/pgdg.list && apt-get update && apt-get install -y postgresql-16 redis-server
```

```bash
sudo -u postgres psql -c "CREATE USER thawline WITH PASSWORD 'CHANGE_ME_DB_PASSWORD';" -c "CREATE DATABASE thawline OWNER thawline;"
```

Redis listens on localhost only by default. Turn on persistence:

```bash
sed -i 's/^appendonly no/appendonly yes/' /etc/redis/redis.conf && systemctl restart redis-server
```

### 5.2 Environment

```bash
cd /srv/thawline && sudo -u deploy cp .env.example .env && sudo -u deploy chmod 600 .env
```

Edit `.env`:

- `NODE_ENV=production`
- `DATABASE_URL` (with the password above) and `REDIS_URL=redis://127.0.0.1:6379`
- `JWT_SECRET` and `JWT_REFRESH_SECRET` (`openssl rand -hex 48` each; the API refuses to start
  in production with the dev defaults)
- `PUBLIC_API_URL=https://api.YOURDOMAIN.com`
- `VITE_API_URL=https://api.YOURDOMAIN.com`. The web build reads it from this file, which puts
  it in online mode; leave it empty for a local single-player build.
- `CORS_ORIGINS=https://play.YOURDOMAIN.com,capacitor://localhost,https://localhost`
- `ADMIN_API_TOKEN`
- `APPLE_CLIENT_IDS` (iOS bundle id / Services ID) and `GOOGLE_CLIENT_IDS` (OAuth client ids)
  for Sign in with Apple / Google, then the RevenueCat/FCM keys once you have them.

Keep `TRUST_PROXY=loopback`. PM2 binds the API to `127.0.0.1`, so only Nginx reaches it, and
Fastify takes the client IP from the address Nginx appends to `X-Forwarded-For` (rate limits
depend on it).

### 5.3 Build and migrate

```bash
cd /srv/thawline && sudo -u deploy pnpm install --frozen-lockfile && sudo -u deploy pnpm build
```

```bash
cd /srv/thawline/apps/server && sudo -u deploy sh -c 'set -a; . ../../.env; set +a; pnpm db:deploy'
```

### 5.4 PM2

```bash
cd /srv/thawline && sudo -u deploy pm2 start infra/ecosystem.config.cjs --env production && sudo -u deploy pm2 save
```

```bash
env PATH=$PATH:/usr/bin pm2 startup systemd -u deploy --hp /home/deploy
```

```bash
sudo -u deploy pm2 status && curl -s http://127.0.0.1:4000/health
```

PM2 runs three processes:

- `thawline-api`: Fastify cluster, `API_INSTANCES` workers, sharing WebSocket fan-out and rate
  limits through Redis.
- `thawline-worker`: one BullMQ worker. It finishes build, research, training and healing timers
  at their end time, resolves each world-map march stage (arrival, battle, work, return) on time,
  and pushes the events to connected clients. It also resolves raids at their arrival in the
  defender's city (M6), and every 10 minutes closes the previous PvP season on every board
  (`thaw-seasons` queue). Closing is idempotent, so a second worker is safe.
- `thawline-admin`: the admin dashboard.

The API stays correct without the worker, because every request runs the lazy tick first (marches
included). Without the worker, pushes are lost and a finished march holds its node until its owner
next makes a request. Redis also caches world-map sector views for 15 s (`wv:*` keys) and holds the leaderboards
(`lb:*` sorted sets, M6); losing either only costs database reads, since boards are rebuilt from
PostgreSQL. Arena requests close a finished season themselves when the worker has not yet. Logs: `sudo -u deploy pm2 logs thawline-api --lines 100`.

### 5.5 Nginx for api and admin

```bash
for s in api admin; do sed 's/thawline\.example/YOURDOMAIN.com/g' /srv/thawline/infra/nginx/$s.conf > /etc/nginx/sites-available/thawline-$s.conf; ln -sf /etc/nginx/sites-available/thawline-$s.conf /etc/nginx/sites-enabled/; done
```

```bash
htpasswd -c /etc/nginx/.thawline_admin alfa
```

```bash
nginx -t && systemctl reload nginx && certbot --nginx -d api.YOURDOMAIN.com -d admin.YOURDOMAIN.com --redirect --agree-tos -m you@YOURDOMAIN.com --no-eff-email
```

### 5.6 Web build on play.<domain>/app/

`pnpm build` already built the client with `VITE_API_URL` from `.env`. Publish it:

```bash
cd /srv/thawline && sudo -u deploy infra/scripts/publish-play.sh /var/www/thawline
```

Open `https://play.YOURDOMAIN.com/app/`. It shows "Connecting to the valley…", then the start
screen. Add `?local` to the URL to play the offline single-player build instead.

### 5.7 Nightly backups

```bash
mkdir -p /var/backups/thawline && chown deploy:deploy /var/backups/thawline && touch /var/log/thawline-backup.log && chown deploy:deploy /var/log/thawline-backup.log
```

```bash
(sudo -u deploy crontab -l 2>/dev/null; echo "15 3 * * * /srv/thawline/infra/scripts/backup.sh >> /var/log/thawline-backup.log 2>&1") | sudo -u deploy crontab -
```

For off-box copies, install `rclone`, configure a remote as the `deploy` user (`rclone config`),
and set `BACKUP_REMOTE` in `.env` (for example `b2:thawline-backups`).

Restore a dump:

```bash
pg_restore --clean --if-exists --no-owner --dbname="postgresql://thawline:PASSWORD@localhost:5432/thawline" /var/backups/thawline/thawline-<stamp>.dump
```

---

## 6. Routine deploy

```bash
cd /srv/thawline && sudo -u deploy git pull && sudo -u deploy pnpm install --frozen-lockfile && sudo -u deploy pnpm build
```

```bash
cd /srv/thawline/apps/server && sudo -u deploy sh -c 'set -a; . ../../.env; set +a; pnpm db:deploy'
```

```bash
cd /srv/thawline && sudo -u deploy pm2 reload infra/ecosystem.config.cjs --env production && sudo -u deploy infra/scripts/publish-play.sh /var/www/thawline
```

`pm2 reload` restarts the API cluster one instance at a time (no downtime). Migrations run
before the reload, so each one must work with both the old and the new code: add columns as
nullable or with defaults, and drop them one release later. Never run `prisma migrate reset` or
`migrate dev` on the VPS: they can drop data.

## 7. Mobile builds

See `apps/game/README.md` (Capacitor): `pnpm --filter @thawline/game cap:android` on a machine
with Android Studio, `pnpm --filter @thawline/game cap:ios` on a Mac with Xcode.
