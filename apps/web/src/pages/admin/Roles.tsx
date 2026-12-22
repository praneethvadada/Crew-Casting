import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { Icon, IconTile } from '../../components/Icon';
import { Status, useToast } from '../../components/ui';
import { get, post, put } from '../../lib/api';
import { money, validity } from '../../lib/format';
import { AdminPage } from './kit';
import { useMonetization } from '../../lib/monetization';

export default function Roles() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { on: paid } = useMonetization();
  const { data, isLoading } = useQuery({ queryKey: ['a-roles'], queryFn: () => get<{ roles: any[] }>('/hiring/admin/roles') });
  const roles = data?.roles ?? [];
  const refresh = () => { qc.invalidateQueries({ queryKey: ['a-roles'] }); qc.invalidateQueries({ queryKey: ['roles'] }); };
  async function move(i: number, dir: -1 | 1) {
    const ids = roles.map((r) => r.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    await put('/hiring/admin/roles/order', { ids });
    refresh();
  }
  async function toggle(r: any) {
    try {
      await post(`/hiring/admin/roles/${r.id}/${r.status === 'published' ? 'unpublish' : 'publish'}`);
      toast(r.status === 'published' ? `${r.name} disabled — hidden from members` : `${r.name} enabled — members can register`);
      refresh();
    } catch (e) { toast((e as Error).message, 'error'); }
  }
  return (
    <AdminPage title="Casting roles" intro="Each role is a separate registration. Its validity, requirements and form are configured here."
      actions={<Link to="/admin/roles/new" className="btn btn-primary"><Icon name="plus" size={18} /> New role</Link>}>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th style={{ width: 90 }}>Order</th><th>Role</th><th>Enabled</th>{paid && <th>Price</th>}<th>Validity</th><th>Registration form</th><th>Active</th></tr></thead>
          <tbody>
            {isLoading && <tr><td colSpan={paid ? 7 : 6} className="muted">Loading…</td></tr>}
            {roles.map((r, i) => (
              <tr key={r.id} className="clickable" onClick={() => nav(`/admin/roles/${r.id}`)}>
                <td onClick={(e) => e.stopPropagation()}>
                  <div className="row gap-4">
                    <button className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up" style={{ transform: 'rotate(180deg)' }}><Icon name="chevronDown" size={16} stroke={2} /></button>
                    <button className="icon-btn" disabled={i === roles.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><Icon name="chevronDown" size={16} stroke={2} /></button>
                  </div>
                </td>
                <td><span className="role-cell"><IconTile name={r.icon ?? 'mask'} size="sm" /><span><strong>{r.name}</strong><span className="sub">/{r.slug}</span></span></span></td>
                <td onClick={(e) => e.stopPropagation()}>
                  {r.status === 'archived' ? <Status status={r.status} /> : (
                    <label className="switch" title={r.status === 'published' ? 'Enabled: members can register for this role' : 'Disabled: hidden from members'}>
                      <input type="checkbox" checked={r.status === 'published'} onChange={() => toggle(r)} aria-label={`${r.name} ${r.status === 'published' ? 'enabled' : 'disabled'}`} /><span className="track" />
                      <span style={{ minWidth: 70 }}>{r.status === 'published' ? 'Enabled' : 'Disabled'}</span>
                    </label>
                  )}
                </td>
                {paid && <td className="num" style={{ whiteSpace: 'nowrap' }}><strong>{money(r.feeCents, r.currency)} {r.currency}</strong><span className="sub">{r.taxRateBps ? `+ ${r.taxRateBps / 100}% ${r.taxLabel ?? 'tax'}` : 'No tax'}</span></td>}
                <td style={{ whiteSpace: 'nowrap' }}>{validity(r.validityValue, r.validityUnit)}</td>
                <td>{r.formName ? <>{r.formName}{!r.formPublished && <span className="sub" style={{ color: 'var(--danger)' }}>Not published</span>}</> : <span style={{ color: 'var(--danger)' }}>None assigned</span>}</td>
                <td className="num">{r.activeCount}<span className="sub">{r.registrationCount} total</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminPage>
  );
}
