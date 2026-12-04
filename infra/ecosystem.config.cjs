// PM2 ecosystem for the Hostinger VPS. Run from the repo root:
//   pm2 start infra/ecosystem.config.cjs --env production && pm2 save
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const envFile = path.join(root, '.env');

/** A value from the shell, else from .env (deploy-vps.sh writes free ports there on a shared VPS). */
function setting(key, fallback) {
  if (process.env[key]) return process.env[key];
  try {
    const m = fs.readFileSync(envFile, 'utf8').match(new RegExp(`^${key}=(.*)$`, 'm'));
    const v = m ? m[1].trim().replace(/^(["'])(.*)\1$/, '$2') : '';
    return v || fallback;
  } catch {
    return fallback;
  }
}
const apiPort = Number(setting('API_PORT', 4000));
const adminPort = Number(setting('ADMIN_PORT', 3000));

module.exports = {
  apps: [
    {
      name: 'thawline-api',
      cwd: path.join(root, 'apps/server'),
      script: 'dist/main.js',
      node_args: `--env-file=${envFile} --enable-source-maps`,
      exec_mode: 'cluster',
      instances: Number(setting('API_INSTANCES', 2)),
      max_memory_restart: '600M',
      kill_timeout: 8000,
      // bound to localhost: only Nginx reaches the API (it also makes X-Forwarded-For trustworthy)
      env_production: { NODE_ENV: 'production', PORT: apiPort, HOST: '127.0.0.1' },
    },
    {
      name: 'thawline-worker',
      cwd: path.join(root, 'apps/server'),
      script: 'dist/worker.js',
      node_args: `--env-file=${envFile} --enable-source-maps`,
      exec_mode: 'fork',
      instances: 1,
      max_memory_restart: '500M',
      kill_timeout: 15000,
      env_production: { NODE_ENV: 'production' },
    },
    {
      name: 'thawline-admin',
      cwd: path.join(root, 'apps/admin'),
      script: 'node_modules/next/dist/bin/next',
      args: `start -p ${adminPort} -H 127.0.0.1`,
      node_args: `--env-file=${envFile}`,
      exec_mode: 'fork',
      instances: 1,
      max_memory_restart: '500M',
      env_production: { NODE_ENV: 'production' },
    },
  ],
};
