import { Note } from '../../../components/Note';
import { setMinVersion, setMotd, setSwitch, setWords } from '../../../lib/actions';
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
      <section className="panel" style={{ maxWidth: 760 }}>
        <h2>Minimum app version</h2>
        <p className="muted">
          Builds older than this are stopped with an “update the game” screen that opens the store. Raise it
          only once the new build is live in that store. Purchases always go through. Blank: no minimum.
        </p>
        <form action={setMinVersion} className="stack" key={'ver' + (searchParams.t ?? '')}>
          {(['ios', 'android', 'web'] as const).map((k) => (
            <label key={k}>
              {k === 'ios' ? 'iOS' : k === 'android' ? 'Android' : 'Web'}
              <input
                name={k}
                defaultValue={values.client.minVersion[k]}
                placeholder="1.0.0"
                pattern="\d{1,4}\.\d{1,4}\.\d{1,4}"
                autoComplete="off"
              />
            </label>
          ))}
          <button type="submit">Save</button>
        </form>
      </section>
      <section className="panel" style={{ maxWidth: 760 }}>
        <h2>Extra filtered words</h2>
        <p className="muted">
          Added to the built-in English and Indonesian list. Chief and alliance names with these words are
          refused; chat and alliance descriptions show them as ***. One per line or comma-separated; end a
          word with * to match it inside longer words too (use sparingly). Up to 500 words of 2 to 32
          characters.
        </p>
        <form action={setWords} className="stack" key={'words' + (searchParams.t ?? '')}>
          <label>
            Words ({values.words.extra.length} saved)
            <textarea name="words" rows={8} defaultValue={values.words.extra.join('\n')} />
          </label>
          <button type="submit">Save words</button>
        </form>
      </section>
    </>
  );
}
