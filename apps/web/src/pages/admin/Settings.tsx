import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ErrorNote, PasswordInput, Spinner, useToast } from '../../components/ui';
import { get, post, put } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { AdminPage, Card, Field } from './kit';

export default function Settings() {
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['a-settings'], queryFn: () => get<{ settings: Record<string, any> }>('/hiring/admin/settings') });
  const [s, setS] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState(false);
  const [staff, setStaff] = useState({ firstName: '', lastName: '', email: '', password: '', role: 'casting' });
  const [staffErr, setStaffErr] = useState<unknown>(null);
  useEffect(() => { if (data) setS(data.settings); }, [data]);
  return (
    <AdminPage title="Settings" intro={s.castingRolesEnabled === true ? 'Platform-wide configuration. Role validity and forms are managed on each role.' : 'Platform-wide configuration.'}>
      <div className="a-grid cols-2">
        <Card title="Platform" action={<button className="btn btn-primary btn-sm" disabled={busy} onClick={async () => { setBusy(true); try { await put('/hiring/admin/settings', s); await qc.invalidateQueries(); toast('Settings saved'); } finally { setBusy(false); } }}>{busy ? <Spinner size={16} /> : 'Save'}</button>}>
          <div className="stack gap-16">
            <Field label="Support email"><input className="input" value={s.supportEmail ?? ''} onChange={(e) => setS({ ...s, supportEmail: e.target.value })} /></Field>
            <Field label="Default currency"><select className="select" value={s.defaultCurrency ?? 'CAD'} onChange={(e) => setS({ ...s, defaultCurrency: e.target.value })}><option>CAD</option><option>USD</option></select></Field>
            <Field label="Default renewal reminder (days)"><input className="input" type="number" value={s.defaultExpiringSoonDays ?? 30} onChange={(e) => setS({ ...s, defaultExpiringSoonDays: Number(e.target.value) })} /></Field>
            <Field label="Casting visibility notice" hint="Shown to users near their casting profile."><textarea className="textarea" rows={3} value={s.castingVisibilityNotice ?? ''} onChange={(e) => setS({ ...s, castingVisibilityNotice: e.target.value })} /></Field>
            <label className="switch"><input type="checkbox" checked={s.castingRolesEnabled === true} onChange={(e) => setS({ ...s, castingRolesEnabled: e.target.checked })} /><span className="track" /><span><strong>Casting roles and registrations</strong><br /><span className="muted xsmall">Off: casting roles, role registration forms, registrations and payments are hidden everywhere. Members complete their Master Profile and choose categories, and casting finds them by category. On: members can register for casting roles.</span></span></label>
            {s.castingRolesEnabled === true && (
              <>
                <label className="switch"><input type="checkbox" checked={s.allowNewRegistrations !== false} onChange={(e) => setS({ ...s, allowNewRegistrations: e.target.checked })} /><span className="track" /><span>Accept new role registrations</span></label>
                <label className="switch"><input type="checkbox" checked={s.monetizationEnabled === true} onChange={(e) => setS({ ...s, monetizationEnabled: e.target.checked })} /><span className="track" /><span><strong>Monetization</strong><br /><span className="muted xsmall">Off: no prices or payments appear anywhere and every registration is free. On: role fees are shown and charged.</span></span></label>
              </>
            )}
          </div>
        </Card>
        <Card title="Staff accounts">
          <div className="stack gap-16">
            <p className="muted">Create accounts for casting professionals (talent search and messages) or administrators{user?.role !== 'super_admin' ? ' (super administrators only)' : ''}.</p>
            <ErrorNote error={staffErr} />
            <div className="form-grid">
              <Field label="First name"><input className="input" value={staff.firstName} onChange={(e) => setStaff({ ...staff, firstName: e.target.value })} /></Field>
              <Field label="Last name"><input className="input" value={staff.lastName} onChange={(e) => setStaff({ ...staff, lastName: e.target.value })} /></Field>
              <Field label="Email" full><input className="input" type="email" value={staff.email} onChange={(e) => setStaff({ ...staff, email: e.target.value })} /></Field>
              <Field label="Temporary password" hint="At least 10 characters with a letter and a number."><PasswordInput value={staff.password} onChange={(e) => setStaff({ ...staff, password: e.target.value })} /></Field>
              <Field label="Access"><select className="select" value={staff.role} onChange={(e) => setStaff({ ...staff, role: e.target.value })}><option value="casting">Casting professional</option>{user?.role === 'super_admin' && <option value="admin">Administrator</option>}</select></Field>
            </div>
            <button className="btn btn-dark btn-sm" style={{ alignSelf: 'flex-start' }} onClick={async () => { setStaffErr(null); try { await post('/auth/admin/users', staff); toast('Staff account created'); setStaff({ firstName: '', lastName: '', email: '', password: '', role: 'casting' }); } catch (e) { setStaffErr(e); } }}>Create account</button>
          </div>
        </Card>
      </div>
    </AdminPage>
  );
}
