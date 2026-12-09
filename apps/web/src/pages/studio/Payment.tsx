import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Logo } from '../../components/Brand';
import { Icon } from '../../components/Icon';
import { ErrorNote, PageLoading, Spinner } from '../../components/ui';
import { ApiError, get, post } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { addDays, date, money, moneyExact } from './paymentUtil';
import { useDocumentTitle } from '../../lib/hooks';
import type { Registration } from '../../lib/queries';
import { useMonetization } from '../../lib/monetization';

export default function Payment() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { on: paid } = useMonetization();
  const { user } = useAuth();
  const { data, isLoading } = useQuery({ queryKey: ['registration', id], queryFn: () => get<{ registration: Registration }>(`/hiring/me/registrations/${id}`) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useDocumentTitle(paid ? 'Registration fee' : 'Activate registration');
  if (isLoading || !data) return <PageLoading />;
  const r = data.registration;
  const role = r.role;
  const renewal = ['active', 'expiring_soon', 'expired'].includes(r.status) || params.get('renew') === '1';
  const q = renewal ? role.renewalQuote : role.quote;
  const from = renewal && r.expiresAt && new Date(r.expiresAt) > new Date() ? new Date(r.expiresAt) : new Date();
  const until = addDays(from, role.validityValue, role.validityUnit);
  const free = !paid || q.totalCents === 0;
  const blockedReason = error instanceof ApiError ? (error.details?.reason as string | undefined) : undefined;

  async function pay() {
    setBusy(true); setError(null);
    try {
      if (free) { await post(`/hiring/me/registrations/${r.id}/activate-free`); window.location.assign(`/studio/registrations/${r.id}/activation`); return; }
      const res = await post<{ payment: { checkoutUrl: string } }>(`/hiring/me/registrations/${r.id}/checkout`);
      window.location.assign(res.payment.checkoutUrl);
    } catch (e) { setError(e); setBusy(false); }
  }

  return (
    <div className="container">
      <div className="checkout">
        <div className="stack gap-32">
          <div className="stack gap-12">
            <span className="eyebrow">{renewal ? 'Renew registration' : paid ? 'Payment' : 'Activation'}</span>
            <h1 className="display-l">{renewal ? <>Keep your place <span className="italic accent">in the frame.</span></> : <>One step from <span className="italic accent">the call sheet.</span></>}</h1>
            <p className="lede">{renewal
              ? `Renewing keeps your ${role.name} registration visible to casting professionals. Your profile, media and answers carry over unchanged.`
              : `${paid ? 'Once payment is confirmed' : 'Once you activate'}, your ${role.name} registration ${role.requiresVerification ? 'is reviewed by our casting team and then activated' : 'activates immediately'} and becomes visible to casting professionals searching for ${role.name.toLowerCase()} talent.`}</p>
          </div>
          {params.get('cancelled') && <div className="callout"><Icon name="info" /><span>Payment was not completed. No charge was made — you can try again whenever you’re ready.</span></div>}
          <ErrorNote error={error} />
          {blockedReason === 'profile_incomplete' && <Link to="/studio/profile" className="btn btn-outline" style={{ alignSelf: 'flex-start' }}>Complete master profile</Link>}
          {error instanceof ApiError && error.details?.reason === 'email_not_verified' && <Link to={`/studio/verify-email?next=/studio/registrations/${r.id}/payment`} className="btn btn-outline" style={{ alignSelf: 'flex-start' }}>Verify email</Link>}
          {paid && <div className="assurances">
            <span><Icon name="lock" size={20} /> Secure, encrypted checkout with our payment provider</span>
            <span><Icon name="shield" size={20} /> Your card details never touch our servers</span>
            <span><Icon name="receipt" size={20} /> A receipt is emailed to {user?.email}</span>
          </div>}
        </div>

        <div className="stub">
          <section>
            <div className="row between"><span className="eyebrow plain">Casting role registration</span><Logo height={54} /></div>
            <div className="display-m">{role.name}</div>
            <div className="ticket-rows">
              <div><span>Registration</span><strong>{role.validityLabel}</strong></div>
              <div><span>Valid</span><strong>{date(from)} – {date(until)}</strong></div>
            </div>
          </section>
          <div className="perf" />
          <section>
            {paid && (
            <div className="ticket-rows">
              <div><span>{renewal ? 'Renewal fee' : 'Registration fee'}</span><strong>{moneyExact(q.subtotalCents, role.currency)}</strong></div>
              {q.discountCents > 0 && <div><span>Discount</span><strong style={{ color: 'var(--ok)' }}>−{moneyExact(q.discountCents, role.currency)}</strong></div>}
              {q.taxCents > 0 && <div><span>{role.taxLabel ?? 'Tax'} ({(role.taxRateBps / 100).toFixed(role.taxRateBps % 100 ? 2 : 0)}%)</span><strong>{moneyExact(q.taxCents, role.currency)}</strong></div>}
              <div className="total"><span>Total due</span><strong>{money(q.totalCents, role.currency)} <small>{role.currency}</small></strong></div>
            </div>
            )}
            <button className="btn btn-primary btn-block" onClick={pay} disabled={busy}>{busy ? <Spinner size={16} /> : free ? 'Activate registration' : <>Continue to secure payment <Icon name="arrow" size={16} /></>}</button>
            <Link to={`/studio/registrations/${r.id}`} className="btn btn-ghost btn-sm" style={{ alignSelf: 'center' }}>Back to my registration</Link>
          </section>
        </div>
      </div>
    </div>
  );
}
