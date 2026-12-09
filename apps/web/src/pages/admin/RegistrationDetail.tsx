import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { Modal, PageLoading, Status, useToast } from '../../components/ui';
import { get, post } from '../../lib/api';
import { date, dateTime, moneyExact } from '../../lib/format';
import { AdminPage, Card } from './kit';
import { AnswersView } from './MasterProfileView';
import { useMonetization } from '../../lib/monetization';

export default function RegistrationDetail() {
  const { on: monetized } = useMonetization();
  const { id } = useParams();
  const toast = useToast();
  const { data, refetch } = useQuery({ queryKey: ['a-reg', id], queryFn: () => get<{ registration: any; form: any; history: any[]; periods: any[] }>(`/hiring/admin/registrations/${id}`) });
  const user = useQuery({ queryKey: ['a-user', data?.registration.userId], enabled: !!data, queryFn: () => get<{ user: any }>(`/auth/admin/users/${data!.registration.userId}`) });
  const [verify, setVerify] = useState<null | boolean>(null);
  const [override, setOverride] = useState(false);
  const [note, setNote] = useState('');
  const [newStatus, setNewStatus] = useState('cancelled');
  if (!data) return <PageLoading />;
  const r = data.registration;
  const u = user.data?.user;
  async function doVerify(approve: boolean) {
    try { await post(`/hiring/admin/registrations/${id}/verify`, { approve, note: note || undefined }); toast(approve ? 'Registration verified and activated' : 'Returned to the user for more information'); setVerify(null); setNote(''); refetch(); }
    catch (e) { toast((e as Error).message, 'error'); }
  }
  async function doOverride() {
    try { await post(`/hiring/admin/registrations/${id}/status`, { status: newStatus, note }); toast('Status updated'); setOverride(false); setNote(''); refetch(); }
    catch (e) { toast((e as Error).message, 'error'); }
  }
  return (
    <AdminPage title={`${r.role.name} registration`} crumbs={[{ to: '/admin/registrations', label: 'Registrations' }]}
      intro={<span className="row gap-16 wrap"><Status status={r.status} />{u && <Link to={`/admin/users/${u.id}`} className="link">{u.firstName} {u.lastName}</Link>}<span>Started {date(r.createdAt)}</span></span>}
      actions={<>
        {r.status === 'under_verification' && <><button className="btn btn-outline btn-sm" onClick={() => setVerify(false)}>Request more information</button><button className="btn btn-primary btn-sm" onClick={() => setVerify(true)}><Icon name="check" size={16} /> Verify and activate</button></>}
        <button className="btn btn-ghost btn-sm" onClick={() => setOverride(true)}>Change status</button>
        {u && <Link to={`/admin/talent/${u.id}`} className="btn btn-ghost btn-sm"><Icon name="eye" size={16} /> Casting profile</Link>}
      </>}>
      <div className="admin-grid-2">
        <div className="stack gap-24">
          <h2 className="display-s">Role-specific information</h2>
          {data.form ? <AnswersView form={data.form} data={r.data} /> : <p className="muted">No form version attached.</p>}
        </div>
        <div className="stack gap-24">
          <Card title="Registration">
            <dl className="dl">
              <dt>Status</dt><dd><Status status={r.status} /></dd>
              <dt>Validity</dt><dd>{r.validityLabel ?? r.role.validityLabel}</dd>
              {monetized && <><dt>Amount</dt><dd>{r.totalCents != null ? moneyExact(r.totalCents, r.currency ?? 'CAD') : '—'}</dd>
              <dt>Paid</dt><dd>{r.paidAt ? dateTime(r.paidAt) : '—'}</dd></>}
              <dt>Activated</dt><dd>{r.activatedAt ? dateTime(r.activatedAt) : '—'}</dd>
              <dt>Expires</dt><dd>{r.expiresAt ? date(r.expiresAt) : '—'}</dd>
              {monetized && r.currentPaymentId && <><dt>Payment</dt><dd><Link className="link" to={`/admin/payments?q=${r.currentPaymentId}`}>View payment</Link></dd></>}
            </dl>
          </Card>
          <Card title={monetized ? 'Paid terms' : 'Terms'} flush>
            <div className="a-list">
              {data.periods.map((p) => <div key={p.id}><span>{date(p.starts_at, 'medium')} – {date(p.ends_at, 'medium')}</span><span className="muted">{p.is_renewal ? 'Renewal' : 'Initial'}</span>{monetized && <span style={{ marginLeft: 'auto', fontWeight: 700 }}>{moneyExact(p.amount_cents, p.currency)}</span>}</div>)}
              {!data.periods.length && <div className="muted">No terms recorded yet.</div>}
            </div>
          </Card>
          <Card title="History" flush>
            <ul className="activity">{data.history.slice().reverse().map((h) => <li key={h.id}><span>{h.note ?? `${h.from_status ?? 'new'} → ${h.to_status}`}</span><span className="muted xsmall">{dateTime(h.created_at)}</span></li>)}</ul>
          </Card>
        </div>
      </div>
      <Modal open={verify !== null} onClose={() => setVerify(null)} eyebrow="Verification" title={verify ? 'Verify and activate' : 'Request more information'} footer={<>
        <button className="btn btn-ghost" onClick={() => setVerify(null)}>Cancel</button>
        <button className={`btn ${verify ? 'btn-primary' : 'btn-dark'}`} disabled={!verify && note.trim().length < 5} onClick={() => doVerify(!!verify)}>{verify ? 'Activate registration' : 'Send to user'}</button>
      </>}>
        <div className="stack gap-12">
          <p>{verify ? `The registration becomes active today for ${r.validityLabel ?? r.role.validityLabel}. The user is notified.` : 'The user is notified with your note and can update their registration.'}</p>
          <label className="field"><span className="field-label">{verify ? 'Internal note (optional)' : 'What needs to change?'}</span><textarea className="textarea" rows={4} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        </div>
      </Modal>
      <Modal open={override} onClose={() => setOverride(false)} eyebrow="Manual change" title="Change registration status" footer={<>
        <button className="btn btn-ghost" onClick={() => setOverride(false)}>Cancel</button>
        <button className="btn btn-dark" disabled={note.trim().length < 3} onClick={doOverride}>Update status</button>
      </>}>
        <div className="stack gap-12">
          <label className="field"><span className="field-label">New status</span><select className="select" value={newStatus} onChange={(e) => setNewStatus(e.target.value)}><option value="cancelled">Cancelled</option><option value="active">Active</option><option value="expired">Expired</option></select></label>
          <label className="field"><span className="field-label">Reason (recorded in the audit log)</span><textarea className="textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        </div>
      </Modal>
    </AdminPage>
  );
}
