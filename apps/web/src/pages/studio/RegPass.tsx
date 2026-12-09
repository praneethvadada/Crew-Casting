import { Link } from 'react-router';
import { IconTile } from '../../components/Icon';
import { Status } from '../../components/ui';
import { date, daysUntil, money } from '../../lib/format';
import type { Registration, Role } from '../../lib/queries';
import { useMonetization } from '../../lib/monetization';

/** One casting role as a row: name, status, validity and the next action (typographic — no photo). */
export function RegPass({ reg, role }: { reg?: Registration; role: Role }) {
  const { on: paid } = useMonetization();
  if (!reg || reg.status === 'cancelled') {
    return (
      <Link to={`/studio/register/${role.slug}`} className="reg-pass unregistered">
        <IconTile name={role.icon} />
        <div className="body">
          <span className="name">{role.name}</span>
          <span className="meta">{paid && <span>{money(role.quote.totalCents, role.currency)} {role.currency}</span>}<span>{role.validityLabel} registration</span></span>
        </div>
        <div className="cta"><Status status="not_registered" /><span className="go">Register →</span></div>
      </Link>
    );
  }
  const active = ['active', 'expiring_soon'].includes(reg.status);
  const left = daysUntil(reg.expiresAt);
  const total = reg.startedAt && reg.expiresAt ? new Date(reg.expiresAt).getTime() - new Date(reg.startedAt).getTime() : 0;
  const pct = total && left != null ? Math.max(0, Math.min(100, ((left * 86_400_000) / total) * 100)) : 0;
  const cta = reg.status === 'draft' ? 'Continue registration' : ['form_completed', 'payment_pending'].includes(reg.status) ? (paid ? 'Complete payment' : 'Activate') : ['expiring_soon', 'expired'].includes(reg.status) ? 'Renew' : 'View';
  const href = ['form_completed', 'payment_pending'].includes(reg.status) ? `/studio/registrations/${reg.id}/payment` : `/studio/registrations/${reg.id}`;
  return (
    <Link to={href} className={`reg-pass ${active ? 'active' : ''} ${reg.status === 'expiring_soon' ? 'warn' : ''}`}>
      <IconTile name={role.icon} />
      <div className="body">
        <span className="name">{role.name}</span>
        <span className="meta">
          {(reg.validityLabel || role.validityLabel) && <span>{reg.validityLabel ?? role.validityLabel}</span>}
          {active && <span>Expires {date(reg.expiresAt)}</span>}
          {reg.status === 'expired' && <span>Expired {date(reg.expiresAt)}</span>}
          {reg.status === 'draft' && <span>{reg.completion}% of requirements provided</span>}
          {reg.status === 'under_verification' && <span>Being reviewed by our casting team</span>}
        </span>
        {active && <div className="expiry-bar" title={`${left} days remaining`}><span style={{ width: `${pct}%` }} /></div>}
      </div>
      <div className="cta"><Status status={reg.status} /><span className="go">{cta} →</span></div>
    </Link>
  );
}
