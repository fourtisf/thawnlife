/**
 * Applies pending migrations to the test database once per run (non-destructive: tests create
 * their own players with unique device ids, so data from earlier runs does not interfere).
 */
import { execSync } from 'node:child_process';

export const TEST_DB =
  process.env.TEST_DATABASE_URL ??
  'postgresql://thawline:thawline@localhost:5432/thawline_test?schema=public';

export default function setup(): void {
  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: TEST_DB, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
    stdio: 'pipe',
  });
}
