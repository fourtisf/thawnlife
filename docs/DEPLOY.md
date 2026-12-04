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

## 0. One command (`infra/scripts/deploy-vps.sh`)

`deploy-vps.sh` does §2–§5 and §6 in one go, and it is safe on a VPS that already hosts other sites.
With it, the game is served at the domain itself rather than at `play.`:

| Host               | Serves                                     |
| ------------------ | ------------------------------------------ |
| `<domain>`, `www.` | the web build at `/`, the legal pages      |
| `api.<domain>`     | the API (REST + `/ws`)                     |
| `admin.<domain>`   | the dashboard (basic auth + its own login) |

DNS first: an A record for `@`, `api` and `admin` (and `www` as an A or a CNAME to `@`) with the
VPS's IP. Then, as root:

```bash
curl -fsSL https://raw.githubusercontent.com/fourtisf/thawnlife/HEAD/infra/scripts/deploy-vps.sh -o deploy-thawline.sh
```

```bash
DOMAIN=thawline.example LE_EMAIL=you@example.com bash deploy-thawline.sh
```

What it does, and what it leaves alone:

- It installs only the packages that are missing (git, Nginx, certbot, PostgreSQL, Redis). It
  never upgrades or removes anything.
- It uses the system Node when it is 22 or newer. Otherwise it puts Node 22 in
  `/opt/thawline-node` and leaves the system Node alone. pnpm and PM2 are installed in the
  `deploy` user's home.
- It runs the API, the worker and the dashboard as `deploy`, under that user's own PM2 (systemd
  unit `pm2-thawline`). Another PM2 on the server is not touched.
- It picks free ports for the API and the dashboard: 4000 and 3000 when free, the next free ones
  otherwise. The ports are kept in `.env` as `API_PORT` / `ADMIN_PORT`, and
  `infra/ecosystem.config.cjs` reads them.
- On the first run it creates:
  - the `thawline` database role and database (a random password);
  - `.env` with fresh JWT and admin secrets, Redis db 7, and the URLs and CORS origins for the
    domain;
  - a dashboard login, `ops` with a random password, saved in `/root/thawline-admin.txt` (the
    same password for the basic auth and the dashboard).
- It adds `thawline-site.conf`, `thawline-api.conf` and `thawline-admin.conf` (from
  `infra/nginx/`). Every map and upstream name in them is prefixed `thawline_`. If `nginx -t` fails
  with them, it removes them again, so the other sites keep working.
- It asks Let's Encrypt for the hosts that already point at the server, and warns about the
  others.
- It adds the nightly backup and PM2 log rotation (§5.7, §5.9).

Run the same command again to update: it pulls, then builds, migrates and reloads (no downtime). It
keeps `.env` and the Nginx files certbot edited. After filling `LEGAL_*` in `.env` (§5.8), run it
again to publish the privacy and terms pages. To check on the processes and read their logs:

```bash
thawline-pm2 status
```

```bash
thawline-pm2 logs --lines 100
```

The build needs about 2 GB of free memory: on a smaller VPS, add swap first.

**Email accounts.** Players can create an account with their email and a password, and log in to
it on any device. The game emails a 6-digit code to check the address and to set a new password,
so the API needs a mailbox to send from (for example `support@<domain>` in Hostinger Email). Make
the mailbox, check that the domain's MX, SPF and DKIM records are set (Hostinger's Email → DNS
page shows them), then run the command again with the mailbox password. Read the password without
it landing in the shell history:

```bash
read -rs SMTP_PASS && export SMTP_PASS
```

```bash
bash /srv/thawline/infra/scripts/deploy-vps.sh
```

```bash
unset SMTP_PASS
```

It saves `SMTP_HOST` (default `smtp.hostinger.com`), `SMTP_PORT` (465), `SMTP_USER`
(`support@<domain>`; set `SMTP_USER` to use another address), `SMTP_PASS` and `MAIL_FROM` in
`.env`. Until then the account screen says email accounts are not ready, and guests keep playing as
before.

