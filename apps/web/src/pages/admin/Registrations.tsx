import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import { Status } from '../../components/ui';
import { get } from '../../lib/api';
import { date } from '../../lib/format';
import { AdminPage, Pager, Person, ExportButton } from './kit';
import { useMonetization } from '../../lib/monetization';

const STATUSES = [['', 'All statuses'], ['active', 'Active'], ['expiring_soon', 'Expiring soon'], ['under_verification', 'Awaiting verification'], ['payment_pending', 'Payment pending'], ['form_completed', 'Awaiting payment'], ['draft', 'In progress'], ['expired', 'Expired'], ['cancelled', 'Cancelled']];

export default function Registrations() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const roleId = params.get('roleId') ?? '';
  const { on: paid } = useMonetization();
  const page = Number(params.get('page') ?? 1);
  const set = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); if (k !== 'page') n.delete('page'); setParams(n); };
  const roles = useQuery({ queryKey: ['a-roles'], queryFn: () => get<{ roles: any[] }>('/hiring/admin/roles') });
  const { data, isLoading } = useQuery({ queryKey: ['a-regs', status, roleId, page], queryFn: () => get<{ items: any[]; total: number; page: number; pageSize: number }>(`/hiring/admin/registrations?status=${status}&roleId=${roleId}&page=${page}`) });
  return (
    <AdminPage title="Role registrations" intro="Every registration is independent — one per user per role, each with its own status and expiry."
      actions={<ExportButton name="registrations" path={`/hiring/admin/registrations?status=${status}&roleId=${roleId}`} columns={[
        ['Registration ID', (r: any) => r.id], ['Name', (r: any) => r.user?.name], ['Email', (r: any) => r.user?.email], ['City', (r: any) => r.user?.city],
        ['Role', (r: any) => r.role?.name], ['Status', (r: any) => r.status], ['Form completion %', (r: any) => r.completion],
        ...(paid ? [['Paid (total)', (r: any) => (r.totalCents == null ? '' : (r.totalCents / 100).toFixed(2))], ['Currency', (r: any) => r.currency]] as [string, (r: any) => unknown][] : []), ['Validity', (r: any) => r.validityLabel],
        ['Started', (r: any) => r.createdAt], ['Activated', (r: any) => r.activatedAt], ['Expires', (r: any) => r.expiresAt],
      ]} />}>
      <div className="toolbar">
        <select className="select" value={status} onChange={(e) => set('status', e.target.value)}>{STATUSES.filter(([v]) => paid || v !== 'payment_pending').map(([v, l]) => <option key={v} value={v}>{!paid && v === 'form_completed' ? 'Awaiting activation' : l}</option>)}</select>
        <select className="select" value={roleId} onChange={(e) => set('roleId', e.target.value)}><option value="">All roles</option>{roles.data?.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Talent</th><th>Role</th><th>Status</th><th>Requirements</th><th>Activated</th><th>Expires</th></tr></thead>
          <tbody>
            {isLoading && <tr><td colSpan={6} className="muted">Loading…</td></tr>}
            {data?.items.map((r) => (
              <tr key={r.id} className="clickable" onClick={() => nav(`/admin/registrations/${r.id}`)}>
                <td><Person name={r.user?.name ?? 'Unknown'} sub={r.user?.email} /></td>
                <td><strong>{r.role?.name}</strong></td>
                <td><Status status={r.status} /></td>
                <td>{r.completion}%</td>
                <td>{r.activatedAt ? date(r.activatedAt, 'medium') : '—'}</td>
                <td>{r.expiresAt ? date(r.expiresAt, 'medium') : '—'}</td>
              </tr>
            ))}
            {data && !data.items.length && <tr><td colSpan={6} className="muted">No registrations match these filters.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set('page', String(p))} />}
    </AdminPage>
  );
}
