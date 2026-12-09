import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { PageLoading } from '../../components/ui';
import { useDocumentTitle } from '../../lib/hooks';
import { useMyRegistrations, useProfile, useRoles } from '../../lib/queries';
import { ProfileGate } from './ProfileGate';
import { RegPass } from './RegPass';
import { useMonetization } from '../../lib/monetization';

/** My Casting Roles — every registration listed separately, then the roles not yet registered. */
export default function Registrations() {
  const { on: paid } = useMonetization();
  useDocumentTitle('My casting roles');
  const profile = useProfile();
  const roles = useRoles();
  const regs = useMyRegistrations();
  if (roles.isLoading || regs.isLoading || profile.isLoading) return <PageLoading />;
  if (!profile.data!.profile.completedAt) return <ProfileGate completion={profile.data!.profile.completion} />;
  const byRole = new Map((regs.data?.registrations ?? []).map((r) => [r.roleId, r]));
  const all = roles.data?.roles ?? [];
  const mine = all.filter((r) => byRole.has(r.id) && byRole.get(r.id)!.status !== 'cancelled');
  const rest = all.filter((r) => !mine.includes(r));
  return (
    <div className="container">
      <div className="page-head">
        <div className="stack">
          <span className="eyebrow">My casting roles</span>
          <h1 className="display-l">One profile. <span className="italic accent">Every role.</span></h1>
          <p className="lede">Each role is its own registration — with its own information, media{paid ? ', payment' : ''} and expiry date. Your Master Profile is shared across all of them.</p>
        </div>
        <Link to="/studio/register" className="btn btn-primary"><Icon name="plus" size={18} /> Register for another role</Link>
      </div>
      {mine.length > 0 && (
        <section style={{ marginBottom: 64 }}>
          <div className="block-head"><h2 className="display-s">Registered</h2><span className="muted">{mine.length} of {all.length} roles</span></div>
          <div className="passes-list">{mine.map((r) => <RegPass key={r.id} role={r} reg={byRole.get(r.id)} />)}</div>
        </section>
      )}
      <section style={{ paddingBottom: 40 }}>
        <div className="block-head"><h2 className="display-s">{mine.length ? 'Not registered' : 'Available roles'}</h2></div>
        <div className="passes-list">{rest.map((r) => <RegPass key={r.id} role={r} />)}</div>
      </section>
    </div>
  );
}