Once the mailbox is set, the script also turns on `VITE_ACCOUNT_REQUIRED=1`: the web build's start
screen asks for an account (CREATE ACCOUNT or LOG IN) before play, and the browser keeps the session,
so a returning player goes straight in. The city a guest already has on that browser becomes their
account's. The phone apps keep guest play (App Store 5.1.1). Set `VITE_ACCOUNT_REQUIRED=0` in `.env`
and run the script again to let guests play on the web too.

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
- `APPLE_CLIENT_IDS` (iOS bundle id / Services ID) and `GOOGLE_CLIENT_IDS` (the web and iOS
  OAuth client ids, §7.5) for Sign in with Apple / Google.
- Sign in with Apple token revocation (Apple requires it for account deletion):
  - In the Apple Developer account, Keys → + → enable **Sign in with Apple** for the app's
    primary App ID, and download `AuthKey_<KEYID>.p8` (it downloads only once).
  - Copy it to the server (e.g. `/etc/thawline/AuthKey.p8`, owner `deploy`, mode 600).
  - Set `APPLE_TEAM_ID`, `APPLE_SIGNIN_KEY_ID` and `APPLE_SIGNIN_KEY` (that path).
  - Set `TOKEN_ENC_KEY` to `openssl rand -base64 32`. It seals the stored Apple tokens: keep it
    with the database backups' secrets. If it is lost or changed, deletion can no longer revoke
    older tokens; the player can still remove THAWLINE under Apple ID → Sign in with Apple.
  - Without these four the server still signs players in with Apple; it just keeps no token. The
    admin player page's deletion answer (`appleRevoked`) says whether Apple accepted the revoke.
- In-app purchases (M7):
  - `APPLE_BUNDLE_ID` (the iOS bundle id). Purchases are checked against Apple Root CA - G3,
    pinned in `APPLE_ROOT_CA_SHA256`. To check the pin, download
    `https://www.apple.com/certificateauthority/AppleRootCA-G3.cer` and compare
    `openssl x509 -inform der -in AppleRootCA-G3.cer -noout -fingerprint -sha256` with the
    default in `apps/server/src/config.ts`.
  - `GOOGLE_PACKAGE_NAME` and `GOOGLE_SERVICE_ACCOUNT`: the path of a service-account key file
    (`chmod 600`, owned by `deploy`). In Play Console, grant the account "View financial data" and
    "Manage orders and subscriptions".
  - `GOOGLE_RTDN_TOKEN` (`openssl rand -hex 24`): the Pub/Sub push subscription for Play
    real-time developer notifications points at
    `https://api.YOURDOMAIN.com/iap/notify/google?token=<GOOGLE_RTDN_TOKEN>`.
  - App Store Connect → App Information → App Store Server Notifications (Version 2), production
    and sandbox URL: `https://api.YOURDOMAIN.com/iap/notify/apple`.
  - `IAP_ALLOW_SANDBOX=1` keeps TestFlight, App Review and Play license-tester purchases working
    (stored as `env = sandbox`, left out of revenue). Never set `IAP_TEST_MODE` in production; the
    API refuses to start with it.
  - Create the products in both stores with the ids from `GET /shop` (`thawline.<id>`, dots as
    underscores: `thawline.offer_coal`). `thawline.starter` and `thawline.builder` are
    non-consumable; everything else is consumable.
- Push (M7): `FCM_PROJECT_ID` and `FCM_SERVICE_ACCOUNT` (a key file of a service account with the
  "Firebase Cloud Messaging API Admin" role). Upload the APNs auth key in the Firebase console so
  iOS devices get pushes through FCM. Without these the server only keeps pushes in memory.
