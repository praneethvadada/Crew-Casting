import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { Status } from '../../components/ui';
import { get } from '../../lib/api';
import { money, validity } from '../../lib/format';
import { useDocumentTitle, useReveal } from '../../lib/hooks';

export default function Roles() {
  useDocumentTitle('Casting categories');
  const ref = useReveal<HTMLDivElement>();
  const { data, isLoading } = useQuery({ queryKey: ['roles'], queryFn: () => get<{ roles: any[] }>('/hiring/roles') });
  return (
    <div ref={ref}>
      <section className="container page-intro">
        <span className="eyebrow reveal">Casting categories</span>
        <h1 className="display-xl reveal">Every role <em>has a place.</em></h1>
        <div className="page-intro-aside reveal">
          <p className="lede">Each category is a separate registration with its own requirements, fee and validity. You complete your Master Profile first, then register for every category you perform.</p>
          <Link to="/signup" className="link">Create your casting profile</Link>
        </div>
      </section>
      <section className="container" style={{ paddingBottom: 'clamp(88px, 10vw, 140px)' }}>
        <div className="credits">
          {isLoading && <div className="skeleton" style={{ height: 400, marginTop: 20 }} />}
          {data?.roles.map((r, k) => (
            <Link to={`/casting-roles/${r.slug}`} className="credit reveal" key={r.id} style={{ animationDelay: `${Math.min(k, 6) * 60}ms` }}>
              <span className="idx num">{String(k + 1).padStart(2, '0')}</span>
              <div className="credit-body">
                <div className="row gap-16 wrap"><h2 className="display-m">{r.name}</h2>{r.myRegistration && <Status status={r.myRegistration.status} />}</div>
                <p>{r.tagline}</p>
              </div>
              <div className="credit-meta">
                <span className="price">{r.feeCents ? <>{money(r.feeCents, r.currency)} <span className="cur">{r.currency}</span></> : 'No fee'}</span>
                <span className="muted">{validity(r.validityValue, r.validityUnit)} registration{r.requiresVerification ? ' · reviewed by casting' : ''}</span>
              </div>
              <span className="credit-go" aria-hidden><Icon name="arrow" size={22} /></span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
