import Link from 'next/link';
import { ColumnChart } from '../../components/ColumnChart';
import { api } from '../../lib/api';
import { fmtDay, fmtUsd, fmtInt, fmtPct } from '../../lib/format';
import { delta, questReach, summarize, type KpiBody } from '../../lib/kpi';

const RANGES = [7, 14, 30, 90] as const;

function Tile({
  label,
  value,
  change,
  vs,
}: {
  label: string;
  value: string;
  change?: number | null;
  vs?: string;
}) {
  const dir = change == null ? '' : change > 0 ? 'up' : change < 0 ? 'down' : '';
  return (
    <div className="tile">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {change != null && (
        <div className={`delta ${dir}`}>
          {change > 0 ? '▲' : change < 0 ? '▼' : '■'} {fmtPct(Math.abs(change), 0)} vs {vs}
        </div>
      )}
    </div>
  );
}

export default async function Overview({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const days = RANGES.find((r) => String(r) === searchParams.days) ?? 14;
  const sandbox = searchParams.sandbox === '1';
  const k = await api<KpiBody>('GET', `/admin/kpi?days=${days}&sandbox=${sandbox}`);
  const s = summarize(k.days);
  const chrono = [...k.days].reverse();
  const q = (d: number, sb: boolean) => `/?days=${d}${sb ? '&sandbox=1' : ''}`;
  const yesterday = k.days[1]?.day;
  const before = k.days[2]?.day;

  return (
    <>
      <h1>Overview</h1>
      <div className="row">
        {RANGES.map((r) => (
          <Link key={r} href={q(r, sandbox)} className={`chip${r === days ? ' on' : ''}`}>
            Last {r} days
          </Link>
        ))}
        <Link href={q(days, !sandbox)} className={`chip${sandbox ? ' on' : ''}`}>
          {sandbox ? '✓ ' : ''}Include store testers
        </Link>
      </div>

      <div className="tiles">
        <Tile
          label={`Daily actives${yesterday ? ', ' + fmtDay(yesterday) : ''}`}
          value={fmtInt(s.dau)}
          change={delta(s.dau, s.dauPrev)}
          {...(before ? { vs: fmtDay(before) } : {})}
        />
        <Tile label={`Revenue, ${days} days`} value={fmtUsd(s.revenue)} />
        <Tile label="ARPDAU" value={s.arpdau === null ? '–' : fmtUsd(Math.round(s.arpdau))} />
        <Tile label="Paying share of actives" value={fmtPct(s.conversion)} />
        <Tile label="D1 retention" value={fmtPct(s.d1)} />
        <Tile label="D7 retention" value={fmtPct(s.d7)} />
      </div>

      <div className="charts">
        <section className="panel">
          <ColumnChart
            title="Daily active players"
            points={chrono.map((d) => ({ label: fmtDay(d.day), name: d.day, value: d.dau }))}
          />
        </section>
        <section className="panel">
          <ColumnChart
            title="Revenue per day (USD reference prices)"
            unit="cents"
            tone="ember"
            points={chrono.map((d) => ({ label: fmtDay(d.day), name: d.day, value: d.revenueCents }))}
          />
        </section>
      </div>

      <section className="panel">
        <h2>By day</h2>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Day (UTC)</th>
                <th className="num">Actives</th>
                <th className="num">Installs</th>
                <th className="num">Revenue</th>
                <th className="num">Payers</th>
                <th className="num">Purchases</th>
                <th className="num">D1</th>
                <th className="num">D7</th>
                <th className="num">D30</th>
              </tr>
            </thead>
            <tbody>
              {k.days.map((d) => (
                <tr key={d.day}>
                  <td>{d.day}</td>
                  <td className="num">{fmtInt(d.dau)}</td>
                  <td className="num">{fmtInt(d.installs)}</td>
                  <td className="num">{fmtUsd(d.revenueCents)}</td>
                  <td className="num">{fmtInt(d.payers)}</td>
                  <td className="num">{fmtInt(d.purchases)}</td>
                  <td className="num">{fmtPct(d.d1)}</td>
                  <td className="num">{fmtPct(d.d7)}</td>
                  <td className="num">{fmtPct(d.d30)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">
          Today is still running. Retention: the share of a day&apos;s installs active 1, 7 or 30 days later
          (blank until that day has passed).
        </p>
      </section>

      <div className="charts">
        <section className="panel">
          <ColumnChart
            title="Players who reached each quest"
            points={questReach(k.questFunnel).map((x) => ({
              label: String(x.idx + 1),
              name: `Quest ${x.idx + 1}`,
              value: x.players,
            }))}
          />
          <details>
            <summary>Table</summary>
            <table>
              <thead>
                <tr>
                  <th>Quest</th>
                  <th className="num">Reached</th>
                  <th className="num">On it now</th>
                </tr>
              </thead>
              <tbody>
                {questReach(k.questFunnel).map((x) => (
                  <tr key={x.idx}>
                    <td>{x.idx + 1}</td>
                    <td className="num">{fmtInt(x.players)}</td>
                    <td className="num">
                      {fmtInt(k.questFunnel.find((f) => f.idx === x.idx)?.players ?? 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
        <section className="panel">
          <h2>Top spenders (all time)</h2>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Player</th>
                  <th className="num">Purchases</th>
                  <th className="num">USD</th>
                </tr>
              </thead>
              <tbody>
                {k.topSpenders.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <Link href={`/players/${t.id}`}>{t.name || t.id.slice(0, 8)}</Link>
                    </td>
                    <td className="num">{fmtInt(t.purchases)}</td>
                    <td className="num">{fmtUsd(t.cents)}</td>
                  </tr>
                ))}
                {!k.topSpenders.length && (
                  <tr>
                    <td colSpan={3} className="muted">
                      No purchases yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
