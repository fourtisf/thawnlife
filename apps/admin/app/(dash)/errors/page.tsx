import Link from 'next/link';
import { ANALYTICS } from '@thawline/content';
import { api } from '../../../lib/api';
import { fmtInt, fmtShortTime } from '../../../lib/format';
import {
  WINDOWS,
  pickSort,
  pickWindow,
  shares,
  type ErrorSort,
  type ErrorsBody,
} from '../../../lib/insights';

const WINDOW_LABEL = { 1: 'Last 24 hours', 7: 'Last 7 days', 30: 'Last 30 days' } as const;
const SORT_LABEL = { count: 'Most reports', last: 'Latest' } as const;

export default async function Errors({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const days = pickWindow(searchParams.days);
  const sort = pickSort(searchParams.sort);
  const e = await api<ErrorsBody>('GET', `/admin/errors?days=${days}&sort=${sort}&limit=200`);
  const q = (d: number, s: ErrorSort) => `/errors?days=${d}&sort=${s}`;

  return (
    <>
      <h1>Client errors</h1>
      <div className="row">
        {WINDOWS.map((w) => (
          <Link key={w} href={q(w, sort)} className={`chip${w === days ? ' on' : ''}`}>
            {WINDOW_LABEL[w]}
          </Link>
        ))}
        <span className="sep" />
        {(['count', 'last'] as const).map((s) => (
          <Link key={s} href={q(days, s)} className={`chip${s === sort ? ' on' : ''}`}>
            {SORT_LABEL[s]}
          </Link>
        ))}
      </div>

      <div className="tiles">
        <div className="tile">
          <div className="label">Error reports</div>
          <div className="value">{fmtInt(e.total)}</div>
        </div>
        <div className="tile">
          <div className="label">Players affected</div>
          <div className="value">{fmtInt(e.players)}</div>
        </div>
        <div className="tile">
          <div className="label">Distinct errors</div>
          <div className="value">{fmtInt(e.distinct)}</div>
        </div>
      </div>

      <section className="panel scroll">
        <table className="errors">
          <thead>
            <tr>
              <th>Where</th>
              <th>Error</th>
              <th className="num">Reports</th>
              <th className="num">Players</th>
              <th>First seen (UTC)</th>
              <th>Last seen (UTC)</th>
              <th>Builds</th>
              <th>Platforms</th>
            </tr>
          </thead>
          <tbody>
            {e.groups.map((g) => (
              <tr key={g.where + '\n' + g.msg}>
                <td>
                  <span className="tag">{g.where || '?'}</span>
                </td>
                <td className="msg">
                  <details>
                    <summary>{g.msg}</summary>
                    {g.stack ? (
                      <pre className="stack">{g.stack}</pre>
                    ) : (
                      <p className="muted">No stack in the latest reports.</p>
                    )}
                  </details>
                </td>
                <td className="num">{fmtInt(g.count)}</td>
                <td className="num">{fmtInt(g.players)}</td>
                <td title={g.firstSeen}>{fmtShortTime(g.firstSeen)}</td>
                <td title={g.lastSeen}>{fmtShortTime(g.lastSeen)}</td>
                <td>{shares(g.builds, g.count)}</td>
                <td>{shares(g.platforms, g.count)}</td>
              </tr>
            ))}
            {!e.groups.length && (
              <tr>
                <td colSpan={8} className="muted">
                  No client errors in this window.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <p className="muted">
          Uncaught errors the game reported, grouped by where they happened and their message (each one once a
          session, {ANALYTICS.errorsPerSession} a session at most). Open an error for the stack of its latest
          report.
          {e.distinct > e.groups.length &&
            ` Showing the top ${fmtInt(e.groups.length)} of ${fmtInt(e.distinct)}.`}
        </p>
      </section>
    </>
  );
}
