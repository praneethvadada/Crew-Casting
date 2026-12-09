import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { RoleCard, type RoleCardData } from '../../components/RoleCard';
import { get } from '../../lib/api';
import { useDocumentTitle, useReveal } from '../../lib/hooks';
import { useMonetization } from '../../lib/monetization';

export default function Roles() {
  useDocumentTitle('Casting roles');
  const { on: paid } = useMonetization();
  const ref = useReveal<HTMLDivElement>();
  const { data, isLoading } = useQuery({ queryKey: ['roles'], queryFn: () => get<{ roles: RoleCardData[] }>('/hiring/roles') });
  return (
    <div ref={ref}>
      <section className="container page-intro">
        <span className="eyebrow reveal">Casting roles</span>
        <h1 className="display-xl reveal">Every role <em>has a place.</em></h1>
        <p className="lede reveal">Each category is a separate registration with its own requirements{paid ? ', fee' : ''} and validity. You complete your Master Profile first, then register for every category you perform.</p>
        <Link to="/signup" className="btn btn-primary reveal">Create your casting profile</Link>
      </section>
      <section className="container" style={{ paddingBottom: 'clamp(64px, 8vw, 112px)' }}>
        <div className="role-grid">
          {isLoading && Array.from({ length: 8 }).map((_, k) => <div key={k} className="skeleton" style={{ height: 200 }} />)}
          {data?.roles.map((r, k) => (
            <div key={r.slug} className="reveal" style={{ animationDelay: `${Math.min(k, 7) * 50}ms`, display: 'flex' }}>
              <RoleCard role={r} showPrice={paid} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
