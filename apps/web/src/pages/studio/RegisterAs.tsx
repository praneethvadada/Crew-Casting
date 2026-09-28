import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { PageLoading, Status } from '../../components/ui';
import { money } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';
import { useMyRegistrations, useProfile, useRoles } from '../../lib/queries';
import { ProfileGate } from './ProfileGate';

/** "Register as" — choose a casting role. Only reachable after the Master Profile is complete. */
export default function RegisterAs() {
  useDocumentTitle('Register as');
  const profile = useProfile();
  const roles = useRoles();
  const regs = useMyRegistrations();
  if (profile.isLoading || roles.isLoading || regs.isLoading) return <PageLoading />;
  const p = profile.data!.profile;
  if (!p.completedAt) return <ProfileGate completion={p.completion} />;
  const byRole = new Map((regs.data?.registrations ?? []).map((r) => [r.roleId, r]));
  return (
    <div className="container">
      <div className="page-head">
        <div className="stack">
          <span className="eyebrow">Register as</span>
          <h1 className="display-l">Which role would you like <em>to be seen for?</em></h1>
          <p className="lede">Choose a casting category. You’ll see its requirements before you begin, and your Master Profile is reused automatically — you won’t enter your details again.</p>
        </div>
      </div>
      <div className="credits" style={{ marginBottom: 80 }}>
        {roles.data!.roles.map((r, k) => {
          const reg = byRole.get(r.id);
          const registered = reg && reg.status !== 'cancelled';
          return (
            <Link to={registered ? `/studio/registrations/${reg!.id}` : `/studio/register/${r.slug}`} className="credit" key={r.id}>
              <span className="idx">{String(k + 1).padStart(2, '0')}</span>
              <div className="credit-body">
                <h2 className="display-m">{r.name}</h2>
                <p>{r.tagline}</p>
                {r.requirements.length > 0 && <p className="muted xsmall">Requires: {r.requirements.join(' · ')}</p>}
              </div>
              <div className="credit-meta">
                {registered ? <Status status={reg!.status} /> : <><span className="price">{money(r.quote.totalCents, r.currency)} <span className="cur">{r.currency}</span></span><span className="muted">{r.validityLabel} registration</span></>}
              </div>
              <span className="credit-go" aria-hidden><Icon name="arrow" size={22} /></span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
