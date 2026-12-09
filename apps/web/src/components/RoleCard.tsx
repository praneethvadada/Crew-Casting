import { Link } from 'react-router';
import { money, validity } from '../lib/format';
import { Icon, IconTile } from './Icon';
import { Status } from './ui';

export interface RoleCardData {
  slug: string; icon?: string; name: string; tagline: string; currency: string; feeCents: number; validityValue: number; validityUnit: string;
  requiresVerification?: boolean; myRegistration?: { status: string } | null;
}

/**
 * One casting role as a rounded card: icon, name, tagline and validity. Prices only
 * appear while monetization is on (`showPrice`). `to` defaults to the public role page.
 */
export function RoleCard({ role, showPrice, priceCents, to, registered }: { role: RoleCardData; showPrice?: boolean; priceCents?: number; to?: string; registered?: { status: string } | null }) {
  const cents = priceCents ?? role.feeCents;
  const reg = registered ?? role.myRegistration;
  return (
    <Link to={to ?? `/casting-roles/${role.slug}`} className="role-card">
      <IconTile name={role.icon ?? 'mask'} />
      <div className="stack gap-4">
        <h3 className="name">{role.name}</h3>
        <p className="tagline">{role.tagline}</p>
      </div>
      <div className="meta">
        {reg && reg.status !== 'cancelled' ? <Status status={reg.status} /> : (
          <>
            {showPrice && <strong>{cents ? `${money(cents, role.currency)} ${role.currency}` : 'No fee'}</strong>}
            <span>{validity(role.validityValue, role.validityUnit)}</span>
            {role.requiresVerification && <span>Reviewed by casting</span>}
          </>
        )}
        <span className="go" aria-hidden><Icon name="arrow" size={20} /></span>
      </div>
    </Link>
  );
}