- Admin dashboard (M7): `ADMIN_USERS`, comma-separated `name:scrypt:<salt>:<hash>` entries, and
  `ADMIN_JWT_SECRET` (`openssl rand -hex 48`; the API refuses to start in production with admins
  and the dev default). Make an entry without the password reaching the shell history:

  ```bash
  read -rs PW; printf '%s' "$PW" | pnpm --filter @thawline/server admin:hash ops; unset PW
  ```

  Remove a line from `ADMIN_USERS` and restart the API to lock that admin out (their token stops
  working at once). The dashboard reads `ADMIN_API_URL` (default `http://127.0.0.1:4000`) and calls
  the API from its own server process; the browser only holds an httpOnly session cookie.

For email accounts, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM` (the
mailbox the codes come from; see §0).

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
  (`thaw-seasons` queue). Closing is idempotent, so a second worker is safe. It sends the pushes
  for finished buildings and research, storm warnings (M7), and every hour (`thaw-live` queue)
  finishes Google purchases the API could not, deletes analytics older than 90 days and sends the
  18:00 nudge.
- `thawline-admin`: the admin dashboard (Next.js on `127.0.0.1:3000`). It signs in against the
  API (`POST /admin/login`) and keeps the 12-hour admin token in an httpOnly cookie. Nginx basic
  auth stays in front of it as a second lock.

The API stays correct without the worker, because every request runs the lazy tick first (marches
included). Without the worker, pushes are lost and a finished march holds its node until its owner
next makes a request. Redis also caches world-map sector views for 15 s (`wv:*` keys) and holds the leaderboards
(`lb:*` sorted sets, M6); losing either only costs database reads, since boards are rebuilt from
PostgreSQL (the day's Hall of Chiefs board, `lb:hall:*`, refills as players play). Arena requests close a finished season themselves when the worker has not yet. Logs: `sudo -u deploy pm2 logs thawline-api --lines 100`.

### 5.5 Nginx for api and admin

```bash
for s in api admin; do sed 's/thawline\.example/YOURDOMAIN.com/g' /srv/thawline/infra/nginx/$s.conf > /etc/nginx/sites-available/thawline-$s.conf; ln -sf /etc/nginx/sites-available/thawline-$s.conf /etc/nginx/sites-enabled/; done
```

```bash
htpasswd -c /etc/nginx/.thawline_admin ops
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

### 5.8 Legal and support pages (M8)

The store listings and the game link to `https://play.YOURDOMAIN.com/privacy`, `/terms`,
`/delete-account` and `/support` (sources in `infra/www/legal`, English and Indonesian on one
page). Fill in the publisher's details in `.env`; quote values with spaces:

```bash
LEGAL_EMAIL=support@YOURDOMAIN.com
LEGAL_COMPANY="Your Studio Name"
LEGAL_ADDRESS="Street 1, Jakarta 12345, Indonesia"
LEGAL_DATA_REGION="Singapore"
```

Then publish (the same script as the web build). It refuses to publish a page with an unfilled
`{{placeholder}}`, and dates the pages from the last commit that changed them:

```bash
cd /srv/thawline && sudo -u deploy infra/scripts/publish-play.sh /var/www/thawline
```

```bash
for p in privacy terms delete-account support; do curl -s -o /dev/null -w "$p %{http_code}\n" https://play.YOURDOMAIN.com/$p; done
```

Have the texts reviewed by a lawyer for the launch countries before the first public release
(see `docs/COMPLIANCE.md`).

### 5.9 Log retention

The privacy policy promises request logs are kept at most 14 days. Nginx on Ubuntu already rotates
daily and keeps 14 (`/etc/logrotate.d/nginx`). Rotate PM2's logs the same way:

```bash
sudo -u deploy pm2 install pm2-logrotate
```

```bash
sudo -u deploy sh -c "pm2 set pm2-logrotate:retain 14 && pm2 set pm2-logrotate:rotateInterval '0 0 * * *' && pm2 set pm2-logrotate:max_size 100M && pm2 set pm2-logrotate:compress true"
```

Backups keep `BACKUP_KEEP_DAYS` (14) days, on the VPS and on the `BACKUP_REMOTE` copy: a deleted
account is gone from every copy within 14 days, as the privacy policy says.

