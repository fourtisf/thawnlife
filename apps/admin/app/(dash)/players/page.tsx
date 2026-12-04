import Link from 'next/link';
import { Note } from '../../../components/Note';
import { api } from '../../../lib/api';
import { fmtInt, fmtTime } from '../../../lib/format';
import type { PlayerRow } from '../../../lib/types';

export default async function Players({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const q = (searchParams.q ?? '').trim().slice(0, 100);
  const rows = q
    ? (await api<{ players: PlayerRow[] }>('GET', `/admin/players?q=${encodeURIComponent(q)}`)).players
    : [];
  return (
    <>
      <h1>Players</h1>
      <Note sp={searchParams} />
      <form className="row" method="get">
        <input
          name="q"
          defaultValue={q}
          placeholder="Name, player id, email or device id"
          style={{ flex: '1 1 260px' }}
        />
        <button type="submit">Search</button>
      </form>
      {q && (
        <section className="panel scroll">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>State</th>
                <th className="num">VIP pts</th>
                <th className="num">Gems</th>
                <th>Joined</th>
                <th>Last seen</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/players/${p.id}`}>{p.name || p.id.slice(0, 8)}</Link>
                  </td>
                  <td>{p.stateId}</td>
                  <td className="num">{fmtInt(p.vipPts)}</td>
                  <td className="num">{fmtInt(p.gems)}</td>
                  <td>{fmtTime(p.createdAt)}</td>
                  <td>{fmtTime(p.lastSeenAt)}</td>
                  <td>
                    {p.banned && <span className="tag bad">banned</span>}
                    {p.deletedAt && <span className="tag">deleted</span>}
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={7} className="muted">
                    Nobody matches.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
