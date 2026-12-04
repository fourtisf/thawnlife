import Link from 'next/link';
import { api } from '../../../lib/api';
import { fmtTime, fmtUsd } from '../../../lib/format';
import type { PurchaseRow } from '../../../lib/types';

export default async function Purchases() {
  const { purchases } = await api<{ purchases: PurchaseRow[] }>('GET', '/admin/purchases?limit=200');
  return (
    <>
      <h1>Purchases</h1>
      <section className="panel scroll">
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Player</th>
              <th>Product</th>
              <th>Store</th>
              <th>Env</th>
              <th className="num">USD</th>
              <th>Status</th>
              <th>Finished</th>
            </tr>
          </thead>
          <tbody>
            {purchases.map((x) => (
              <tr key={x.id}>
                <td>{fmtTime(x.createdAt)}</td>
                <td>
                  <Link href={`/players/${x.playerId}`}>{x.player?.name || x.playerId.slice(0, 8)}</Link>
                </td>
                <td>{x.productId}</td>
                <td>{x.platform}</td>
                <td>{x.env}</td>
                <td className="num">{fmtUsd(x.cents)}</td>
                <td>{x.status === 'refunded' ? <span className="tag bad">refunded</span> : x.status}</td>
                <td>{x.platform === 'google' ? fmtTime(x.finishedAt) : '–'}</td>
              </tr>
            ))}
            {!purchases.length && (
              <tr>
                <td colSpan={8} className="muted">
                  No purchases yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}