### 5.10 Load test before launch

`apps/server/scripts/loadtest.mjs` signs in synthetic guests and plays a weighted mix of requests
(sync, harvest reports, mail, world view, rankings, renames, city peeks), optionally with a
WebSocket each, and prints p50 / p95 / p99 per route. It exits 1 when p95 or the error share is over
budget. Run it against a **staging copy** (its own database and Redis db, never production: it
creates real players), with the rate limits raised on that server, for example
`RATE_LIMIT_PER_MIN=100000 AUTH_RATE_LIMIT_PER_MIN=100000`:

```bash
node apps/server/scripts/loadtest.mjs --url http://127.0.0.1:4300 --users 200 --duration 120 --ws --p95 300
```

Results on the development container (one API process, PostgreSQL and Redis on the same machine)
are in `docs/progress/M8.md`: 200 players made about 175 requests/s with p95 under 80 ms, and one
API process tops out near 240 requests/s. Size `API_INSTANCES` from the VPS's own run: one
instance per spare CPU core, leaving one for PostgreSQL.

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

`pm2 reload` restarts the API cluster one instance at a time (no downtime). Each instance stops
taking new connections on `SIGTERM`, finishes the requests in flight, closes its sockets (clients
reconnect to the other instance) and exits within 7 s, before PM2's 8 s `kill_timeout`. Migrations run
before the reload, so each one must work with both the old and the new code: add columns as
nullable or with defaults, and drop them one release later. Never run `prisma migrate reset` or
`migrate dev` on the VPS: they can drop data.

## 7. Mobile builds

The Capacitor 8 projects are committed in `apps/game/android` and `apps/game/ios`
(`apps/game/README.md`). The store builds load the same web client as `play.<domain>/app/`,
bundled into the app, so `.env` on the build machine must hold the production `VITE_API_URL`
(`https://api.YOURDOMAIN.com`). The API's `CORS_ORIGINS` must keep `capacitor://localhost` (iOS)
and `https://localhost` (Android).

Build machines: Node 22 and pnpm; JDK 21 and the Android SDK with platform 36 (Android Studio
installs both); a Mac with Xcode 26 for iOS. CI (`.github/workflows/native.yml`) proves both
projects build on every client change, but store builds are signed on a trusted machine.

### 7.1 Push (Firebase Cloud Messaging)

1. Create a Firebase project. Add an Android app `com.fourtis.thawline` and an iOS app with the
   same bundle id.
2. Put `google-services.json` in `apps/game/android/app/` and `GoogleService-Info.plist` in
   `apps/game/ios/App/App/`. Both are git-ignored. Without them the apps run, and pushes stay off.
3. Upload the APNs auth key (Apple Developer → Keys, with Apple Push Notifications service) in
   Firebase → Project settings → Cloud Messaging. The iOS app trades its APNs token for an FCM
   token (`AppDelegate.swift`), so the server sends to both platforms through FCM.
4. Server: `FCM_PROJECT_ID` and `FCM_SERVICE_ACCOUNT` (§5.2).

### 7.2 Version

`apps/game/package.json` `version` (x.y.z) is the version players see and the one the build
sends in `X-Client`. For each release:

1. Raise it, and set the same value as `MARKETING_VERSION` in Xcode (target App → General →
   Version). `pnpm --filter @thawline/game test` fails when the two differ.
2. Android's `versionCode` must grow with every upload: pass `-PversionCode=<n>`.
3. Once the new build is live in both stores and most players have it, raise admin → Live config
   → Minimum app version, so older builds get the "update the game" screen (426).

### 7.3 Android (Google Play)

Make the upload key once, on the trusted machine, and keep it and its passwords in the team's
password manager (Play App Signing holds the real signing key):

```bash
keytool -genkeypair -v -keystore ~/keys/thawline-upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
```

Build the bundle (`apps/game/android/app/build/outputs/bundle/release/app-release.aab`):

