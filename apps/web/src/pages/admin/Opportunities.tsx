import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Icon } from '../../components/Icon';
import { Photo, Status } from '../../components/ui';
import { get } from '../../lib/api';
import { date } from '../../lib/format';
import { photo } from '../../lib/photos';
import { AdminPage } from './kit';

export default function Opportunities() {
  const nav = useNavigate();
  const [status, setStatus] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['a-reqs', status], queryFn: () => get<{ items: any[] }>(`/hiring/admin/requirements${status ? `?status=${status}` : ''}`) });
  return (
    <AdminPage title="Casting calls" intro="Casting requirements from productions. Opening a call notifies every user with an active registration for its role."
      actions={<Link to="/admin/opportunities/new" className="btn btn-gold"><Icon name="plus" size={18} /> New casting call</Link>}>
      <div className="toolbar">
        <div className="chip-select">{[['', 'All'], ['open', 'Open'], ['draft', 'Drafts'], ['closed', 'Closed'], ['archived', 'Archived']].map(([v, l]) => <button key={v} className={status === v ? 'on' : ''} onClick={() => setStatus(v)}>{l}</button>)}</div>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Casting call</th><th>Looking for</th><th>Location</th><th>Submissions close</th><th>Status</th><th>Submissions</th></tr></thead>
          <tbody>
            {isLoading && <tr><td colSpan={6} className="muted">Loading…</td></tr>}
            {data?.items.map((o) => (
              <tr key={o.id} className="clickable" onClick={() => nav(`/admin/opportunities/${o.id}`)}>
                <td><span className="role-cell"><Photo className="ph" src={photo(o.coverImageUrl, 200)} alt="" /><span><strong>{o.title}</strong><span className="sub">{o.production}</span></span></span></td>
                <td>{o.roleName ?? 'Any role'}</td>
                <td>{[o.locationCity, o.locationProvince].filter(Boolean).join(', ') || '—'}</td>
                <td>{o.deadline ? date(o.deadline, 'medium') : '—'}</td>
                <td><Status status={o.status} label={o.status === 'draft' ? 'Draft' : undefined} /></td>
                <td className="num">{o.applicationCount}</td>
              </tr>
            ))}
            {data && !data.items.length && <tr><td colSpan={6} className="muted">No casting calls yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </AdminPage>
  );
}
