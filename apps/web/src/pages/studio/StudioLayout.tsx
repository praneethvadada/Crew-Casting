import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { Lockup } from '../../components/Brand';
import { Icon } from '../../components/Icon';
import { useAuth } from '../../lib/auth';
import { initials } from '../../lib/format';
import { useAsset, useNotifications, useProfile, useThreads } from '../../lib/queries';
import { useMonetization } from '../../lib/monetization';

const NAV = [
  { to: '/studio', label: 'Home', icon: 'home', end: true },
  { to: '/studio/profile', label: 'My profile', short: 'Profile', icon: 'user' },
  { to: '/studio/roles', label: 'My casting roles', short: 'Roles', icon: 'layers', needsProfile: true },
  { to: '/studio/messages', label: 'Messages', icon: 'mail' },
];

export default function StudioLayout() {
  const { on: paid } = useMonetization();
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const profile = useProfile();
  const head = useAsset(profile.data?.profile.headshotAssetId);
  const notes = useNotifications();
  const threads = useThreads();
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => setMenu(false), [loc.pathname]);
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);
  const name = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim();
  const unreadMsgs = threads.data?.unread ?? 0;
  const unreadNotes = notes.data?.unread ?? 0;
  const avatar = head.data?.asset.variants?.thumb;
  const profileDone = (profile.data?.profile.completion ?? 0) >= 100 && !!profile.data?.profile.completedAt;

  return (
    <div>
      <header className="studio-header">
        <div className="container inner">
          <Lockup to="/studio" height={44} />
          <nav className="studio-nav" aria-label="Studio">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={n.needsProfile && !profileDone ? 'locked' : undefined} title={n.needsProfile && !profileDone ? 'Available after your Master Profile is complete' : undefined}>
                {n.label}{n.needsProfile && !profileDone && <Icon name="lock" size={14} />}
                {n.to.endsWith('messages') && unreadMsgs > 0 && <span className="badge-dot">{unreadMsgs}</span>}
              </NavLink>
            ))}
          </nav>
          <div className="row gap-8" ref={menuRef} style={{ position: 'relative' }}>
            <Link to="/studio/notifications" className="btn btn-ghost btn-icon" aria-label={`Notifications${unreadNotes ? ` (${unreadNotes} unread)` : ''}`} style={{ position: 'relative' }}>
              <Icon name="bell" size={22} />{unreadNotes > 0 && <span className="badge-dot" style={{ position: 'absolute', top: 0, right: -4 }}>{unreadNotes}</span>}
            </Link>
            <button onClick={() => setMenu(!menu)} style={{ background: 'none', border: 0, padding: 0 }} aria-haspopup="menu" aria-expanded={menu} aria-label="Account menu">
              <span className="avatar">{avatar ? <img src={avatar} alt="" /> : initials(name)}</span>
            </button>
            {menu && (
              <div className="menu-pop" role="menu">
                <div style={{ padding: '12px 14px' }}><div className="title">{name}</div><div className="muted xsmall">{user?.email}</div></div>
                <hr />
                <Link to="/studio/casting-profile" role="menuitem"><Icon name="eye" size={18} /> Preview my casting profile</Link>
                <Link to="/studio/media" role="menuitem"><Icon name="image" size={18} /> My media</Link>
                {paid && <Link to="/studio/payments" role="menuitem"><Icon name="receipt" size={18} /> Payments & receipts</Link>}
                <Link to="/studio/settings" role="menuitem"><Icon name="settings" size={18} /> Settings & privacy</Link>
                <hr />
                <button role="menuitem" onClick={async () => { await logout(); qc.clear(); nav('/'); }}><Icon name="logout" size={18} /> Sign out</button>
              </div>
            )}
          </div>
        </div>
      </header>
      {user && !user.emailVerified && !loc.pathname.endsWith('verify-email') && (
        <div className="banner" role="status">
          <span className="row gap-12"><Icon name="mail" size={20} /> Please verify your email address — it’s required before {paid ? 'any payment' : 'a registration can be activated'}.</span>
          <Link to="/studio/verify-email" className="btn btn-dark btn-xs">Verify email</Link>
        </div>
      )}
      <main className="studio-main"><Outlet /></main>
      <nav className="tabbar" aria-label="Studio">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end}>
            <Icon name={n.icon} size={24} />{n.short ?? n.label}
            {n.to.endsWith('messages') && unreadMsgs > 0 && <span className="badge-dot">{unreadMsgs}</span>}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
