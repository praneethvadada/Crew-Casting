import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { get, post } from '../lib/api';
import { Logo } from './Brand';
import { ErrorNote, PageLoading, Spinner } from './ui';

/**
 * Holds the whole website back until the visitor enters the site passcode (when
 * one is configured). The gateway enforces it too, so skipping this screen shows
 * nothing.
 */
export function SiteGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'checking' | 'locked' | 'open'>('checking');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function check() {
    setError(null);
    try { setState((await get<{ locked: boolean }>('/site/status')).locked ? 'locked' : 'open'); }
    catch { setState('locked'); setError(new Error('The site could not be reached. Please try again.')); }
  }
  useEffect(() => { void check(); }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await post('/site/unlock', { passcode: code.trim() }); setState('open'); }
    catch (err) { setError(err); setCode(''); }
    finally { setBusy(false); }
  }

  if (state === 'open') return <>{children}</>;
  if (state === 'checking') return <PageLoading />;
  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <form className="stack gap-24" onSubmit={submit} style={{ width: 'min(420px, 100%)' }} noValidate>
        <div style={{ justifySelf: 'center', alignSelf: 'center' }}><Logo height={140} /></div>
        <div className="stack gap-8">
          <h1 className="display-m">Enter the passcode</h1>
          <p className="muted">This website is private for now.</p>
        </div>
        <ErrorNote error={error} />
        <label className="stack gap-8"><span>Passcode</span>
          <input className="input" type="password" inputMode="numeric" autoComplete="off" autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
        </label>
        <button className="btn btn-primary btn-block" type="submit" disabled={busy || !code.trim()}>{busy ? <Spinner size={16} /> : 'Open website'}</button>
      </form>
    </main>
  );
}
