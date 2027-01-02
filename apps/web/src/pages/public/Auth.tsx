import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Lockup, Logo } from '../../components/Brand';
import { Icon } from '../../components/Icon';
import { ErrorNote, PasswordInput, Spinner } from '../../components/ui';
import { ApiError, get, post } from '../../lib/api';
import { isStaff, useAuth } from '../../lib/auth';
import { useDocumentTitle } from '../../lib/hooks';
import { useCastingRoles } from '../../lib/features';
import { useMonetization } from '../../lib/monetization';

/**
 * Sign-in / sign-up layout: a typographic brand panel (no photography) beside
 * the form. The panel is hidden on phones, where the form stands alone.
 */
export function AuthFrame({ eyebrow, statement, notes, children }: { eyebrow: string; statement: ReactNode; notes?: [string, string][]; children: ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-aside">
        <Link to="/" aria-label="Canada Casting Studio home"><Logo height={150} /></Link>
        <div className="stack gap-24">
          <span className="eyebrow">{eyebrow}</span>
          <p className="auth-statement">{statement}</p>
        </div>
        {notes && (
          <ol className="auth-notes">
            {notes.map(([t, d], k) => <li key={t}><span className="n">{k + 1}</span><div><strong>{t}</strong><p>{d}</p></div></li>)}
          </ol>
        )}
      </aside>
      <div className="panel-side">
        <div className="inner">
          <div className="auth-mobile-logo"><Lockup height={44} /></div>
          {children}
        </div>
      </div>
    </div>
  );
}

export function TextField({ label, error, hint, ...rest }: { label: string; error?: string; hint?: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`field ${error ? 'invalid' : ''}`}>
      <span className="field-label">{label}</span>
      {rest.type === 'password' ? <PasswordInput {...rest} aria-invalid={!!error} /> : <input className="input" {...rest} aria-invalid={!!error} />}
      {hint && !error && <span className="field-help">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}

export function Login({ admin = false }: { admin?: boolean }) {
  useDocumentTitle(admin ? 'Casting operations sign in' : 'Sign in');
  const { login } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const u = await login(email, password);
      const next = params.get('next');
      nav(next && next.startsWith('/') ? next : isStaff(u) ? '/admin' : '/studio', { replace: true });
    } catch (err) { setError(err); } finally { setBusy(false); }
  }
  return (
    <AuthFrame
      eyebrow={admin ? 'Casting operations' : 'Welcome back'}
      statement={admin ? <>The control room for <em>every production</em> we cast.</> : <>Your next role is <em>waiting in the wings.</em></>}
    >
      <div className="stack gap-8">
        <span className="eyebrow">{admin ? 'Casting operations' : 'Sign in'}</span>
        <h1 className="display-m">{admin ? 'Casting team access' : 'Return to your studio'}</h1>
      </div>
      <form className="stack gap-16" onSubmit={submit} noValidate>
        <ErrorNote error={error} />
        <TextField label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <TextField label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <div className="row between"><span /><Link to="/forgot-password" className="link">Forgot your password?</Link></div>
        <button className="btn btn-primary btn-block" disabled={busy || !email || !password}>{busy ? <Spinner size={16} /> : 'Sign in'}</button>
      </form>
      {!admin && <p className="muted">New to Canada Casting Studio? <Link to={`/signup${params.get('next') ? `?next=${encodeURIComponent(params.get('next')!)}` : ''}`} className="link">Create your casting profile</Link></p>}
    </AuthFrame>
  );
}

