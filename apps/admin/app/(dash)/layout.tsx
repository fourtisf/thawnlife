import Link from 'next/link';
import type { ReactNode } from 'react';
import { signOut } from '../../lib/session';

export const dynamic = 'force-dynamic';

const NAV = [
  ['/', 'Overview'],
  ['/funnel', 'Funnel'],
  ['/errors', 'Errors'],
  ['/players', 'Players'],
  ['/reports', 'Reports'],
  ['/broadcast', 'Broadcast'],
  ['/config', 'Live config'],
  ['/purchases', 'Purchases'],
  ['/audit', 'Audit'],
] as const;

export default function Dash({ children }: { children: ReactNode }) {
  return (
    <div className="shell">
      <nav className="side">
        <div className="brand">THAWLINE</div>
        {NAV.map(([href, label]) => (
          <Link key={href} href={href}>
            {label}
          </Link>
        ))}
        <form action={signOut}>
          <button className="ghost" type="submit">
            Sign out
          </button>
        </form>
      </nav>
      <main>{children}</main>
    </div>
  );
}
