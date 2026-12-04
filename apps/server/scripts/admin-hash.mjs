// An ADMIN_USERS entry for the admin dashboard. The password comes on stdin, so it never lands in
// the shell history:  read -rs PW; printf '%s' "$PW" | pnpm --filter @thawline/server admin:hash ops
import { randomBytes, scryptSync } from 'node:crypto';

const name = process.argv[2];
if (!name || !/^[\w.-]{1,64}$/.test(name)) {
  console.error('usage: printf %s "$PASSWORD" | pnpm admin:hash <name>');
  process.exit(1);
}
let password = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) password += chunk;
// `echo` adds a newline that is not part of the password
password = password.replace(/\r?\n$/, '');
if (password.length < 12) {
  console.error('use a password of at least 12 characters');
  process.exit(1);
}
const salt = randomBytes(16);
console.log(`${name}:scrypt:${salt.toString('hex')}:${scryptSync(password, salt, 32).toString('hex')}`);