```bash
pnpm --filter @thawline/game cap:sync
```

```bash
cd apps/game/android && THAWLINE_KEYSTORE=~/keys/thawline-upload.jks THAWLINE_KEY_ALIAS=upload THAWLINE_KEYSTORE_PASSWORD='…' THAWLINE_KEY_PASSWORD='…' ./gradlew bundleRelease -PversionCode=1
```

Upload it in Play Console → Testing → Internal testing first. The app targets API 36, the level
Play asks of new apps and updates. Its permissions are internet, notifications, vibration,
billing and FCM's own; the store listing, Data safety and content rating answers are in
`STORE.md` and `COMPLIANCE.md`.

### 7.4 iOS (App Store)

1. Apple Developer: App ID `com.fourtis.thawline` with **Sign in with Apple**, **Push
   Notifications** and **In-App Purchase**. App Store Connect: the app record, the products
   (§5.2), the age rating and privacy answers (`COMPLIANCE.md`).
2. Google Sign-In on iOS: create an iOS OAuth client for the bundle id in Google Cloud, then set
   the target's `GOOGLE_REVERSED_CLIENT_ID` build setting (Xcode → target App → Build Settings,
   "User-Defined") to its reversed client id (`com.googleusercontent.apps.…`). Add the client id to
   the API's `GOOGLE_CLIENT_IDS`.
3. Build and open Xcode:

   ```bash
   pnpm --filter @thawline/game cap:ios
   ```

4. Target App → Signing & Capabilities: choose the team (automatic signing). The entitlements
   (`App.entitlements`) and the privacy manifest (`PrivacyInfo.xcprivacy`) are already in the
   project.
5. Product → Archive, then Distribute App → App Store Connect. Before the first submission open
   the archive's privacy report (Organizer → right-click the archive → Generate Privacy Report)
   and check that it matches `COMPLIANCE.md`.
6. Test through TestFlight (sandbox purchases need `IAP_ALLOW_SANDBOX=1` on the API, §5.2).

### 7.5 Sign-in, legal links and the update screen (client build)

The app builds bundle these from `.env` on the build machine (`.env.example`):

- **Sign in with Google** (Settings → Account → LINK, and the start screen's "Sign in with
  Google"). In the Google Cloud project, create:
  - a **Web** OAuth client: its id is `VITE_GOOGLE_WEB_CLIENT_ID`;
  - an **Android** OAuth client for `com.fourtis.thawline` with the SHA-1 of the Play App Signing
    key (Play Console → Test and release → App integrity), and another with the upload key's SHA-1
    (`keytool -list -v -keystore ~/keys/thawline-upload.jks -alias upload`) for builds you sideload;
  - the **iOS** client of §7.4: its id is `VITE_GOOGLE_IOS_CLIENT_ID`.

  Add the web and iOS client ids to the API's `GOOGLE_CLIENT_IDS` (Android's identity tokens are
  issued to the web client). With `VITE_GOOGLE_WEB_CLIENT_ID` empty the game shows no Google
  button.

- **Sign in with Apple** needs no client setting: iOS only, the App ID capability (§7.4) and
  `APPLE_CLIENT_IDS=com.fourtis.thawline` on the API. Android offers Google only (Apple's Android
  flow needs a web redirect the game does not run).
- **Legal links** (start screen, Settings → Account): `VITE_LEGAL_URL=https://play.YOURDOMAIN.com`.
  Left empty, the build uses `VITE_API_URL` with `api.` swapped for `play.`.
- **Update screen**: `VITE_APP_STORE_URL` is the App Store page (`https://apps.apple.com/app/id…`,
  from App Store Connect → App Information → Apple ID) the iOS build opens on a 426; Android opens
  the Play listing of `com.fourtis.thawline`; the web build reloads.

Check on a device before each store submission: link Google (and Apple on iOS) in Settings →
Account, reinstall, then "Sign in with …" on the start screen brings the city back.
