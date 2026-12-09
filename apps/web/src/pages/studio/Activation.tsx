import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { Spinner } from '../../components/ui';
import { get } from '../../lib/api';
import { date } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';
import type { Registration } from '../../lib/queries';
import { useMonetization } from '../../lib/monetization';

/**
 * After payment. Never trusts the redirect: it polls the payment (verified by
 * the Payment Service with the provider) and the registration status.
 */
export default function Activation() {
  const { on: paid } = useMonetization();
  const { id } = useParams();
  const [params] = useSearchParams();
  const paymentId = params.get('payment');
  const qc = useQueryClient();
  const [tries, setTries] = useState(0);
  const reg = useQuery({
    queryKey: ['registration', id, 'activation'],
    queryFn: async () => {
      if (paymentId) await get(`/payments/me/payments/${paymentId}`).catch(() => undefined);
      return get<{ registration: Registration }>(`/hiring/me/registrations/${id}`);
    },
    refetchInterval: (q) => (['active', 'expiring_soon', 'under_verification'].includes(q.state.data?.registration.status ?? '') || tries > 40 ? false : 1500),
  });
  useEffect(() => { if (reg.dataUpdatedAt) setTries((t) => t + 1); }, [reg.dataUpdatedAt]);
  const r = reg.data?.registration;
  const live = r && ['active', 'expiring_soon'].includes(r.status);
  const review = r?.status === 'under_verification';
  useDocumentTitle(live ? `${r!.role.name} active` : paid ? 'Confirming payment' : 'Confirming registration');
  useEffect(() => { if (live || review) { qc.invalidateQueries({ queryKey: ['my-registrations'] }); qc.invalidateQueries({ queryKey: ['notifications'] }); } }, [live, review, qc]);

  return (
    <section className="activation">
      <div className="frame">
        {!r || (!live && !review) ? (
          tries > 40
            ? <><h1 className="display-m">Still confirming your {paid ? 'payment' : 'registration'}</h1><p className="lede">This is taking longer than usual. We’ll notify you the moment your registration is active.</p><Link to="/studio" className="btn btn-outline">Go to my studio</Link></>
            : <><Spinner size={34} /><h1 className="display-s">Confirming your {paid ? 'payment' : 'registration'}…</h1><p className="muted">This usually takes a few seconds.</p></>
        ) : (
          <>
            <span className="seal"><Icon name="check" size={48} stroke={2.4} /></span>
            <span className="status ok" style={{ fontSize: 18, animation: 'riseIn .8s var(--ease) .9s both' }}>{paid ? 'Payment successful · ' : ''}{review ? 'In review' : 'Registration active'}</span>
            <h1 className="role-title">{r.role.name}</h1>
            <div className="rule" />
            <p className="lede" style={{ textAlign: 'center', animation: 'riseIn 1s var(--ease) 1.5s both' }}>
              {review
                ? 'Our casting team is reviewing your registration. We’ll notify you as soon as it’s active.'
                : <>Your {r.role.name} registration is active. Casting professionals can now find you for {r.role.name.toLowerCase()} roles until <strong style={{ color: 'var(--ink)' }}>{date(r.expiresAt)}</strong>.</>}
            </p>
            <div className="row gap-12 wrap" style={{ justifyContent: 'center', animation: 'riseIn 1s var(--ease) 1.8s both' }}>
              <Link to="/studio" className="btn btn-primary">Go to my studio <Icon name="arrow" size={18} /></Link>
              <Link to="/studio/register" className="btn btn-outline">Register for another role</Link>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
