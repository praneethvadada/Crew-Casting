import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Status } from '../../components/ui';
import { get } from '../../lib/api';
import { date } from '../../lib/format';
import { useDebounced } from '../../lib/hooks';
import { useCastingRoles } from '../../lib/features';
import { AdminPage, MoreMenu, Pager, Person, ExportButton } from './kit';
import { NotesDrawer } from './UserNotes';

const ROLE_LABEL: Record<string, string> = { talent: 'Talent', casting: 'Casting professional', admin: 'Administrator', super_admin: 'Super administrator' };

export default function Users() {
  const { on: rolesOn } = useCastingRoles();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('talent');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [notesFor, setNotesFor] = useState<any | null>(null);
  const dq = useDebounced(q, 300);
  /** With one account type chosen every row says the same, so the column only shows for "All account types". */
  const showType = role === '';
  const { data, isLoading } = useQuery({
    queryKey: ['a-users', dq, role, status, page],
    queryFn: () => get<{ items: any[]; total: number; page: number; pageSize: number }>(`/auth/admin/users?q=${encodeURIComponent(dq)}&role=${role}&status=${status}&page=${page}`),
  });
  return (
    <AdminPage title="Users" intro={rolesOn ? 'Every account on the platform. Open a user to see their Master Profile, role registrations, media, payments and history.' : 'Every account on the platform. Open a user to see their Master Profile, categories, media and history. Use More for notes about a person.'}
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
        <table className="table cards compact">
          <thead><tr><th>User</th>{showType && <th>Account type</th>}<th>Email</th><th>Status</th><th>Joined</th><th>Last sign-in</th><th className="col-more"><span className="sr-only">More</span></th></tr></thead>
          <tbody>
            {isLoading && <tr><td colSpan={showType ? 7 : 6} className="muted">Loading…</td></tr>}
            {data?.items.map((u) => (
              <tr key={u.id} className="clickable" onClick={() => nav(`/admin/users/${u.id}`)}>
                <td className="cell-main"><Person name={`${u.firstName} ${u.lastName}`} sub={u.email} /></td>
                {showType && <td data-label="Account type">{ROLE_LABEL[u.role]}</td>}
                <td data-label="Email">{u.emailVerified ? <Status status="active" label="Verified" /> : <Status status="pending" label="Unverified" />}</td>
                <td data-label="Status"><Status status={u.status} label={u.status === 'active' ? 'Active' : undefined} /></td>
                <td className="nowrap" data-label="Joined">{date(u.createdAt, 'medium')}</td>
                <td className="nowrap" data-label="Last sign-in">{u.lastLoginAt ? date(u.lastLoginAt, 'medium') : '—'}</td>
                <td className="cell-more" onClick={(e) => e.stopPropagation()}>
                  <MoreMenu ariaLabel={`More for ${u.firstName} ${u.lastName}`} items={[
                    { key: 'open', label: 'View profile', icon: 'user', onSelect: () => nav(`/admin/users/${u.id}`) },
                    { key: 'notes', label: 'Notes', icon: 'note', count: u.noteCount, onSelect: () => setNotesFor(u) },
                  ]} />
                </td>
              </tr>
            ))}
            {data && !data.items.length && <tr><td colSpan={showType ? 7 : 6} className="muted">No users match these filters.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      <NotesDrawer user={notesFor} onClose={() => setNotesFor(null)} />
    </AdminPage>
  );
}
