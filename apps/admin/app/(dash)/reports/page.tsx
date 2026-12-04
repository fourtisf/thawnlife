import Link from 'next/link';
import { Note } from '../../../components/Note';
import { resolveReport } from '../../../lib/actions';
import { api } from '../../../lib/api';
import { fmtTime } from '../../../lib/format';
import type { ReportRow } from '../../../lib/types';

const KIND: Record<ReportRow['kind'], string> = {
  chat: 'Chat line',
  player: 'Player name',
  alliance: 'Alliance',
};

export default async function Reports({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const all = searchParams.status === 'all';
  const { reports } = await api<{ reports: ReportRow[] }>(
    'GET',
    `/admin/reports?status=${all ? 'all' : 'open'}&limit=100`,
  );
  return (
    <>
      <h1>Reports</h1>
      <Note sp={searchParams} />
      <div className="row">
        <Link href="/reports" className={all ? 'chip' : 'chip on'}>
          Open
        </Link>
        <Link href="/reports?status=all" className={all ? 'chip on' : 'chip'}>
          All (newest first)
        </Link>
      </div>
      <p className="muted">
        Players report chat lines, names and alliances from the game. Review open reports within 24 hours
        (store policy). Resolving one closes every open report of the same thing. Ban or rename from the
        player&apos;s page.
      </p>
      {!reports.length && (
        <section className="panel">
          <p className="muted">{all ? 'No reports yet.' : 'Nothing to review.'}</p>
        </section>
      )}
      {reports.map((r) => (
        <section className="panel" key={r.id}>
          <h2>
            {KIND[r.kind]} · {r.reason}{' '}
            {r.status !== 'open' && (
              <span className={r.status === 'actioned' ? 'tag bad' : 'tag'}>{r.status}</span>
            )}
          </h2>
          <table>
            <tbody>
              <tr>
                <th>Reported</th>
                <td>
                  {r.kind === 'alliance' ? (
                    (r.targetName ?? r.targetId)
                  ) : (
                    <Link href={`/players/${r.targetId}`}>{r.targetName || r.targetId.slice(0, 8)}</Link>
                  )}{' '}
                  {r.targetBanned && <span className="tag bad">banned</span>}{' '}
                  <span className="muted">
                    ({r.targetReports} report{r.targetReports === 1 ? '' : 's'} in all)
                  </span>
                </td>
              </tr>
              <tr>
                <th>Content</th>
                <td style={{ whiteSpace: 'pre-wrap' }}>{r.text || '–'}</td>
              </tr>
              {r.note && (
                <tr>
                  <th>Reporter&apos;s note</th>
                  <td style={{ whiteSpace: 'pre-wrap' }}>{r.note}</td>
                </tr>
              )}
              <tr>
                <th>By</th>
                <td>
                  <Link href={`/players/${r.reporterId}`}>{r.reporterName || r.reporterId.slice(0, 8)}</Link>{' '}
                  <span className="muted">{fmtTime(r.createdAt)}</span>
                </td>
              </tr>
              {r.status !== 'open' && (
                <tr>
                  <th>Resolution</th>
                  <td>
                    {r.resolution}{' '}
                    <span className="muted">
                      ({r.resolvedBy}, {fmtTime(r.resolvedAt)})
                    </span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {r.status === 'open' && (
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <form action={resolveReport} className="row" key={r.id + (searchParams.t ?? '')}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="back" value={all ? 'all' : 'open'} />
                <input type="hidden" name="status" value="actioned" />
                <input name="resolution" placeholder="What was done (warned, banned, renamed…)" required />
                {r.kind === 'chat' && (
                  <label className="row" style={{ gap: 6 }}>
                    <input type="checkbox" name="deleteLine" value={r.ref} defaultChecked /> delete the line
                  </label>
                )}
                <button type="submit" className="danger">
                  Action taken
                </button>
              </form>
              <form action={resolveReport}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="back" value={all ? 'all' : 'open'} />
                <input type="hidden" name="status" value="dismissed" />
                <button type="submit" className="ghost">
                  Dismiss
                </button>
              </form>
            </div>
          )}
        </section>
      ))}
    </>
  );
}
