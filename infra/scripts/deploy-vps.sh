#!/usr/bin/env bash
# One command to deploy THAWLINE on an Ubuntu/Debian VPS, and to update it later. It is safe next
# to other sites on the same server (docs/DEPLOY.md §0). Run as root:
#
#   curl -fsSL https://raw.githubusercontent.com/fourtisf/thawnlife/HEAD/infra/scripts/deploy-vps.sh -o deploy-thawline.sh
#   DOMAIN=thawline.app bash deploy-thawline.sh
#
# Hosts: DOMAIN and www.DOMAIN serve the game, api.DOMAIN the API, admin.DOMAIN the dashboard.
# Each needs an A (or CNAME) record pointing at this server; the ones that point here get HTTPS.
#
# What it does, and what it leaves alone:
# - installs only missing packages (git, Nginx, certbot, PostgreSQL, Redis); never upgrades or
#   removes anything
# - uses the system Node if it is 22 or newer, else its own copy in /opt/thawline-node (the Node
#   other apps use is not touched); pnpm and PM2 live in the deploy user's home
# - runs the game as the `deploy` user under its own PM2 (systemd unit pm2-thawline)
# - picks free ports for the API and the dashboard (4000 and 3000 when free)
# - first run: creates the database, `.env` with fresh secrets and a dashboard login
#   (/root/thawline-admin.txt); later runs keep them
# - adds three Nginx sites (thawline-*.conf, every name prefixed) and removes them again if
#   `nginx -t` fails, so the other sites keep working
# - later runs: pull, build, migrate, reload with no downtime
#
# Optional: LE_EMAIL (Let's Encrypt expiry notices), BRANCH, REPO, APP_DIR, WEB_DIR, and
# DATABASE_URL / REDIS_URL to use a database or Redis this script did not set up.
#
# Email accounts (sign-up and new-password codes) need a mailbox to send from. On any run, pass its
# password as SMTP_PASS (read it with `read -rs SMTP_PASS && export SMTP_PASS`, so it stays out of
# the shell history) and it is saved in .env; SMTP_USER (default support@DOMAIN), SMTP_HOST
# (default smtp.hostinger.com) and SMTP_PORT (default 465) can change the rest. With a mailbox, the
# web build asks for an account before play (VITE_ACCOUNT_REQUIRED=0 in .env keeps guest play).
set -euo pipefail

REPO="${REPO:-https://github.com/fourtisf/thawnlife.git}"
BRANCH="${BRANCH:-}"
APP_DIR="${APP_DIR:-/srv/thawline}"
WEB_DIR="${WEB_DIR:-/var/www/thawline}"
DEPLOY_USER=deploy
DEPLOY_HOME="/home/$DEPLOY_USER"
ENV_FILE="$APP_DIR/.env"
OWN_NODE=/opt/thawline-node
NODE_MAJOR=22
NODE_BIN=""

say() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!!  %s\033[0m\n' "$*" >&2; }
die() {
  printf '\033[1;31mxx  %s\033[0m\n' "$*" >&2
  exit 1
}

# Commands as the deploy user, with a clean environment and our Node, pnpm and PM2 first on PATH
# (a server behind an HTTP proxy keeps its proxy and CA settings).
as_deploy() {
  local keep=() v
  for v in HTTP_PROXY HTTPS_PROXY NO_PROXY http_proxy https_proxy no_proxy NODE_EXTRA_CA_CERTS; do
    [[ -n "${!v:-}" ]] && keep+=("$v=${!v}")
  done
  runuser -u "$DEPLOY_USER" -- env -i HOME="$DEPLOY_HOME" USER="$DEPLOY_USER" LANG=C.UTF-8 \
    PATH="$DEPLOY_HOME/.local/bin:${NODE_BIN:+$NODE_BIN:}/usr/local/bin:/usr/bin:/bin" \
    NEXT_TELEMETRY_DISABLED=1 "${keep[@]}" "$@"
}
envget() {
  local v=""
  [[ -f "$ENV_FILE" ]] && v="$(grep -m1 "^$1=" "$ENV_FILE" | cut -d= -f2-)" || true
  v="${v%\"}"
  printf '%s' "${v#\"}"
}
envset() {
  if grep -q "^$1=" "$ENV_FILE"; then
    local tmp
    tmp="$(mktemp)" # private (0600): the values are secrets
    awk -v k="$1" -v v="$2" 'index($0, k "=") == 1 { print k "=" v; next } { print }' "$ENV_FILE" > "$tmp"
    cat "$tmp" > "$ENV_FILE" # keeps the file's owner and mode
    rm -f "$tmp"
  else
    printf '%s=%s\n' "$1" "$2" >> "$ENV_FILE"
  fi
}
port_busy() { ss -Hltn "( sport = :$1 )" | grep -q .; }
free_port() {
  local p=$1
  while port_busy "$p" || [[ $p == "${2:-}" ]]; do p=$((p + 1)); done
  printf '%s' "$p"
}
node_major() { "$1" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0; }
pg_port() { { pg_lsclusters --no-header 2> /dev/null || true; } | awk '$4 == "online" { print $3; exit }'; }

[[ $EUID -eq 0 ]] || die "run this as root (sudo -i first)"
command -v apt-get > /dev/null || die "this script is for Ubuntu or Debian"
cd / # the deploy user cannot enter root's home

# A pull may rewrite this file: on a server already set up, pull first, then run the new version.
if [[ -z "${THAWLINE_FRESH:-}" && -d "$APP_DIR/.git" ]] && id -u "$DEPLOY_USER" > /dev/null 2>&1; then
  say "Updating the code"
  as_deploy git -C "$APP_DIR" pull --ff-only
  copy="$(mktemp /tmp/thawline-deploy.XXXXXX)"
  cp "$APP_DIR/infra/scripts/deploy-vps.sh" "$copy"
  THAWLINE_FRESH=1 exec bash "$copy" "$@"
fi
[[ "$0" == /tmp/thawline-deploy.* ]] && rm -f "$0"

DOMAIN="${DOMAIN:-$(envget SITE_DOMAIN)}"
[[ "$DOMAIN" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] ||
  die "set the domain, for example: DOMAIN=thawline.app bash $0"
was="$(envget SITE_DOMAIN)"
[[ -z "$was" || "$was" == "$DOMAIN" ]] || die "this server is set up for $was, not $DOMAIN"

# --- packages -------------------------------------------------------------------------------
say "Packages (installing only what is missing)"
pkgs=(git rsync curl ca-certificates openssl xz-utils nginx apache2-utils)
if ! command -v certbot > /dev/null; then
  pkgs+=(certbot python3-certbot-nginx)
elif dpkg -s certbot > /dev/null 2>&1; then
  pkgs+=(python3-certbot-nginx)
fi
if [[ -z "${DATABASE_URL:-}" && -z "$(envget DATABASE_URL)" && -z "$(pg_port)" ]]; then
  port_busy 5432 && die "something other than a system PostgreSQL listens on 5432: set DATABASE_URL"
  pkgs+=(postgresql)
fi
if [[ -z "${REDIS_URL:-}" ]] && ! port_busy 6379; then pkgs+=(redis-server); fi
missing=()
for p in "${pkgs[@]}"; do dpkg -s "$p" > /dev/null 2>&1 || missing+=("$p"); done
if ((${#missing[@]})); then
  echo "installing: ${missing[*]}"
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends "${missing[@]}"
fi
if [[ " ${missing[*]} " == *" redis-server "* ]] || { [[ -z "${REDIS_URL:-}" ]] && ! port_busy 6379; }; then
  systemctl enable --now redis-server
fi
if [[ " ${missing[*]} " == *" postgresql "* ]]; then systemctl enable --now postgresql; fi

# --- deploy user, Node, pnpm, PM2 -----------------------------------------------------------
say "User '$DEPLOY_USER', Node $NODE_MAJOR, pnpm and PM2"
id -u "$DEPLOY_USER" > /dev/null 2>&1 || useradd --create-home --shell /bin/bash "$DEPLOY_USER"
install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR" "$WEB_DIR" "$DEPLOY_HOME/.local" "$DEPLOY_HOME/.local/bin" /var/backups/thawline
touch /var/log/thawline-backup.log && chown "$DEPLOY_USER:$DEPLOY_USER" /var/log/thawline-backup.log

sys_node="$(command -v node || true)"
if [[ -n "$sys_node" ]] && (($(node_major "$sys_node") >= NODE_MAJOR)) &&
  runuser -u "$DEPLOY_USER" -- "$sys_node" -v > /dev/null 2>&1; then
  NODE_BIN="$(dirname "$(readlink -f "$sys_node")")"
else
  if (($(node_major "$OWN_NODE/bin/node") < NODE_MAJOR)); then
    case "$(dpkg --print-architecture)" in
      amd64) arch=x64 ;;
      arm64) arch=arm64 ;;
      *) die "unsupported CPU: $(dpkg --print-architecture)" ;;
    esac
    tmp="$(mktemp -d)"
    base="https://nodejs.org/dist/latest-v$NODE_MAJOR.x"
    curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
    file="$(grep -oE "node-v$NODE_MAJOR\.[0-9]+\.[0-9]+-linux-$arch\.tar\.xz" "$tmp/SHASUMS256.txt" | head -1)"
    curl -fsSL "$base/$file" -o "$tmp/$file"
    (cd "$tmp" && grep " $file\$" SHASUMS256.txt | sha256sum -c --quiet -)
    rm -rf "$OWN_NODE" && mkdir -p "$OWN_NODE"
    tar -xJf "$tmp/$file" -C "$OWN_NODE" --strip-components=1
    rm -rf "$tmp"
  fi
  NODE_BIN="$OWN_NODE/bin"
fi
echo "node $("$NODE_BIN/node" -v) from $NODE_BIN"

# --- code ----------------------------------------------------------------------------------
say "Code in $APP_DIR"
if [[ -d "$APP_DIR/.git" ]]; then
  [[ "$(stat -c %U "$APP_DIR/.git")" == "$DEPLOY_USER" ]] || chown -R "$DEPLOY_USER:$DEPLOY_USER" "$APP_DIR"
  [[ -n "${THAWLINE_FRESH:-}" ]] || as_deploy git -C "$APP_DIR" pull --ff-only
elif [[ -z "$(ls -A "$APP_DIR")" ]]; then
  as_deploy git clone ${BRANCH:+--branch "$BRANCH"} "$REPO" "$APP_DIR"
else
  die "$APP_DIR is not empty and not a git clone: move it away or set APP_DIR"
fi
as_deploy git --no-pager -C "$APP_DIR" log -1 --format='at %h %s'

pnpm_version="$(grep -oE '"packageManager": *"pnpm@[0-9.]+"' "$APP_DIR/package.json" | grep -oE '[0-9]+\.[0-9]+\.[0-9]+')"
if [[ "$(as_deploy pnpm -v 2> /dev/null || true)" != "$pnpm_version" ]] || ! as_deploy pm2 -v > /dev/null 2>&1; then
  as_deploy npm install -g --prefix "$DEPLOY_HOME/.local" --no-fund --no-audit --loglevel=error "pnpm@$pnpm_version" pm2@6
fi

# --- settings and database (first run only) ------------------------------------------------
if [[ ! -f "$ENV_FILE" ]]; then
  say "First run: database and .env with fresh secrets"
  install -m 600 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR/.env.example" "$ENV_FILE"
  if [[ -z "${DATABASE_URL:-}" ]]; then
    pgp="$(pg_port)"
    [[ -n "$pgp" ]] || die "PostgreSQL is not running (pg_lsclusters shows no online cluster)"
    db_pw="$(openssl rand -hex 24)"
    (cd /tmp && runuser -u postgres -- psql -p "$pgp" -q -v ON_ERROR_STOP=1 -v pw="$db_pw") << 'SQL'
SELECT 'CREATE ROLE thawline LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'thawline')\gexec
ALTER ROLE thawline WITH LOGIN PASSWORD :'pw';
SELECT 'CREATE DATABASE thawline OWNER thawline' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'thawline')\gexec
SQL
    DATABASE_URL="postgresql://thawline:$db_pw@127.0.0.1:$pgp/thawline?schema=public"
  fi
  api_port="$(free_port 4000)"
  admin_port="$(free_port 3000 "$api_port")"
  envset NODE_ENV production
  envset HOST 127.0.0.1
  envset PORT "$api_port"
  envset API_PORT "$api_port"
  envset ADMIN_PORT "$admin_port"
  envset API_INSTANCES "$(($(nproc) >= 4 ? 2 : 1))"
  envset SITE_DOMAIN "$DOMAIN"
  envset PUBLIC_API_URL "https://api.$DOMAIN"
  envset VITE_API_URL "https://api.$DOMAIN"
  envset VITE_LEGAL_URL "https://$DOMAIN"
  envset CORS_ORIGINS "https://$DOMAIN,https://www.$DOMAIN,capacitor://localhost,https://localhost"
  envset DATABASE_URL "$DATABASE_URL"
  envset REDIS_URL "${REDIS_URL:-redis://127.0.0.1:6379/7}"
  envset JWT_SECRET "$(openssl rand -hex 48)"
  envset JWT_REFRESH_SECRET "$(openssl rand -hex 48)"
  envset ADMIN_JWT_SECRET "$(openssl rand -hex 48)"
  envset GOOGLE_RTDN_TOKEN "$(openssl rand -hex 24)"
  envset ADMIN_API_URL "http://127.0.0.1:$api_port"
fi
# --- the mailbox for code emails (any run that is given SMTP_PASS) --------------------------
if [[ -n "${SMTP_PASS:-}" ]]; then
  # .env is read by Node and sourced by sh (migrations): single quotes keep the password literal
  [[ "$SMTP_PASS" != *"'"* && "$SMTP_PASS" != *\\* && "$SMTP_PASS" != *$'\n'* ]] ||
    die "SMTP_PASS cannot hold ' or \\ or a line break: give the mailbox another password"
  smtp_user="${SMTP_USER:-support@$DOMAIN}"
  envset SMTP_HOST "${SMTP_HOST:-smtp.hostinger.com}"
  envset SMTP_PORT "${SMTP_PORT:-465}"
  envset SMTP_USER "$smtp_user"
  envset SMTP_PASS "'$SMTP_PASS'"
  envset MAIL_FROM "'THAWLINE <$smtp_user>'"
  echo "Code emails go out from $smtp_user"
fi
[[ -n "$(envget SMTP_HOST)" ]] ||
  warn "no mailbox in .env: email accounts stay off until you run this again with SMTP_PASS (docs/DEPLOY.md §0)"
# with a mailbox, the web asks for an account before play (VITE_ACCOUNT_REQUIRED=0 keeps guests)
if [[ -z "$(envget VITE_ACCOUNT_REQUIRED)" && -n "$(envget SMTP_HOST)" ]]; then
  envset VITE_ACCOUNT_REQUIRED 1
  echo "The web now asks for an account before play (VITE_ACCOUNT_REQUIRED=0 in .env turns it off)"
fi

API_PORT="$(envget API_PORT)"
API_PORT="${API_PORT:-4000}"
ADMIN_PORT="$(envget ADMIN_PORT)"
ADMIN_PORT="${ADMIN_PORT:-3000}"
echo "API on 127.0.0.1:$API_PORT, dashboard on 127.0.0.1:$ADMIN_PORT"

# a dashboard login (the same password for Nginx's basic auth and the dashboard itself)
if [[ -z "$(envget ADMIN_USERS)" || ! -f /etc/nginx/.thawline_admin ]]; then
  admin_pw="$(openssl rand -base64 24 | tr -d '/+=\n' | cut -c1-20)"
  if [[ -z "$(envget ADMIN_USERS)" ]]; then
    entry="$(printf '%s' "$admin_pw" | as_deploy node "$APP_DIR/apps/server/scripts/admin-hash.mjs" ops)"
    envset ADMIN_USERS "$entry"
  fi
  if [[ ! -f /etc/nginx/.thawline_admin ]]; then
    printf '%s\n' "$admin_pw" | htpasswd -i -B -c /etc/nginx/.thawline_admin ops 2> /dev/null
    chmod 644 /etc/nginx/.thawline_admin # a bcrypt hash; the Nginx workers read it
  fi
  umask 077
  printf 'https://admin.%s\nuser: ops\npassword: %s\n' "$DOMAIN" "$admin_pw" > /root/thawline-admin.txt
  umask 022
fi

# --- build, migrate, run -------------------------------------------------------------------
say "Install and build (a few minutes)"
(cd "$APP_DIR" && as_deploy pnpm install --frozen-lockfile --reporter=append-only)
(cd "$APP_DIR" && as_deploy pnpm build)

say "Database migrations"
(cd "$APP_DIR/apps/server" && as_deploy sh -c 'set -a; . ../../.env; set +a; exec pnpm db:deploy')

say "Starting the API, the worker and the dashboard (PM2)"
(cd "$APP_DIR" && as_deploy pm2 startOrReload infra/ecosystem.config.cjs --env production --update-env)
if [[ ! -d "$DEPLOY_HOME/.pm2/modules/pm2-logrotate" ]]; then
  as_deploy pm2 install pm2-logrotate > /dev/null
  as_deploy sh -c "pm2 set pm2-logrotate:retain 14 && pm2 set pm2-logrotate:rotateInterval '0 0 * * *' && pm2 set pm2-logrotate:max_size 100M && pm2 set pm2-logrotate:compress true" > /dev/null
fi
as_deploy pm2 save > /dev/null

# PM2 comes back after a reboot (its own unit: another PM2 on this server is not touched)
cat > /etc/systemd/system/pm2-thawline.service << UNIT
[Unit]
Description=PM2 for THAWLINE (user $DEPLOY_USER)
After=network.target postgresql.service redis-server.service

[Service]
Type=forking
User=$DEPLOY_USER
LimitNOFILE=infinity
Environment=PATH=$DEPLOY_HOME/.local/bin:$NODE_BIN:/usr/local/bin:/usr/bin:/bin
Environment=PM2_HOME=$DEPLOY_HOME/.pm2
PIDFile=$DEPLOY_HOME/.pm2/pm2.pid
Restart=on-failure
ExecStart=$DEPLOY_HOME/.local/bin/pm2 resurrect
ExecReload=$DEPLOY_HOME/.local/bin/pm2 reload all
ExecStop=$DEPLOY_HOME/.local/bin/pm2 kill

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable pm2-thawline > /dev/null 2>&1

# `thawline-pm2 status`, `thawline-pm2 logs` from a root shell
cat > /usr/local/bin/thawline-pm2 << WRAP
#!/bin/sh
cd /
exec runuser -u $DEPLOY_USER -- env HOME=$DEPLOY_HOME PATH=$DEPLOY_HOME/.local/bin:$NODE_BIN:/usr/local/bin:/usr/bin:/bin pm2 "\$@"
WRAP
chmod 755 /usr/local/bin/thawline-pm2

ok=""
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$API_PORT/health" > /dev/null 2>&1; then
    ok=1
    break
  fi
  sleep 1
done
[[ -n "$ok" ]] || die "the API does not answer on port $API_PORT: see 'thawline-pm2 logs thawline-api'"
echo "API health: ok"

say "Publishing the web build and the legal pages to $WEB_DIR"
(cd "$APP_DIR" && as_deploy infra/scripts/publish-play.sh "$WEB_DIR")

# --- Nginx ---------------------------------------------------------------------------------
say "Nginx sites"
nginx -t > /dev/null 2>&1 || die "nginx -t already fails before any change: fix the existing sites first (run nginx -t)"
if [[ -d /etc/nginx/sites-enabled ]] && grep -q 'sites-enabled' /etc/nginx/nginx.conf; then
  avail=/etc/nginx/sites-available
  enabled=/etc/nginx/sites-enabled
else
  avail=/etc/nginx/conf.d
  enabled=""
fi
added=()
for s in site api admin; do
  dst="$avail/thawline-$s.conf"
  if [[ -f "$dst" ]]; then
    echo "kept $dst (certbot edits it; delete it to have it written again)"
    continue
  fi
  sed -e "s/thawline\.example/$DOMAIN/g" \
    -e "s/127\.0\.0\.1:4000/127.0.0.1:$API_PORT/g" \
    -e "s/127\.0\.0\.1:3000/127.0.0.1:$ADMIN_PORT/g" \
    -e "s#/var/www/thawline#$WEB_DIR#g" \
    "$APP_DIR/infra/nginx/$s.conf" > "$dst"
  [[ -e /proc/net/if_inet6 ]] || sed -i '/listen \[::\]/d' "$dst" # a server without IPv6
  added+=("$dst")
  if [[ -n "$enabled" ]]; then
    ln -sf "$dst" "$enabled/thawline-$s.conf"
    added+=("$enabled/thawline-$s.conf")
  fi
  echo "added $dst"
done
if ! nginx -t 2> /tmp/thawline-nginx.log; then
  ((${#added[@]})) && rm -f "${added[@]}"
  cat /tmp/thawline-nginx.log >&2
  die "nginx -t failed with the new sites, so they were removed again (the other sites are untouched)"
fi
systemctl reload nginx

if command -v ufw > /dev/null && ufw status 2> /dev/null | grep -q "Status: active"; then
  ufw allow 80/tcp > /dev/null && ufw allow 443/tcp > /dev/null
fi

# --- HTTPS for the hosts that point here ---------------------------------------------------
say "HTTPS (Let's Encrypt)"
mine=" $(hostname -I 2> /dev/null || true) $(curl -fsS4 --max-time 5 https://api.ipify.org 2> /dev/null || true) "
hosts=()
dns_missing=""
for h in "$DOMAIN" "www.$DOMAIN" "api.$DOMAIN" "admin.$DOMAIN"; do
  ip="$({ getent ahostsv4 "$h" || true; } | awk 'NR == 1 { print $1 }')"
  if [[ -n "$ip" && "$mine" == *" $ip "* ]]; then
    hosts+=("$h")
  else
    name="${h%."$DOMAIN"}"
    [[ "$h" == "$DOMAIN" ]] && name="@"
    warn "$h points to ${ip:-nothing}: add an A record named '$name' with this server's IP, then run this again"
    dns_missing=1
  fi
done
if ((${#hosts[@]})); then
  args=(--nginx --non-interactive --agree-tos --redirect --expand --keep-until-expiring --cert-name "$DOMAIN")
  if [[ -n "${LE_EMAIL:-}" ]]; then
    args+=(-m "$LE_EMAIL" --no-eff-email)
  else
    args+=(--register-unsafely-without-email)
  fi
  for h in "${hosts[@]}"; do args+=(-d "$h"); done
  certbot "${args[@]}" || warn "certbot failed: is port 80 open in the VPS provider's firewall?"
fi

# --- nightly backups -----------------------------------------------------------------------
if command -v crontab > /dev/null && ! crontab -u "$DEPLOY_USER" -l 2> /dev/null | grep -qF 'infra/scripts/backup.sh'; then
  (
    crontab -u "$DEPLOY_USER" -l 2> /dev/null || true
    echo "15 3 * * * $APP_DIR/infra/scripts/backup.sh >> /var/log/thawline-backup.log 2>&1"
  ) | crontab -u "$DEPLOY_USER" -
fi

say "Done"
cat << DONE
  Game       https://$DOMAIN
  API        https://api.$DOMAIN/health
  Dashboard  https://admin.$DOMAIN   (login in /root/thawline-admin.txt)

  Status     thawline-pm2 status
  Logs       thawline-pm2 logs --lines 100
  Update     DOMAIN=$DOMAIN bash $APP_DIR/infra/scripts/deploy-vps.sh
DONE
[[ -z "$dns_missing" ]] || warn "some hosts have no DNS record yet (see above): add them, then run the update command"
[[ -n "$(envget LEGAL_EMAIL)" ]] ||
  warn "privacy/terms pages are not published yet: fill LEGAL_EMAIL, LEGAL_COMPANY, LEGAL_ADDRESS, LEGAL_DATA_REGION in $ENV_FILE, then run the update command"
