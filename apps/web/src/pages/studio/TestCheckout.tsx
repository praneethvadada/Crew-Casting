import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { Icon } from '../../components/Icon';
import { ErrorNote, PageLoading, Spinner } from '../../components/ui';
import { get, post } from '../../lib/api';
import { moneyExact } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';

/**
 * Development-only stand-in for the payment provider's hosted checkout
 * (Stripe Checkout / Moneris in production). The outcome is reported to the
 * Payment Service, which verifies it server-side exactly as a webhook would.
 */
export default function TestCheckout() {
  useDocumentTitle('Test checkout');
  const [params] = useSearchParams();
  const ref = params.get('session') ?? '';
  const { data, isLoading, error } = useQuery({ queryKey: ['mock-session', ref], queryFn: () => get<{ payment: any; session: any }>(`/payments/mock/sessions/${ref}`) });
  const [busy, setBusy] = useState<'succeeded' | 'failed' | null>(null);
  const [err, setErr] = useState<unknown>(null);
  if (isLoading) return <PageLoading />;
  if (error || !data) return <div className="container-narrow" style={{ padding: 80 }}><ErrorNote error={error ?? 'Session not found'} /></div>;
  async function complete(outcome: 'succeeded' | 'failed') {
    setBusy(outcome); setErr(null);
    try { const r = await post<{ redirectUrl: string }>(`/payments/mock/sessions/${ref}/complete`, { outcome }); window.location.assign(r.redirectUrl); }
    catch (e) { setErr(e); setBusy(null); }
  }
  const p = data.payment;
  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 16 }}>
      <div className="panel" style={{ width: 'min(480px, 100%)', background: '#fff', boxShadow: '0 30px 80px -40px rgba(0,0,0,.35)' }}>
        <div className="panel-pad stack gap-24">
          <div className="row between"><img src="/brand/ccs-logo-light.png" alt="Canada Casting Studio" style={{ height: 72 }} /><span className="status warn">Test mode</span></div>
          <div className="stack gap-4"><span className="muted">{p.description}</span><span className="display-m num">{moneyExact(p.totalCents, p.currency)} <span className="small muted">{p.currency}</span></span></div>
          <div className="callout info"><Icon name="info" size={18} /><span>This is the development payment simulator. In production this step is the secure hosted checkout of the configured provider (Stripe or Moneris). No card details are entered here.</span></div>
          <ErrorNote error={err} />
          <button className="btn btn-dark btn-block" onClick={() => complete('succeeded')} disabled={!!busy}>{busy === 'succeeded' ? <Spinner size={16} /> : 'Approve test payment'}</button>
          <button className="btn btn-outline btn-block" onClick={() => complete('failed')} disabled={!!busy}>{busy === 'failed' ? <Spinner size={16} /> : 'Simulate a declined card'}</button>
          <a className="btn btn-ghost btn-sm" href={data.session.cancelUrl} style={{ alignSelf: 'center' }}>Cancel and return</a>
        </div>
      </div>
      <p className="xsmall muted" style={{ marginTop: 16 }}>Canada Casting Studio Inc. · Payment reference {ref.slice(-10)}</p>
    </div>
  );
}
