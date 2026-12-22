import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Icon } from '../../components/Icon';
import { Modal, Status, useToast } from '../../components/ui';
import { get, post } from '../../lib/api';
import { date } from '../../lib/format';
import { useCastingRoles } from '../../lib/features';
import { AdminPage, Card } from './kit';

export default function Forms() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { on: rolesOn } = useCastingRoles();
  const { data } = useQuery({ queryKey: ['a-forms'], queryFn: () => get<{ forms: any[] }>('/hiring/admin/forms') });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [copy, setCopy] = useState('');
  const forms = data?.forms ?? [];
  const master = forms.find((f) => f.kind === 'master_profile');
  const roleForms = forms.filter((f) => f.kind !== 'master_profile');
  const state = (f: any) => (f.draft && f.published ? `Draft v${f.draft.version} in progress` : f.draft ? `Draft v${f.draft.version} — not yet published` : f.published ? `Published v${f.published.version}` : 'Empty');
  return (
    <AdminPage title="Form builder" intro={rolesOn ? 'Build the Master Profile form every user completes first, and the registration form for each casting role. Changes are drafted, previewed and published as new versions.' : 'Build the Master Profile form every user completes. Changes are drafted, previewed and published as new versions.'}
      actions={rolesOn ? <button className="btn btn-primary" onClick={() => setOpen(true)}><Icon name="plus" size={18} /> New role form</button> : undefined}>
      {master && (
        <Card title="Master Profile form" action={<Link to={`/admin/forms/${master.id}`} className="btn btn-dark btn-sm"><Icon name="edit" size={16} /> Open builder</Link>}>
          <div className="row gap-24 wrap">
            <span className="display-s">{master.name}</span>
            <Status status={master.published ? 'published' : 'pending'} label={state(master)} />
            <span className="muted">{rolesOn ? 'Completed by every user before they can register for any role.' : 'Completed by every user. It includes the categories casting uses to find talent.'}</span>
          </div>
        </Card>
      )}
      {rolesOn && (
        <>
          <div style={{ height: 28 }} />
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Role registration form</th><th>Status</th><th>Used by</th><th>Last updated</th><th /></tr></thead>
              <tbody>
                {roleForms.map((f) => (
                  <tr key={f.id} className="clickable" onClick={() => nav(`/admin/forms/${f.id}`)}>
                    <td><strong>{f.name}</strong>{f.description && <span className="sub">{f.description}</span>}</td>
                    <td><Status status={f.published ? (f.draft ? 'pending' : 'published') : 'pending'} label={state(f)} /></td>
                    <td>{f.roles.length ? f.roles.map((r: any) => r.name).join(', ') : <span className="muted">Not assigned</span>}</td>
                    <td>{date(f.updated_at, 'medium')}</td>
                    <td><span className="link">Open</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Modal open={open} onClose={() => setOpen(false)} eyebrow="New form" title="Create a role registration form" footer={<>
            <button className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn btn-primary" disabled={name.trim().length < 2} onClick={async () => {
              try { const r = await post<{ form: { id: string } }>('/hiring/admin/forms', { name, copyFromFormId: copy || undefined }); qc.invalidateQueries({ queryKey: ['a-forms'] }); nav(`/admin/forms/${r.form.id}`); }
              catch (e) { toast((e as Error).message, 'error'); }
            }}>Create and open builder</button>
          </>}>
            <div className="stack gap-16">
              <label className="field"><span className="field-label">Form name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Horse Rider Registration" autoFocus /></label>
              <label className="field"><span className="field-label">Start from</span>
                <select className="select" value={copy} onChange={(e) => setCopy(e.target.value)}><option value="">A blank form</option>{roleForms.map((f) => <option key={f.id} value={f.id}>A copy of {f.name}</option>)}</select>
              </label>
            </div>
          </Modal>
        </>
      )}
    </AdminPage>
  );
}
