import { notFound } from 'next/navigation';
import { Note } from '../../../../components/Note';
import { RewardFields } from '../../../../components/RewardFields';
import { banPlayer, deleteAccount, mailPlayer, renamePlayer } from '../../../../lib/actions';
import { ApiError, api } from '../../../../lib/api';
import { fmtInt, fmtTime, fmtUsd } from '../../../../lib/format';
import type { PlayerDetail } from '../../../../lib/types';

const json = (v: unknown) => {
  const s = JSON.stringify(v ?? null);
  return s.length > 120 ? s.slice(0, 117) + '…' : s;
};

export default async function Player({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: Record<string, string | undefined>;
}) {
  let d: PlayerDetail;
  try {
    d = await api<PlayerDetail>('GET', `/admin/players/${encodeURIComponent(params.id)}`);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
    throw e;
  }
  const p = d.player;
  const sign = [
    p.deviceId && 'guest device',
    p.email && `email (${p.email})`,
    p.appleSub && 'Apple',
    p.googleSub && 'Google',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <>
      <h1>
        {p.name || 'Unnamed chief'} {p.banned && <span className="tag bad">banned</span>}
      </h1>
      <Note sp={searchParams} />
      <div className="tiles">
        <div className="tile">
          <div className="label">State</div>
          <div className="value">{p.stateId}</div>
        </div>
        <div className="tile">
          <div className="label">Furnace</div>
          <div className="value">{p.city?.furnaceLvl ?? '–'}</div>
        </div>
        <div className="tile">
          <div className="label">Power</div>
          <div className="value">{fmtInt(p.city?.power ?? 0)}</div>
        </div>
        <div className="tile">
          <div className="label">Gems</div>
          <div className="value">{fmtInt(p.gems)}</div>
        </div>
        <div className="tile">
          <div className="label">VIP points</div>
          <div className="value">{fmtInt(p.vipPts)}</div>
        </div>
      </div>

      <section className="panel">
        <h2>Account</h2>
        <table>
          <tbody>
            <tr>
              <th>Player id</th>
              <td>{p.id}</td>
            </tr>
            <tr>
              <th>Sign-in</th>
              <td>{sign || '–'}</td>
            </tr>
            <tr>
              <th>Joined</th>
              <td>{fmtTime(p.createdAt)}</td>
            </tr>
            <tr>
              <th>Last seen</th>
              <td>{fmtTime(p.lastSeenAt)}</td>
            </tr>
            <tr>
              <th>Alliance</th>
              <td>
                {p.member
                  ? `[${p.member.alliance.tag}] ${p.member.alliance.name} (rank ${p.member.rank})`
                  : '–'}
              </td>
            </tr>
            <tr>
              <th>Perks</th>
              <td>
                {[
                  p.meta?.starter && 'Welcome Pack',
                  p.meta?.builder2 && 'Second Builder',
                  p.meta?.passPrem && 'Frost Pass Premium',
                  p.meta?.monthlyUntil && `Monthly Card until ${fmtTime(p.meta.monthlyUntil)}`,
                ]
                  .filter(Boolean)
                  .join(', ') || '–'}
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <div className="charts">
        <section className="panel">
          <h2>Compensation mail</h2>
          <form action={mailPlayer} className="stack" key={'mail' + (searchParams.t ?? '')}>
            <input type="hidden" name="id" value={p.id} />
            <label>
              Title
              <input name="title" required maxLength={120} />
            </label>
            <label>
              Message
              <textarea name="body" required maxLength={2000} />
            </label>
            <RewardFields />
            <button type="submit">Send mail</button>
          </form>
        </section>
        <section className="panel">
          <h2>{p.banned ? 'Unban' : 'Ban'}</h2>
          <form action={banPlayer} className="stack" key={'ban' + (searchParams.t ?? '')}>
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="banned" value={p.banned ? '0' : '1'} />
            <label>
              Reason (kept in the audit)
              <input name="reason" required maxLength={2000} />
            </label>
            <button type="submit" className={p.banned ? '' : 'danger'}>
              {p.banned ? 'Unban' : 'Ban and sign out every device'}
            </button>
          </form>
        </section>
      </div>

      <section className="panel">
        <h2>Rename</h2>
        <p className="muted">
          For an offensive name or a support request. The new name shows in the city, the alliance and the
          arena at once; mail and reports already sent keep the old one.
        </p>
        <form action={renamePlayer} className="stack" key={'ren' + (searchParams.t ?? '')}>
          <input type="hidden" name="id" value={p.id} />
          <label>
            New name (2 to 16 letters, digits, spaces, _ . -)
            <input name="name" required minLength={2} maxLength={16} defaultValue={p.name ?? ''} />
          </label>
          <label>
            Reason (kept in the audit)
            <input name="reason" required maxLength={2000} />
          </label>
          <button type="submit">Rename</button>
        </form>
      </section>

      <section className="panel">
        <h2>Delete account</h2>
        <p className="muted">
          For a deletion request made on the web page or to support, once the requester has shown the account
          is theirs. Everything the player owns is deleted; this cannot be undone.
        </p>
        <form action={deleteAccount} className="stack" key={'del' + (searchParams.t ?? '')}>
          <input type="hidden" name="id" value={p.id} />
          <label>
            Reason and request reference (kept in the audit)
            <input name="reason" required maxLength={2000} />
          </label>
          <label>
            Type DELETE to confirm
            <input name="confirm" required autoComplete="off" />
          </label>
          <button type="submit" className="danger">
            Delete this account
          </button>
        </form>
      </section>

      <section className="panel scroll">
        <h2>Purchases</h2>
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Product</th>
              <th>Store</th>
              <th>Env</th>
              <th className="num">USD</th>
              <th>Status</th>
              <th>Transaction</th>
            </tr>
          </thead>
          <tbody>
            {d.purchases.map((x) => (
              <tr key={x.id}>
                <td>{fmtTime(x.createdAt)}</td>
                <td>{x.productId}</td>
                <td>{x.platform}</td>
                <td>{x.env}</td>
                <td className="num">{fmtUsd(x.cents)}</td>
                <td>{x.status === 'refunded' ? <span className="tag bad">refunded</span> : x.status}</td>
                <td className="muted">{x.storeTxId}</td>
              </tr>
            ))}
            {!d.purchases.length && (
              <tr>
                <td colSpan={7} className="muted">
                  None.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="panel scroll">
        <h2>Admin actions</h2>
        <table>
          <tbody>
            {d.adminActions.map((x) => (
              <tr key={x.id}>
                <td>{fmtTime(x.createdAt)}</td>
                <td>{x.admin}</td>
                <td>{x.action}</td>
                <td className="muted">{json(x.params)}</td>
              </tr>
            ))}
            {!d.adminActions.length && (
              <tr>
                <td className="muted">None.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="panel scroll">
        <h2>Game audit (last 100)</h2>
        <table>
          <tbody>
            {d.audits.map((x) => (
              <tr key={x.id}>
                <td>{fmtTime(x.createdAt)}</td>
                <td>{x.reason}</td>
                <td>{x.ref ?? ''}</td>
                <td className="muted">{json(x.delta)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
