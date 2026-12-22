import { useQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { get, post } from '../../lib/api';
import { dateTime } from '../../lib/format';
import { useCastingRoles } from '../../lib/features';
import { AdminPage } from './kit';

const SOURCES = [
  { key: 'auth', label: 'Accounts & security', url: '/auth/admin/audit?pageSize=100' },
  { key: 'hiring', label: 'Roles, forms & casting', url: '/hiring/admin/audit' },
  { key: 'accounts', label: 'Profiles & privacy', url: '/accounts/admin/audit' },
  { key: 'payments', label: 'Payments', url: '/payments/admin/audit' },
  { key: 'media', label: 'Media & documents', url: '/media/admin/audit' },
];

export default function Audit() {
  const { on: rolesOn } = useCastingRoles();
  const [src, setSrc] = useState(SOURCES[0]);
  const [open, setOpen] = useState<number | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['a-audit', src.key],
    queryFn: async () => {
      const { items } = await get<{ items: any[] }>(src.url);
      const ids = [...new Set(items.flatMap((x) => [x.actor_id, x.subject_user_id]).filter(Boolean))];
      const { users } = ids.length ? await post<{ users: any[] }>('/auth/admin/users/lookup', { ids }) : { users: [] };
      const names = new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]));
      return items.map((x) => ({ ...x, actorName: x.actor_id ? names.get(x.actor_id) ?? x.actor_id.slice(0, 8) : 'System', subjectName: x.subject_user_id ? names.get(x.subject_user_id) : null }));
    },
  });
  return (
    <AdminPage title="Audit log" intro={rolesOn ? 'Tamper-evident record of sensitive actions: sign-ins, profile and restricted-document access, role, pricing and form changes, registration and payment actions. Entries are hash-chained and cannot be edited.' : 'Tamper-evident record of sensitive actions: sign-ins, profile and restricted-document access, form changes and privacy requests. Entries are hash-chained and cannot be edited.'}>
      <div className="tabs" style={{ marginBottom: 20 }}>{SOURCES.map((s) => <button key={s.key} className={src.key === s.key ? 'on' : ''} onClick={() => { setSrc(s); setOpen(null); }}>{s.label}</button>)}</div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Affected user</th><th>IP address</th></tr></thead>
          <tbody>
            {isLoading && <tr><td colSpan={5} className="muted">Loading…</td></tr>}
            {data?.map((a) => (
              <Fragment key={a.id}>
                <tr className="clickable" onClick={() => setOpen(open === a.id ? null : a.id)}>
                  <td>{dateTime(a.occurred_at)}</td>
                  <td>{a.actorName}{a.actor_role && <span className="sub">{a.actor_role.replace('_', ' ')}</span>}</td>
                  <td>{a.action.replace(/[._]/g, ' ')}{a.entity_type && <span className="sub">{a.entity_type}</span>}</td>
                  <td>{a.subjectName ?? '—'}</td>
                  <td className="mono">{a.ip ?? '—'}</td>
                </tr>
                {open === a.id && <tr><td colSpan={5}><div className="meta-json">{JSON.stringify({ entity: a.entity_id, request: a.request_id, ...a.meta, hash: a.hash }, null, 2)}</div></td></tr>}
              </Fragment>
            ))}
            {data && !data.length && <tr><td colSpan={5} className="muted">No entries.</td></tr>}
          </tbody>
        </table>
      </div>
    </AdminPage>
  );
}
