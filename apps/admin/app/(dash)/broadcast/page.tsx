import { Note } from '../../../components/Note';
import { RewardFields } from '../../../components/RewardFields';
import { broadcast } from '../../../lib/actions';

export default function Broadcast({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  return (
    <>
      <h1>Broadcast mail</h1>
      <Note sp={searchParams} />
      <form
        action={broadcast}
        className="panel stack"
        style={{ maxWidth: 760 }}
        key={searchParams.t ?? 'form'}
      >
        <label>
          Title
          <input name="title" required maxLength={120} />
        </label>
        <label>
          Message
          <textarea name="body" required maxLength={2000} />
        </label>
        <div className="grid2">
          <label>
            State (blank: every state)
            <input name="stateId" inputMode="numeric" pattern="[0-9]*" />
          </label>
          <label>
            Expires after (days)
            <input name="ttlDays" inputMode="numeric" pattern="[0-9]*" defaultValue="14" />
          </label>
        </div>
        <RewardFields />
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--text)', fontSize: 14 }}>
          <input type="checkbox" name="confirm" value="yes" required /> Send to every player in scope (this
          cannot be undone)
        </label>
        <button type="submit">Send broadcast</button>
      </form>
    </>
  );
}
