import { Note } from '../../../components/Note';
import { setMotd, setSwitch } from '../../../lib/actions';
import { api } from '../../../lib/api';
import type { LiveValues } from '../../../lib/types';

const SWITCHES = [
  [
    'offers',
    'Triggered offers',
    'Pop-up offers (out of coal, storm, builders busy, gems short, lost expedition).',
  ],
  ['wheel', 'Lucky Wheel', 'Spins answer “event closed” while off.'],
  ['festival', 'Frost Festival', 'The weekly shop: purchases answer “event closed” while off.'],
  ['hall', 'Hall of Chiefs', 'Milestone claims answer “event closed” while off; points keep counting.'],
] as const;

export default async function Config({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { values } = await api<{ values: LiveValues }>('GET', '/admin/config');
  const until = values.motd.until ? new Date(values.motd.until).toISOString().slice(0, 16) : '';
  return (
    <>
      <h1>Live config</h1>
      <Note sp={searchParams} />
      <p className="muted">Changes reach every API process within 30 seconds.</p>
      <section className="panel scroll">
        <table>
          <tbody>
            {SWITCHES.map(([key, label, help]) => {
              const on = values[key].enabled;
              return (
                <tr key={key}>
                  <td>
                    <strong>{label}</strong>
                    <div className="muted" style={{ whiteSpace: 'normal' }}>
                      {help}
                    </div>
                  </td>
                  <td>{on ? <span className="tag">● on</span> : <span className="tag bad">○ off</span>}</td>
                  <td className="num">
                    <form action={setSwitch}>
                      <input type="hidden" name="key" value={key} />
                      <input type="hidden" name="enabled" value={on ? '0' : '1'} />
                      <button type="submit" className={on ? 'ghost' : ''}>
                        {on ? 'Switch off' : 'Switch on'}
                      </button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <section className="panel" style={{ maxWidth: 760 }}>
        <h2>Message of the day</h2>
        <form action={setMotd} className="stack" key={searchParams.t ?? 'motd'}>
          <label>
            Text (blank clears it)
            <input name="text" defaultValue={values.motd.text} maxLength={300} />
          </label>
          <label>
            Until (UTC, blank: no end)
            <input name="until" type="datetime-local" defaultValue={until} />
          </label>
          <button type="submit">Save</button>
        </form>
      </section>
    </>
  );
}
