import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Modal, Status, useToast } from '../../components/ui';
import { get, patch, post } from '../../lib/api';
import { date, dateTime } from '../../lib/format';
import { AdminPage } from './kit';

export default function Compliance() {
  const toast = useToast();
  const [tab, setTab] = useState<'requests' | 'legal'>('requests');
  const legal = useQuery({ queryKey: ['a-legal'], queryFn: () => get<{ documents: any[] }>('/accounts/admin/legal') });
  const reqs = useQuery({ queryKey: ['a-privacy'], queryFn: () => get<{ items: any[] }>('/accounts/admin/data-requests') });
  const [edit, setEdit] = useState<any | null>(null);
  const [doc, setDoc] = useState<any | null>(null);
  const open = (reqs.data?.items ?? []).filter((r) => ['received', 'in_progress'].includes(r.status)).length;
  return (
    <AdminPage title="Privacy & legal" intro="Privacy requests (access, correction, deletion) and versioned legal documents. Users are asked to accept new versions of required documents.">
      <div className="tabs" style={{ marginBottom: 24 }}>
        <button className={tab === 'requests' ? 'on' : ''} onClick={() => setTab('requests')}>Privacy requests<span className="count">{open} open</span></button>
        <button className={tab === 'legal' ? 'on' : ''} onClick={() => setTab('legal')}>Legal documents</button>
      </div>
      {tab === 'requests' && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>User</th><th>Request</th><th>Received</th><th>Due</th><th>Status</th><th /></tr></thead>
            <tbody>
              {(reqs.data?.items ?? []).map((r) => (
                <tr key={r.id}>
                  <td><Link className="link" to={`/admin/users/${r.user_id}`}>{r.first_name} {r.last_name}</Link><span className="sub">{r.email}</span></td>
                  <td style={{ textTransform: 'capitalize' }}>{r.type}{r.note && <span className="sub">{r.note}</span>}</td>
                  <td>{date(r.created_at, 'medium')}</td>
                  <td>{new Date(r.due_at) < new Date() && ['received', 'in_progress'].includes(r.status) ? <span style={{ color: 'var(--danger)', fontWeight: 700 }}>Overdue</span> : date(r.due_at, 'medium')}</td>
                  <td><Status status={r.status} /></td>
                  <td><button className="btn btn-outline btn-xs" onClick={() => setEdit({ ...r, next: r.status === 'received' ? 'in_progress' : 'completed', resolution: r.resolution ?? '' })}>Update</button></td>
                </tr>
              ))}
              {reqs.data?.items.length === 0 && <tr><td colSpan={6} className="muted">No privacy requests.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {tab === 'legal' && (
        <>
          <div className="toolbar"><button className="btn btn-primary btn-sm" onClick={() => setDoc({ type: 'terms', version: '', title: '', body: '', required: true })}>New document version</button></div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Document</th><th>Version</th><th>Required</th><th>Status</th><th>Published</th><th /></tr></thead>
              <tbody>
                {(legal.data?.documents ?? []).map((d) => (
                  <tr key={d.id}>
                    <td><strong>{d.title}</strong><span className="sub">{d.type}</span></td>
                    <td className="mono">{d.version}</td>
                    <td>{d.required ? 'Yes' : 'No'}</td>
                    <td><Status status={d.status === 'retired' ? 'archived' : d.status === 'draft' ? 'pending' : d.status} label={d.status === 'retired' ? 'Retired' : d.status === 'draft' ? 'Draft' : 'Current'} /></td>
                    <td>{d.published_at ? date(d.published_at, 'medium') : '—'}</td>
                    <td>{d.status === 'draft' && <button className="btn btn-dark btn-xs" onClick={async () => { await post(`/accounts/admin/legal/${d.id}/publish`); toast('Published. Users will be asked to accept it.'); legal.refetch(); }}>Publish</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} eyebrow="Privacy request" title={`Update ${edit?.type} request`} footer={<>
        <button className="btn btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn btn-primary" onClick={async () => { await patch(`/accounts/admin/data-requests/${edit.id}`, { status: edit.next, resolution: edit.resolution || undefined }); toast('Request updated'); setEdit(null); reqs.refetch(); }}>Save</button>
      </>}>
        {edit && <div className="stack gap-16">
          <p className="muted">Received {dateTime(edit.created_at)}. Canadian privacy law generally requires a response within 30 days.</p>
          <label className="field"><span className="field-label">Status</span><select className="select" value={edit.next} onChange={(e) => setEdit({ ...edit, next: e.target.value })}><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="rejected">Rejected</option></select></label>
          <label className="field"><span className="field-label">Resolution notes</span><textarea className="textarea" rows={4} value={edit.resolution} onChange={(e) => setEdit({ ...edit, resolution: e.target.value })} /></label>
        </div>}
      </Modal>
      <Modal open={!!doc} onClose={() => setDoc(null)} eyebrow="Legal document" title="New document version" wide footer={<>
        <button className="btn btn-ghost" onClick={() => setDoc(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={!doc?.version || !doc?.title || !doc?.body} onClick={async () => { try { await post('/accounts/admin/legal', doc); toast('Saved as draft — publish when ready'); setDoc(null); legal.refetch(); } catch (e) { toast((e as Error).message, 'error'); } }}>Save draft</button>
      </>}>
        {doc && <div className="form-grid">
          <label className="field"><span className="field-label">Document</span><select className="select" value={doc.type} onChange={(e) => setDoc({ ...doc, type: e.target.value })}><option value="terms">Terms of Service</option><option value="privacy">Privacy Policy</option><option value="casting_visibility">Casting Visibility Consent</option></select></label>
          <label className="field"><span className="field-label">Version</span><input className="input" value={doc.version} onChange={(e) => setDoc({ ...doc, version: e.target.value })} placeholder="e.g. 2026.2" /></label>
          <label className="field full"><span className="field-label">Title</span><input className="input" value={doc.title} onChange={(e) => setDoc({ ...doc, title: e.target.value })} /></label>
          <label className="field full"><span className="field-label">Text</span><textarea className="textarea" rows={12} value={doc.body} onChange={(e) => setDoc({ ...doc, body: e.target.value })} /></label>
          <label className="switch full"><input type="checkbox" checked={doc.required} onChange={(e) => setDoc({ ...doc, required: e.target.checked })} /><span className="track" /><span>Users must accept this document</span></label>
        </div>}
      </Modal>
    </AdminPage>
  );
}
