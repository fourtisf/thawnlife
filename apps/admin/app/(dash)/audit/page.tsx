import { api } from '../../../lib/api';
import { fmtTime } from '../../../lib/format';
import type { AdminAction } from '../../../lib/types';

export default async function Audit() {
  const { actions } = await api<{ actions: AdminAction[] }>('GET', '/admin/audit?limit=200');
  return (
    <>
      <h1>Admin audit</h1>
      <section className="panel scroll">
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Admin</th>
              <th>Action</th>
              <th>Target</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {actions.map((x) => (
              <tr key={x.id}>
                <td>{fmtTime(x.createdAt)}</td>
                <td>{x.admin}</td>
                <td>{x.action}</td>
                <td>{x.target ?? '–'}</td>
                <td className="muted" style={{ whiteSpace: 'normal', wordBreak: 'break-all' }}>
                  {JSON.stringify(x.params).slice(0, 300)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
