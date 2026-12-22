import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { isStaff, useAuth } from '../lib/auth';
import { useCastingRoles } from '../lib/features';
import { Lockup, Logo } from './Brand';
import { Icon } from './Icon';

export function SiteHeader() {
  const { user } = useAuth();
  const { on: rolesOn } = useCastingRoles();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  const home = user ? (isStaff(user) ? '/admin' : '/studio') : null;
  return (
    <>
      <header className="site-header">
        <div className="container inner">
          <Lockup height={60} />
          <nav className="site-nav" aria-label="Main">
            {rolesOn && <NavLink to="/casting-roles" className="nav">Casting roles</NavLink>}
            <a href="/#process" className="nav">How it works</a>
            {home ? (
              <Link to={home} className="btn btn-primary btn-sm hide-nav">{isStaff(user) ? 'Operations' : 'My studio'}</Link>
            ) : (
              <>
                <NavLink to="/login" className="nav">Sign in</NavLink>
                <Link to="/signup" className="btn btn-primary btn-sm hide-nav">Create profile</Link>
              </>
            )}
            <button className="btn btn-ghost btn-icon menu-toggle" onClick={() => setOpen(true)} aria-label="Open menu"><Icon name="menu" size={24} /></button>
          </nav>
        </div>
      </header>
      {open && (
        <div className="mobile-menu" role="dialog" aria-modal="true">
          <div className="row between">
            <Lockup height={38} />
            <button className="btn btn-ghost btn-icon" onClick={() => setOpen(false)} aria-label="Close menu"><Icon name="close" size={24} /></button>
          </div>
          <nav>
            {rolesOn && <Link to="/casting-roles">Casting roles <Icon name="chevron" size={20} /></Link>}
            <a href="/#process" onClick={() => setOpen(false)}>How it works <Icon name="chevron" size={20} /></a>
            {home ? <Link to={home}>{isStaff(user) ? 'Operations' : 'My studio'} <Icon name="chevron" size={20} /></Link> : <Link to="/login">Sign in <Icon name="chevron" size={20} /></Link>}
          </nav>
          {!user && <Link to="/signup" className="btn btn-primary btn-block" style={{ marginTop: 'auto' }}>Create your casting profile</Link>}
        </div>
      )}
    </>
  );
}

export function SiteFooter() {
  const { on: rolesOn } = useCastingRoles();
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="top">
          <div className="brand-col">
            <Link to="/" aria-label="Canada Casting Studio Inc. — home"><Logo height={88} /></Link>
            <p className="statement">Casting for Canadian film, television and commercial production.</p>
          </div>
          <nav className="footer-col" aria-label="Talent">
            <h4>Talent</h4>
            <ul>
              <li><Link to="/signup">Create a profile</Link></li>
              {rolesOn && <li><Link to="/casting-roles">Casting roles</Link></li>}
              <li><Link to="/login">Sign in</Link></li>
            </ul>
          </nav>
          <nav className="footer-col" aria-label="Productions">
            <h4>Productions</h4>
            <ul>
              <li><a href="mailto:casting@canadacastingstudio.com">Find talent for a production</a></li>
              <li><Link to="/admin/login">Casting team sign in</Link></li>
            </ul>
          </nav>
          <nav className="footer-col" aria-label="Company">
            <h4>Company</h4>
            <ul>
              <li><Link to="/legal/terms">Terms of service</Link></li>
              <li><Link to="/legal/privacy">Privacy policy</Link></li>
              <li><a href="mailto:support@canadacastingstudio.com">Support</a></li>
            </ul>
          </nav>
        </div>
        <div className="bottom">
          <span>© {new Date().getFullYear()} Canada Casting Studio Inc. All rights reserved.</span>
          <span>Cinema · Talent · Casting · Opportunity</span>
        </div>
      </div>
    </footer>
  );
}

export function PublicLayout() {
  const loc = useLocation();
  useEffect(() => { if (!loc.hash) window.scrollTo(0, 0); }, [loc.pathname, loc.hash]);
  return (
    <div>
      <SiteHeader />
      <main><Outlet /></main>
      <SiteFooter />
    </div>
  );
}
