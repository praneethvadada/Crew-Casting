import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Status } from '../../components/ui';
import { get } from '../../lib/api';
import { date } from '../../lib/format';
import { useDebounced } from '../../lib/hooks';
import { AdminPage, Pager, Person, ExportButton } from './kit';

const ROLE_LABEL: Record<string, string> = { talent: 'Talent', casting: 'Casting professional', admin: 'Administrator', super_admin: 'Super administrator' };

export default function Users() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('talent');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 300);
  const { data, isLoading } = useQuery({
    queryKey: ['a-users', dq, role, status, page],
    queryFn: () => get<{ items: any[]; total: number; page: number; pageSize: number }>(`/auth/admin/users?q=${encodeURIComponent(dq)}&role=${role}&status=${status}&page=${page}`),
  });
  return (
    <AdminPage title="Users" intro="Every account on the platform. Open a user to see their Master Profile, role registrations, media, payments and history."
      actions={<ExportButton name="users" path={`/auth/admin/users?q=${encodeURIComponent(dq)}&role=${role}&status=${status}`} columns={[
        ['User ID', (u: any) => u.id], ['First name', (u: any) => u.firstName], ['Last name', (u: any) => u.lastName], ['Email', (u: any) => u.email],
        ['Account type', (u: any) => u.role], ['Status', (u: any) => u.status], ['Email verified', (u: any) => (u.emailVerified ? 'yes' : 'no')],
        ['Joined', (u: any) => u.createdAt], ['Last sign-in', (u: any) => u.lastLoginAt],
      ]} />}>
      <div className="toolbar">
        <input className="input search" placeholder="Search by name or email" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select className="select" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}>
          <option value="">All account types</option>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="select" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">Any status</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="deactivated">Deactivated</option>
        </select>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>User</th><th>Account type</th><th>Email</th><th>Status</th><th>Joined</th><th>Last sign-in</th></tr></thead>
          <tbody>
            {isLoading && <tr><td colSpan={6} className="muted">Loading…</td></tr>}
            {data?.items.map((u) => (
              <tr key={u.id} className="clickable" onClick={() => nav(`/admin/users/${u.id}`)}>
                <td><Person name={`${u.firstName} ${u.lastName}`} sub={u.email} /></td>
                <td>{ROLE_LABEL[u.role]}</td>
                <td>{u.emailVerified ? <Status status="active" label="Verified" /> : <Status status="pending" label="Unverified" />}</td>
                <td><Status status={u.status} label={u.status === 'active' ? 'Active' : undefined} /></td>
                <td>{date(u.createdAt, 'medium')}</td>
                <td>{u.lastLoginAt ? date(u.lastLoginAt, 'medium') : '—'}</td>
              </tr>
            ))}
            {data && !data.items.length && <tr><td colSpan={6} className="muted">No users match these filters.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
    </AdminPage>
  );
}
