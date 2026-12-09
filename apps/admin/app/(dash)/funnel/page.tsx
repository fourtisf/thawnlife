import Link from 'next/link';
import { api } from '../../../lib/api';
import { fmtDay, fmtInt, fmtPct } from '../../../lib/format';
import { WINDOWS, biggestDrop, pickWindow, type FunnelBody } from '../../../lib/insights';

const WINDOW_LABEL = { 1: 'Today', 7: 'Last 7 days', 30: 'Last 30 days' } as const;

/** One funnel row: a thin bar sized by the share of new players, numbers beside it. */
function Step({
  label,
  players,
  share,
  drop,
  worst,
  prev,
}: {
  label: string;
  players: number;
  share: number | null;
  drop: number | null;
  worst?: boolean;
  prev?: string;
}) {
  const w = share === null ? 0 : Math.max(0, Math.min(1, share));
  const tip =
    `${label}: ${fmtInt(players)} players, ${fmtPct(share)} of new players` +
    (prev && drop !== null ? `, ${fmtPct(drop)} lost since ${prev}` : '');
  return (
    <tr className={worst ? 'worst' : undefined} title={tip}>
      <td>{label}</td>
      <td className="bar-cell">
        <div className="hbar-track">
          <div className={`hbar${worst ? ' ember' : ''}`} style={{ width: `${w * 100}%` }} />
        </div>
      </td>
      <td className="num">{fmtInt(players)}</td>
      <td className="num">{fmtPct(share)}</td>
      <td className="num">
        {drop === null || !prev ? '–' : drop > 0 ? `−${fmtPct(drop)}` : fmtPct(0)}
        {worst && <span className="tag drop">Biggest drop</span>}
      </td>
    </tr>
  );
}

export default async function Funnel({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const days = pickWindow(searchParams.days);
  const f = await api<FunnelBody>('GET', `/admin/funnel?days=${days}`);
  const worst = biggestDrop(f.starters, f.steps);
  const last = f.steps[f.steps.length - 1];

  return (
    <>
      <h1>Funnel</h1>
      <div className="row">
        {WINDOWS.map((w) => (
          <Link key={w} href={`/funnel?days=${w}`} className={`chip${w === days ? ' on' : ''}`}>
            {WINDOW_LABEL[w]}
          </Link>
        ))}
        <span className="muted">
          {f.from === f.to ? fmtDay(f.from) : `${fmtDay(f.from)} – ${fmtDay(f.to)}`} (UTC)
        </span>
      </div>

      <div className="tiles">
        <div className="tile">
          <div className="label">New players</div>
          <div className="value">{fmtInt(f.starters)}</div>
        </div>
        <div className="tile">
          <div className="label">Finished the tutorial</div>
          <div className="value">{fmtPct(last?.ofStarters ?? null)}</div>
        </div>
        <div className="tile">
          <div className="label">D1 return</div>
          <div className="value">{fmtPct(f.retention.d1)}</div>
        </div>
        <div className="tile">
          <div className="label">D7 return</div>
          <div className="value">{fmtPct(f.retention.d7)}</div>
        </div>
      </div>

      <section className="panel scroll">
        <h2>Tutorial steps</h2>
        <table className="funnel">
          <thead>
            <tr>
              <th>Step</th>
              <th className="bar-cell">
                <span className="sr-only">Share of new players</span>
              </th>
              <th className="num">Players</th>
              <th className="num">Of new players</th>
              <th className="num">Drop vs previous</th>
            </tr>
          </thead>
          <tbody>
            <Step label="First session" players={f.starters} share={f.starters ? 1 : null} drop={null} />
            {f.steps.map((s, i) => (
              <Step
                key={s.step}
                label={`Quest ${s.step}`}
                players={s.players}
                share={s.ofStarters}
                drop={s.drop}
                worst={s.step === worst}
                prev={i === 0 ? 'the first session' : `quest ${s.step - 1}`}
              />
            ))}
          </tbody>
        </table>
        <p className="muted">
          New players: first session in the window. Quest n: players who completed tutorial quest n of{' '}
          {f.tutorialQuests} (or a later one). The biggest drop is the step that loses the most players.
        </p>
      </section>

      <section className="panel scroll">
        <h2>New players by day</h2>
        <table>
          <thead>
            <tr>
              <th>Day (UTC)</th>
              <th className="num">New players</th>
              <th className="num">Back next day</th>
              <th className="num">D1</th>
              <th className="num">Back day 7</th>
              <th className="num">D7</th>
            </tr>
          </thead>
          <tbody>
            {f.daily.map((d) => (
              <tr key={d.day}>
                <td>{d.day}</td>
                <td className="num">{fmtInt(d.newPlayers)}</td>
                <td className="num">{d.d1 === null ? '–' : fmtInt(d.d1Players)}</td>
                <td className="num">{fmtPct(d.d1)}</td>
                <td className="num">{d.d7 === null ? '–' : fmtInt(d.d7Players)}</td>
                <td className="num">{fmtPct(d.d7)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">
          D1 / D7: the share of a day&apos;s new players who started a session the next day / 7 days later
          (blank until that day has passed). The tiles weight the days by new players.
        </p>
      </section>
    </>
  );
}
