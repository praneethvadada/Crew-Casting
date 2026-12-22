import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { Lockup } from '../../components/Brand';
import { Icon } from '../../components/Icon';
import { useAuth } from '../../lib/auth';
import { initials } from '../../lib/format';
import { useAsset, useNotifications, useProfile, useThreads } from '../../lib/queries';
import { useCastingRoles } from '../../lib/features';
import { useMonetization } from '../../lib/monetization';

/** Top tab row (desktop): Home, Portfolio and the three upload shortcuts. */
const TABS = [
  { to: '/studio', label: 'Home', icon: 'home', end: true },
  { to: '/studio/media', label: 'Portfolio', icon: 'folder', end: true },
  { to: '/studio/media?add=image', label: 'Upload images', icon: 'image', add: 'image' },
  { to: '/studio/media?add=video', label: 'Upload videos', icon: 'video', add: 'video' },
  { to: '/studio/media?add=reel', label: 'Upload reels', icon: 'reel', add: 'reel' },
];
/** Bottom tab bar (phones). */
const NAV: { to: string; label: string; short?: string; icon: string; end?: boolean; needsProfile?: boolean; roles?: boolean }[] = [
  { to: '/studio', label: 'Home', icon: 'home', end: true },
  { to: '/studio/media', label: 'Portfolio', icon: 'folder', end: true },
  { to: '/studio/roles', label: 'My casting roles', short: 'Roles', icon: 'layers', needsProfile: true, roles: true },
  { to: '/studio/profile', label: 'Master Profile', short: 'Profile', icon: 'idBadge', roles: false },
  { to: '/studio/messages', label: 'Messages', icon: 'mail' },
];
/** Member menu items that are planned but not built yet. Writings is only listed so the client can decide on it. */
const SOON = [
  { label: 'Events', icon: 'calendar', tag: 'Soon' },
  { label: 'Post', icon: 'edit', tag: 'Soon' },
  { label: 'Note', icon: 'doc', tag: 'Soon' },
  { label: 'Group', icon: 'users', tag: 'Soon' },
  { label: 'Writings', icon: 'pen', tag: 'To be decided' },
];

export default function StudioLayout() {
  const { on: paid } = useMonetization();
  const { on: rolesOn } = useCastingRoles();
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const profile = useProfile();
  const head = useAsset(profile.data?.profile.headshotAssetId);
  const notes = useNotifications();
  const threads = useThreads();
  const [menu, setMenu] = useState(false);
  const [q, setQ] = useState('');
  const [params] = useSearchParams();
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
        <div className="container head-top">
          <Lockup to="/studio" height={62} />
          <form className="head-search" role="search" onSubmit={(e) => { e.preventDefault(); nav(`/studio/media${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`); }}>
            <Icon name="search" size={20} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your portfolio" aria-label="Search your portfolio" />
          </form>
          <div className="row gap-8" ref={menuRef} style={{ position: 'relative' }}>
            <Link to="/studio/notifications" className="icon-btn" aria-label={`Notifications${unreadNotes ? ` (${unreadNotes} unread)` : ''}`}>
              <Icon name="bell" size={22} />{unreadNotes > 0 && <span className="badge-dot" style={{ position: 'absolute', top: -4, right: -4 }}>{unreadNotes}</span>}
            </Link>
            <button className="m-btn" onClick={() => setMenu(!menu)} aria-haspopup="menu" aria-expanded={menu} aria-label="Member menu">
              {avatar ? <img src={avatar} alt="" /> : 'M'}
            </button>
            {menu && (
              <div className="menu-pop" role="menu">
                <div style={{ padding: '12px 14px' }}><div className="title">{name}</div><div className="muted xsmall">{user?.email}</div></div>
                <hr />
                <Link to="/studio/profile" role="menuitem"><Icon name="user" size={18} /> My Master Profile</Link>
                {rolesOn && <Link to="/studio/roles" role="menuitem"><Icon name="layers" size={18} /> My casting roles</Link>}
                <Link to="/studio/messages" role="menuitem"><Icon name="mail" size={18} /> Messages{unreadMsgs > 0 && <span className="badge-dot" style={{ marginLeft: 'auto' }}>{unreadMsgs}</span>}</Link>
                <Link to="/studio/casting-profile" role="menuitem"><Icon name="eye" size={18} /> Preview my casting profile</Link>
                {paid && <Link to="/studio/payments" role="menuitem"><Icon name="receipt" size={18} /> Payments & receipts</Link>}
                <Link to="/studio/settings" role="menuitem"><Icon name="settings" size={18} /> Settings & privacy</Link>
                <hr />
                <div className="menu-label">Coming to the member menu</div>
                {SOON.map((i) => (
                  <span key={i.label} className="soon-item" role="menuitem" aria-disabled="true"><Icon name={i.icon} size={18} /> {i.label}<span className="tag">{i.tag}</span></span>
                ))}
                <hr />
                <button role="menuitem" onClick={async () => { await logout(); qc.clear(); nav('/'); }}><Icon name="logout" size={18} /> Sign out</button>
              </div>
            )}
          </div>
        </div>
        <div className="container">
          <nav className="studio-tabs" aria-label="Studio">
            {TABS.map((t) => {
              const active = t.add ? loc.pathname === '/studio/media' && params.get('add') === t.add : t.to === '/studio/media' ? loc.pathname === '/studio/media' && !params.get('add') : loc.pathname === t.to;
              return <Link key={t.to} to={t.to} className={active ? 'active' : undefined} aria-current={active ? 'page' : undefined}><Icon name={t.icon} size={22} />{t.label}</Link>;
            })}
          </nav>
        </div>
      </header>
      {user && !user.emailVerified && !loc.pathname.endsWith('verify-email') && (
        <div className="banner" role="status">
          <span className="row gap-12"><Icon name="mail" size={20} /> Please verify your email address — {rolesOn ? <>it’s required before {paid ? 'any payment' : 'a registration can be activated'}.</> : <>so we can reach you and keep your account secure.</>}</span>
          <Link to="/studio/verify-email" className="btn btn-dark btn-xs">Verify email</Link>
        </div>
      )}
      <main className="studio-main"><Outlet /></main>
      <nav className="tabbar" aria-label="Studio">
        {NAV.filter((n) => n.roles === undefined || n.roles === rolesOn).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end}>
            <Icon name={n.icon} size={24} />{n.short ?? n.label}
            {n.to.endsWith('messages') && unreadMsgs > 0 && <span className="badge-dot">{unreadMsgs}</span>}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