export function Signup() {
  const { on: paid } = useMonetization();
  const { on: rolesOn } = useCastingRoles();
  useDocumentTitle('Create your casting profile');
  const { signup } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const legal = useQuery({ queryKey: ['legal'], queryFn: () => get<{ documents: { type: string; version: string; title: string; required: boolean }[] }>('/accounts/legal') });
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '' });
  const [accepted, setAccepted] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<unknown>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const docs = legal.data?.documents ?? [];
  const allAccepted = docs.filter((d) => d.required).every((d) => accepted[d.type]);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setFieldErrors({});
    try {
      const { verificationEmail } = await signup({ ...form, consents: docs.filter((d) => accepted[d.type]).map((d) => ({ documentType: d.type, documentVersion: d.version })) });
      const next = params.get('next');
      // The verify page says whether the code went out, and why not if it did not.
      nav(`/studio/verify-email${next ? `?next=${encodeURIComponent(next)}` : ''}`, { replace: true, state: { verificationEmail } });
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setFieldErrors(err.fields);
      setError(err);
    } finally { setBusy(false); }
  }
  return (
    <AuthFrame
      eyebrow="Your casting identity"
      statement={rolesOn ? <>Build it once. <em>Take it to every role.</em></> : <>Build it once. <em>Be found by category.</em></>}
      notes={rolesOn ? [
        ['Complete your Master Profile', 'Saved as you go — finish it across as many visits as you need.'],
        ['Register as a casting role', 'Add only what that role asks for: its requirements and media.'],
        paid ? ['Review and pay', 'Each role has its own fee and validity, shown before you pay.'] : ['Review and activate', 'Each role has its own validity, shown before you activate.'],
      ] : [
        ['Complete your Master Profile', 'Saved as you go — finish it across as many visits as you need.'],
        ['Choose your categories', 'Principals, Background, Kids and more, so casting can find you.'],
        ['Add your photos and videos', 'Build your portfolio and preview exactly what casting sees.'],
      ]}
    >
      <div className="stack gap-8">
        <span className="eyebrow">Create your profile</span>
        <h1 className="display-m">Step into the frame</h1>
      </div>
      <form className="stack gap-16" onSubmit={submit} noValidate>
        <ErrorNote error={error} />
        <div className="row gap-12" style={{ alignItems: 'flex-start' }}>
          <div className="grow"><TextField label="First name" autoComplete="given-name" value={form.firstName} onChange={set('firstName')} error={fieldErrors.firstName} /></div>
          <div className="grow"><TextField label="Last name" autoComplete="family-name" value={form.lastName} onChange={set('lastName')} error={fieldErrors.lastName} /></div>
        </div>
        <TextField label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={fieldErrors.email} />
        <TextField label="Password" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} error={fieldErrors.password} hint="At least 10 characters, with a letter and a number." />
        <div className="stack gap-8" style={{ marginTop: 4 }}>
          {docs.map((d) => (
            <label key={d.type} className={`choice ${accepted[d.type] ? 'on' : ''}`} style={{ alignItems: 'flex-start' }}>
              <input type="checkbox" checked={!!accepted[d.type]} onChange={(e) => setAccepted({ ...accepted, [d.type]: e.target.checked })} />
              <span className="tick" style={{ marginTop: 2 }} />
              <span>I have read and accept the <Link to={`/legal/${d.type}`} target="_blank" className="link">{d.title}</Link> <span className="muted">(v{d.version})</span></span>
            </label>
          ))}
        </div>
        <button className="btn btn-primary btn-block" disabled={busy || !allAccepted || !form.email || !form.password || !form.firstName || !form.lastName}>
          {busy ? <Spinner size={16} /> : <>Create profile <Icon name="arrow" size={16} /></>}
        </button>
      </form>
      <p className="muted">Already registered? <Link to="/login" className="link">Sign in</Link></p>
    </AuthFrame>
  );
}

export function ForgotPassword() {
  useDocumentTitle('Reset your password');
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try { setSent((await post<{ message: string }>('/auth/password/forgot', { email })).message); } catch (err) { setError(err); } finally { setBusy(false); }
  }
  return (
    <AuthFrame eyebrow="Account recovery" statement={<>Back to your mark <em>in a moment.</em></>}>
      <div className="stack gap-8"><span className="eyebrow">Forgot password</span><h1 className="display-m">Reset your password</h1></div>
      {sent ? <div className="callout"><Icon name="mail" /><span>{sent}</span></div> : (
        <form className="stack gap-16" onSubmit={submit}>
          <ErrorNote error={error} />
          <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <button className="btn btn-primary btn-block" disabled={busy || !email}>{busy ? <Spinner size={16} /> : 'Send reset link'}</button>
        </form>
      )}
      <Link to="/login" className="link" style={{ alignSelf: 'flex-start' }}>Return to sign in</Link>
    </AuthFrame>
  );
}

export function ResetPassword() {
  useDocumentTitle('Choose a new password');
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try { await post('/auth/password/reset', { token: params.get('token'), password }); nav('/login?reset=1', { replace: true }); } catch (err) { setError(err); } finally { setBusy(false); }
  }
  return (
    <AuthFrame eyebrow="Account recovery" statement={<>A fresh take.</>}>
      <div className="stack gap-8"><span className="eyebrow">New password</span><h1 className="display-m">Choose a new password</h1></div>
      <form className="stack gap-16" onSubmit={submit}>
        <ErrorNote error={error} />
        <TextField label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint="At least 10 characters, with a letter and a number." />
        <button className="btn btn-primary btn-block" disabled={busy || password.length < 10}>{busy ? <Spinner size={16} /> : 'Update password'}</button>
      </form>
    </AuthFrame>
  );
}
