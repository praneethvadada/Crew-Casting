import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { Logo } from '../../components/Brand';
import { Icon } from '../../components/Icon';
import { isAdminUser, useAuth } from '../../lib/auth';
import { initials } from '../../lib/format';
import { useCastingRoles } from '../../lib/features';
import { useMonetization } from '../../lib/monetization';

/** Pages that only exist while casting roles are switched on (Admin → Settings). */
const ROLE_PAGES = ['/admin/roles', '/admin/registrations', '/admin/payments'];

const GROUPS: { label: string; items: { to: string; label: string; icon: string; end?: boolean; adminOnly?: boolean }[] }[] = [
  { label: 'Overview', items: [{ to: '/admin', label: 'Dashboard', icon: 'grid', end: true, adminOnly: true }] },
  { label: 'People', items: [
    { to: '/admin/users', label: 'Users', icon: 'users', adminOnly: true },
    { to: '/admin/talent', label: 'Talent search', icon: 'search' },
    { to: '/admin/messages', label: 'Messages', icon: 'mail' },
    { to: '/admin/notifications', label: 'Notifications', icon: 'bell', adminOnly: true },
  ] },
  { label: 'Casting setup', items: [
    { to: '/admin/roles', label: 'Casting roles', icon: 'layers', adminOnly: true },
    { to: '/admin/categories', label: 'Talent categories', icon: 'user', adminOnly: true },
    { to: '/admin/forms', label: 'Form builder', icon: 'edit', adminOnly: true },
    { to: '/admin/imagery', label: 'Imagery & rights', icon: 'image', adminOnly: true },
  ] },
  { label: 'Operations', items: [
    { to: '/admin/registrations', label: 'Registrations', icon: 'flag', adminOnly: true },
    { to: '/admin/payments', label: 'Payments', icon: 'card', adminOnly: true },
    { to: '/admin/media', label: 'Media review', icon: 'image', adminOnly: true },
  ] },
  { label: 'Governance', items: [
    { to: '/admin/compliance', label: 'Privacy & legal', icon: 'shield', adminOnly: true },
    { to: '/admin/audit', label: 'Audit log', icon: 'history', adminOnly: true },
    { to: '/admin/settings', label: 'Settings', icon: 'settings', adminOnly: true },
  ] },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const { on: paid } = useMonetization();
  const { on: rolesOn } = useCastingRoles();
  const admin = isAdminUser(user);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => { if (!admin && (loc.pathname === '/admin' || loc.pathname === '/admin/')) nav('/admin/talent', { replace: true }); }, [admin, loc.pathname, nav]);
  const name = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim();
  return (
    <div className="admin">
      <aside className={`admin-side ${open ? 'open' : ''}`}>
        <div className="brand"><Link to="/admin"><Logo height={96} /></Link><span className="muted xsmall">Casting operations</span></div>
        <nav aria-label="Operations">
          {GROUPS.map((g) => {
            const items = g.items.filter((i) => (admin || !i.adminOnly) && (paid || i.to !== '/admin/payments') && (rolesOn || !ROLE_PAGES.includes(i.to)));
            if (!items.length) return null;
            return (
              <div key={g.label}>
                <div className="group">{g.label}</div>
                {items.map((i) => <NavLink key={i.to} to={i.to} end={i.end}><Icon name={i.icon} size={19} />{i.label}</NavLink>)}
              </div>
            );
          })}
        </nav>
      </aside>
      <div className="admin-main">
        <div className="admin-top">
          <button className="btn btn-ghost btn-icon" onClick={() => setOpen(!open)} aria-label="Menu"><Icon name="menu" size={22} /></button>
          <div className="row gap-16" style={{ marginLeft: 'auto' }}>
            <Link to="/" className="btn btn-ghost btn-sm" target="_blank" aria-label="View website"><Icon name="external" size={16} /> <span className="hide-mobile">View website</span></Link>
            <span className="person"><span className="avatar">{initials(name)}</span><span className="hide-mobile"><strong>{name}</strong><span>{user?.role === 'super_admin' ? 'Super administrator' : user?.role === 'admin' ? 'Administrator' : 'Casting professional'}</span></span></span>
            <button className="btn btn-ghost btn-sm" aria-label="Sign out" onClick={async () => { await logout(); qc.clear(); nav('/admin/login'); }}><Icon name="logout" size={16} /> <span className="hide-mobile">Sign out</span></button>
          </div>
        </div>
        <div className="admin-body"><Outlet /></div>
      </div>
      {open && <div className="drawer-backdrop" style={{ zIndex: 79 }} onClick={() => setOpen(false)} />}
    </div>
  );
}
