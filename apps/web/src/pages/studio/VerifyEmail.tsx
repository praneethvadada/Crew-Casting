import { useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { ErrorNote, Spinner, useToast } from '../../components/ui';
import { ApiError, post } from '../../lib/api';
import { useAuth, type VerificationEmail } from '../../lib/auth';
import { useDocumentTitle } from '../../lib/hooks';

/**
 * Where the code stands: `sent` right after sign-up or a resend that worked, `failed` when
 * the email did not go out (with the server's reason), `unknown` when the member arrives
 * later from a link and we cannot tell which email they last got.
 */
type Delivery = { status: 'sent'; at?: Date } | { status: 'failed'; message: string } | { status: 'unknown' };

const NOT_SENT = ['email_not_sent', 'email_rejected'];
const time = (d: Date) => d.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });

export default function VerifyEmail() {
  useDocumentTitle('Verify your email');
  const { user, setSession } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const toast = useToast();
  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const next = params.get('next') ?? '/studio/profile';
  const fromSignup = (useLocation().state as { verificationEmail?: VerificationEmail } | null)?.verificationEmail;
  const [delivery, setDelivery] = useState<Delivery>(
    !fromSignup ? { status: 'unknown' } : fromSignup.sent ? { status: 'sent' } : { status: 'failed', message: fromSignup.message },
  );
  const [sending, setSending] = useState(false);

  async function resend() {
    setSending(true); setError(null);
    try {
      await post('/auth/verify-email/request');
      setDelivery({ status: 'sent', at: new Date() });
    } catch (e) {
      // "Not sent" belongs in the delivery notice; anything else (such as "wait a minute") is a normal error.
      if (e instanceof ApiError && NOT_SENT.includes(e.details?.reason)) setDelivery({ status: 'failed', message: e.message });
      else setError(e);
    } finally { setSending(false); }
  }

  async function verify(code: string) {
    setBusy(true); setError(null);
    try {
      const r = await post<{ accessToken: string; user: any }>('/auth/verify-email/confirm', { code });
      setSession(r.accessToken, r.user);
      toast('Email verified. Welcome to Canada Casting Studio.');
      nav(next, { replace: true });
    } catch (e) { setError(e); setDigits(['', '', '', '', '', '']); refs.current[0]?.focus(); } finally { setBusy(false); }
  }
  function set(i: number, v: string) {
    const clean = v.replace(/\D/g, '');
    if (clean.length > 1) { // paste
      const all = clean.slice(0, 6).split('');
      const d = [...digits]; all.forEach((c, k) => { if (i + k < 6) d[i + k] = c; });
      setDigits(d);
      if (d.every(Boolean)) verify(d.join(''));
      else refs.current[Math.min(5, i + all.length)]?.focus();
      return;
    }
    const d = [...digits]; d[i] = clean; setDigits(d);
    if (clean && i < 5) refs.current[i + 1]?.focus();
    if (d.every(Boolean)) verify(d.join(''));
  }
  if (user?.emailVerified) {
    return <div className="container-narrow" style={{ padding: '96px var(--gutter)' }}><div className="callout"><Icon name="check" /><span>Your email is verified.</span></div></div>;
  }
  return (
    <div className="container-narrow" style={{ padding: 'clamp(56px, 8vw, 110px) var(--gutter)', maxWidth: 620 }}>
      <span className="eyebrow">One quick check</span>
      <h1 className="display-l" style={{ margin: '16px 0 18px' }}>Verify your email</h1>
      <p className="lede">
        {delivery.status === 'failed'
          ? <>We could not send your six-digit code to <strong style={{ color: 'var(--ink)' }}>{user?.email}</strong>.</>
          : delivery.status === 'sent'
            ? <>We sent a six-digit code to <strong style={{ color: 'var(--ink)' }}>{user?.email}</strong>. It expires in 15 minutes.</>
            : <>Enter the six-digit code we sent to <strong style={{ color: 'var(--ink)' }}>{user?.email}</strong>. Codes expire after 15 minutes.</>}
      </p>
      <div className="stack gap-16" style={{ marginTop: 36 }}>
        {delivery.status === 'failed' && (
          <div className="callout danger" role="alert">
            <Icon name="alert" />
            <div className="stack gap-12">
              <span><strong>Code not sent.</strong> {delivery.message}</span>
              <button className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }} onClick={resend} disabled={sending}>
                {sending ? <Spinner size={16} /> : <><Icon name="refresh" size={18} /> Try sending again</>}
              </button>
            </div>
          </div>
        )}
        {delivery.status === 'sent' && delivery.at && (
          <div className="callout ok" role="status"><Icon name="check" /><span>A new code was sent ({time(delivery.at)}). Check your inbox and spam folder.</span></div>
        )}
        <ErrorNote error={error} />
        <div className="code-input" role="group" aria-label="Verification code">
          {digits.map((d, i) => (
            <input key={i} ref={(el) => { refs.current[i] = el; }} value={d} inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} aria-label={`Digit ${i + 1}`}
              onChange={(e) => set(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Backspace' && !d && i > 0) refs.current[i - 1]?.focus(); }} autoFocus={i === 0} disabled={busy} />
          ))}
          {busy && <Spinner />}
        </div>
        <div className="row gap-16 wrap small muted">
          <span>Didn’t receive it?</span>
          <button className="link" style={{ background: 'none', border: 0, padding: 0 }} onClick={resend} disabled={sending}>{sending ? 'Sending…' : 'Send a new code'}</button>
          <button className="link" style={{ background: 'none', border: 0, padding: 0 }} onClick={() => nav('/studio')}>Do this later</button>
        </div>
      </div>
    </div>
  );
}
