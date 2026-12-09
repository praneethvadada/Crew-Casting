import { RoleCard } from '../../components/RoleCard';
import { PageLoading } from '../../components/ui';
import { useDocumentTitle } from '../../lib/hooks';
import { useMyRegistrations, useProfile, useRoles } from '../../lib/queries';
import { ProfileGate } from './ProfileGate';
import { useMonetization } from '../../lib/monetization';

/** "Register as" — choose a casting role. Only reachable after the Master Profile is complete. */
export default function RegisterAs() {
  useDocumentTitle('Register as');
  const profile = useProfile();
  const roles = useRoles();
  const regs = useMyRegistrations();
  const { on: paid } = useMonetization();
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
      <div className="role-grid" style={{ marginBottom: 80 }}>
        {roles.data!.roles.map((r) => {
          const reg = byRole.get(r.id);
          const registered = reg && reg.status !== 'cancelled' ? reg : null;
          return <RoleCard key={r.id} role={r} showPrice={paid} priceCents={r.quote.totalCents} to={registered ? `/studio/registrations/${registered.id}` : `/studio/register/${r.slug}`} registered={registered} />;
        })}
      </div>
    </div>
  );
}
