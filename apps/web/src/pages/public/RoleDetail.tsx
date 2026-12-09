import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { Icon, IconTile } from '../../components/Icon';
import { PageLoading, Status } from '../../components/ui';
import { get } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { date, money, moneyExact, validity } from '../../lib/format';
import { useDocumentTitle, useReveal } from '../../lib/hooks';
import { useMonetization } from '../../lib/monetization';

export default function RoleDetail() {
  const { on: paid } = useMonetization();
  const { slug } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const ref = useReveal<HTMLDivElement>();
  const { data, isLoading, error } = useQuery({ queryKey: ['role', slug, !!user], queryFn: () => get<{ role: any; formOutline: string[]; myRegistration: any }>(`/hiring/roles/${slug}`) });
  useDocumentTitle(data?.role.name ?? 'Casting role');
  if (isLoading) return <PageLoading />;
  if (error || !data) return <div className="container" style={{ padding: '120px var(--gutter)' }}><h1 className="display-m">This casting role is not available.</h1><Link className="link" to="/casting-roles">View all casting roles</Link></div>;
  const { role, formOutline, myRegistration } = data;
  const register = () => nav(user ? `/studio/register/${role.slug}` : `/signup?next=${encodeURIComponent(`/studio/register/${role.slug}`)}`);
  return (
    <div ref={ref}>
      <section className="container role-head">
        <Link to="/casting-roles" className="back"><Icon name="arrowLeft" size={18} /> All casting roles</Link>
        <div className="title-row">
          <IconTile name={role.icon ?? 'mask'} size="lg" />
          <div className="stack gap-8">
            <span className="eyebrow">Casting role</span>
            <h1 className="display-xl">{role.name}</h1>
          </div>
        </div>
        <p className="lede">{role.tagline}</p>
      </section>
      <section className="container role-body">
        <div className="stack gap-40">
          <div className="stack gap-12 reveal">
            <h2 className="display-s">About this role</h2>
            <p className="lede" style={{ color: 'var(--ink)' }}>{role.description}</p>
          </div>
          <div className="stack gap-16 reveal">
            <h2 className="display-s">How you register</h2>
            <ol className="shotlist">
              <li><span className="n">1</span><div><strong>Your Master Profile</strong><p>Completed once, before any role, and reused for every category.</p></div></li>
              <li><span className="n">2</span><div><strong>{role.name} requirements</strong><p>{formOutline.join(' · ')}</p></div></li>
              <li><span className="n">3</span><div><strong>{paid ? 'Review and pay' : 'Review and activate'}</strong><p>{paid ? `${money(role.quote.totalCents, role.currency)} ${role.currency} for a` : 'A'}{' '}{validity(role.validityValue, role.validityUnit).toLowerCase()} registration{role.requiresVerification ? ', reviewed by our casting team before activation' : ''}.</p></div></li>
            </ol>
          </div>
          {role.requirements?.length > 0 && (
            <div className="stack gap-16 reveal">
              <h2 className="display-s">You will be asked for</h2>
              <ul className="ruled-list">{role.requirements.map((r: string) => <li key={r}>{r}</li>)}</ul>
            </div>
          )}
        </div>
        <aside className="ticket reveal">
          <span className="eyebrow">Registration</span>
          <div className="display-s">{role.name}</div>
          <div className="ticket-rows">
            <div><span>Validity</span><strong>{validity(role.validityValue, role.validityUnit)}</strong></div>
            {paid && <>
              <div><span>Registration fee</span><strong>{moneyExact(role.quote.subtotalCents, role.currency)}</strong></div>
              {role.quote.discountCents > 0 && <div><span>Discount</span><strong>−{moneyExact(role.quote.discountCents, role.currency)}</strong></div>}
              {role.quote.taxCents > 0 && <div><span>{role.taxLabel ?? 'Tax'}</span><strong>{moneyExact(role.quote.taxCents, role.currency)}</strong></div>}
              <div className="total"><span>Total</span><strong>{money(role.quote.totalCents, role.currency)} <small>{role.currency}</small></strong></div>
            </>}
          </div>
          {role.requiresVerification && <p className="muted row gap-8"><Icon name="shield" size={18} /> Reviewed by our casting team before activation.</p>}
          {myRegistration && myRegistration.status !== 'cancelled' ? (
            <div className="stack gap-12">
              <div className="row between"><span className="muted">Your registration</span><Status status={myRegistration.status} /></div>
              {myRegistration.expiresAt && <span className="muted">Valid until {date(myRegistration.expiresAt)}</span>}
              <Link className="btn btn-primary btn-block" to={`/studio/registrations/${myRegistration.id}`}>Open my registration</Link>
            </div>
          ) : (
            <button className="btn btn-primary btn-block" onClick={register}>Register as {role.name} <Icon name="arrow" size={18} /></button>
          )}
          <p className="xsmall muted" style={{ textAlign: 'center' }}>{paid ? 'You pay only after completing' : 'Your registration activates after you complete'} the {role.name.toLowerCase()} requirements.</p>
        </aside>
      </section>
    </div>
  );
}
