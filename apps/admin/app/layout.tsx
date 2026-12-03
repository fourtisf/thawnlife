import type { ReactNode } from 'react';
import './globals.css';

export const metadata = { title: 'THAWLINE · Live Ops', description: 'THAWLINE live-ops dashboard' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
