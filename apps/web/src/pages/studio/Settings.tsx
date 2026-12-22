import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { ErrorNote, Modal, PasswordInput, Spinner, Status, useToast } from '../../components/ui';
import { get, post, put } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { date, dateTime } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';
import { useCastingRoles } from '../../lib/features';

const DOC_NAME: Record<string, string> = { terms: 'Terms of Service', privacy: 'Privacy Policy', casting_visibility: 'Casting Visibility Consent' };

export default function Settings() {
  const { on: rolesOn } = useCastingRoles();
  useDocumentTitle('Settings & privacy');
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const prefs = useQuery({ queryKey: ['prefs'], queryFn: () => get<{ preferences: Record<string, boolean> }>('/accounts/me/notification-preferences') });
  const [withdraw, setWithdraw] = useState<any>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const consents = useQuery({ queryKey: ['consents'], queryFn: () => get<{ consents: any[]; outstanding: any[] }>('/accounts/me/consents') });
  const requests = useQuery({ queryKey: ['data-requests'], queryFn: () => get<{ items: any[] }>('/accounts/me/data-requests') });
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => get<{ sessions: any[] }>('/auth/sessions') });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [pwErr, setPwErr] = useState<unknown>(null);
  const [reqType, setReqType] = useState<string | null>(null);
  const [reqNote, setReqNote] = useState('');

  const setPref = async (k: string, v: boolean) => {
    const next = { ...prefs.data!.preferences, [k]: v };
    qc.setQueryData(['prefs'], { preferences: next });
    await put('/accounts/me/notification-preferences', next);
  };
  const exportData = async () => {
    const d = await get('/accounts/me/data-export');
    const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `ccs-data-export-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
  };

  return (
    <div className="container-narrow" style={{ paddingBottom: 80 }}>
      <div className="page-head"><div className="stack"><span className="eyebrow">Account</span><h1 className="display-l">Settings & privacy</h1></div></div>
      <div className="stack gap-24">
        <section className="panel panel-pad stack gap-16">
          <h2 className="title">Account</h2>
          <dl className="dl"><dt>Name</dt><dd>{user?.firstName} {user?.lastName}</dd><dt>Email</dt><dd className="row gap-8">{user?.email} {user?.emailVerified ? <Status status="active" label="Verified" /> : <Link to="/studio/verify-email" className="link small">Verify</Link>}</dd></dl>
          <hr />
          <h3 className="small" style={{ fontWeight: 700 }}>Change password</h3>
          <ErrorNote error={pwErr} />
          <div className="pair">
            <PasswordInput placeholder="Current password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
            <PasswordInput placeholder="New password (10+ characters)" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
          </div>
          <button className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }} disabled={!pw.currentPassword || pw.newPassword.length < 10} onClick={async () => { setPwErr(null); try { await post('/auth/password/change', pw); setPw({ currentPassword: '', newPassword: '' }); toast('Password updated'); } catch (e) { setPwErr(e); } }}>Update password</button>
          <hr />
          <div className="row between wrap gap-12"><div className="stack gap-4"><h3 className="small" style={{ fontWeight: 700 }}>Active sessions</h3><span className="small muted">{sessions.data?.sessions.length ?? '—'} signed-in device(s)</span></div>
            <button className="btn btn-ghost btn-sm" onClick={async () => { await post('/auth/sessions/revoke-all'); toast('Signed out of all other devices'); sessions.refetch(); }}>Sign out everywhere</button></div>
        </section>

        <section className="panel panel-pad stack gap-16">
          <h2 className="title">Notifications</h2>
          {prefs.data && ([['emailRegistration', 'Registration updates', 'Activation, expiry reminders and renewals'], ['emailOpportunities', 'Announcements', 'News and updates from our casting team'], ['emailMessages', 'Messages', 'When the casting team sends you a message']] as string[][]).filter(([k]) => rolesOn || k !== 'emailRegistration').map(([k, t, d]) => (
            <label className="switch row between" key={k} style={{ justifyContent: 'space-between' }}>
              <span className="stack gap-4"><strong className="small">{t}</strong><span className="xsmall muted">{d}</span></span>
              <span><input type="checkbox" checked={!!prefs.data.preferences[k]} onChange={(e) => setPref(k, e.target.checked)} /><span className="track" /></span>
            </label>
          ))}
          <p className="xsmall muted">In-app notifications are always on. Important account and payment emails are always sent.</p>
        </section>

        <section className="panel panel-pad stack gap-16">
          <div className="row between"><h2 className="title">Consents</h2><Icon name="shield" /></div>
          {consents.data?.outstanding.map((d) => (
            <div className="callout" key={d.type}><Icon name="info" /><div className="row between wrap gap-12 grow"><span>An updated <strong>{d.title}</strong> (v{d.version}) is available.</span>
              <div className="row gap-8"><Link to={`/legal/${d.type}`} target="_blank" className="btn btn-ghost btn-xs">Read</Link><button className="btn btn-primary btn-xs" onClick={async () => { await post('/accounts/me/consents', { documentType: d.type, documentVersion: d.version }); consents.refetch(); }}>Accept</button></div></div></div>
          ))}
          <div className="table-wrap"><table className="table"><thead><tr><th>Document</th><th>Version</th><th>Accepted</th><th>Status</th><th /></tr></thead><tbody>
            {consents.data?.consents.map((c) => (
              <tr key={c.id}>
                <td>{DOC_NAME[c.documentType] ?? c.documentType.replace(/_/g, ' ')}</td>
                <td className="mono">{c.documentVersion}</td>
                <td>{date(c.acceptedAt, 'medium')}</td>
                <td>{c.withdrawnAt ? <Status status="withdrawn" label={`Withdrawn ${date(c.withdrawnAt, 'medium')}`} /> : <Status status="active" label="In effect" />}</td>
                <td style={{ textAlign: 'right' }}>{!c.withdrawnAt && <button className="btn btn-ghost btn-xs" onClick={() => setWithdraw(c)}>Withdraw</button>}</td>
              </tr>
            ))}
          </tbody></table></div>
          <Modal open={!!withdraw} onClose={() => setWithdraw(null)} title={`Withdraw your consent to the ${withdraw ? DOC_NAME[withdraw.documentType] ?? withdraw.documentType : ''}?`}
            footer={<><button className="btn btn-ghost" onClick={() => setWithdraw(null)}>Keep my consent</button><button className="btn btn-danger" disabled={withdrawing} onClick={async () => {
              setWithdrawing(true);
              try { await post(`/accounts/me/consents/${withdraw.id}/withdraw`); toast('Consent withdrawn'); consents.refetch(); qc.invalidateQueries({ queryKey: ['casting-profile'] }); setWithdraw(null); }
              catch (e) { toast((e as Error).message, 'error'); } finally { setWithdrawing(false); }
            }}>{withdrawing ? <Spinner size={16} /> : 'Withdraw consent'}</button></>}>
            {withdraw?.documentType === 'casting_visibility'
              ? <p>Casting professionals will no longer be able to find or view your casting profile. Your Master Profile{rolesOn ? ', registrations' : ''} and media are kept, and you can give consent again here at any time.</p>
              : <p>This document is required to use Canada Casting Studio. After withdrawing, you will be asked to accept it again before continuing. If you want us to stop processing your information entirely, submit a deletion request below instead.</p>}
          </Modal>
        </section>

        <section className="panel panel-pad stack gap-16">
          <h2 className="title">Your data</h2>
          <p className="small muted">Under Canadian privacy law you can access, correct or request deletion of your personal information. Requests are answered within 30 days.</p>
          <div className="row gap-12 wrap">
            <button className="btn btn-outline btn-sm" onClick={exportData}><Icon name="upload" size={14} /> Download my profile data</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setReqType('access')}>Request full access report</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setReqType('correction')}>Request a correction</button>
            <button className="btn btn-danger btn-sm" onClick={() => setReqType('deletion')}>Request account deletion</button>
          </div>
          {!!requests.data?.items.length && (
            <div className="table-wrap"><table className="table"><thead><tr><th>Request</th><th>Submitted</th><th>Due</th><th>Status</th></tr></thead><tbody>
              {requests.data.items.map((r) => <tr key={r.id}><td style={{ textTransform: 'capitalize' }}>{r.type}</td><td>{dateTime(r.created_at)}</td><td>{date(r.due_at, 'medium')}</td><td><Status status={r.status} /></td></tr>)}
            </tbody></table></div>
          )}
        </section>
      </div>
      <Modal open={!!reqType} onClose={() => setReqType(null)} eyebrow="Privacy request" title={reqType === 'deletion' ? 'Request account deletion' : reqType === 'correction' ? 'Request a correction' : 'Request an access report'}
        footer={<><button className="btn btn-ghost" onClick={() => setReqType(null)}>Cancel</button><button className={`btn ${reqType === 'deletion' ? 'btn-danger' : 'btn-primary'}`} onClick={async () => { try { await post('/accounts/me/data-requests', { type: reqType, note: reqNote || undefined }); toast('Request received. We’ll respond within 30 days.'); } catch (e) { toast((e as Error).message, 'error'); } setReqType(null); setReqNote(''); requests.refetch(); }}>Submit request</button></>}>
        <div className="stack gap-12">
          {reqType === 'deletion' && <div className="callout danger"><Icon name="alert" /><span>Deleting your account removes your profile, media{rolesOn ? ' and registrations' : ''}. {rolesOn ? 'Records we must keep by law (such as payment receipts) are retained for the required period.' : 'Records we must keep by law are retained for the required period.'}</span></div>}
          <label className="field"><span className="field-label">Details (optional)</span><textarea className="textarea" rows={4} value={reqNote} onChange={(e) => setReqNote(e.target.value)} /></label>
        </div>
      </Modal>
      {!prefs.data && <Spinner />}
    </div>
  );
}
