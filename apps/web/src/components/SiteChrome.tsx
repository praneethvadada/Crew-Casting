import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { isStaff, useAuth } from '../lib/auth';
import { Lockup, Logo } from './Brand';
import { Icon } from './Icon';

export function SiteHeader({ overlay = false }: { overlay?: boolean }) {
  const { user } = useAuth();
  const [solid, setSolid] = useState(!overlay);
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    if (!overlay) return;
    const on = () => setSolid(window.scrollY > 40);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [overlay]);
  const home = user ? (isStaff(user) ? '/admin' : '/studio') : null;
  return (
    <>
      <header className={`site-header ${solid ? 'solid' : ''}`}>
        <div className="container inner">
          <Lockup height={48} />
          <nav className="site-nav" aria-label="Main">
            <NavLink to="/casting-roles" className="nav">Casting Roles</NavLink>
            <a href="/#process" className="nav">How It Works</a>
            <a href="/#call-sheet" className="nav">Casting Calls</a>
            {home ? (
              <Link to={home} className="btn btn-dark btn-sm hide-nav">{isStaff(user) ? 'Operations' : 'My Studio'}</Link>
            ) : (
              <>
                <NavLink to="/login" className="nav">Sign In</NavLink>
                <Link to="/signup" className="btn btn-gold btn-sm hide-nav">Create Profile</Link>
              </>
            )}
            <button className="btn btn-ghost btn-icon menu-toggle" onClick={() => setOpen(true)} aria-label="Open menu"><Icon name="menu" /></button>
          </nav>
        </div>
      </header>
      {open && (
        <div className="mobile-menu" role="dialog" aria-modal="true">
          <div className="row between">
            <Lockup height={38} />
            <button className="btn btn-ghost btn-icon" onClick={() => setOpen(false)} aria-label="Close menu"><Icon name="close" /></button>
          </div>
          <nav>
            <Link to="/casting-roles">Casting roles</Link>
            <a href="/#process" onClick={() => setOpen(false)}>How it works</a>
            <a href="/#call-sheet" onClick={() => setOpen(false)}>Casting calls</a>
            {home ? <Link to={home}>{isStaff(user) ? 'Operations' : 'My studio'}</Link> : <Link to="/login">Sign in</Link>}
          </nav>
          {!user && <Link to="/signup" className="btn btn-gold btn-block" style={{ marginTop: 'auto' }}>Create your casting profile</Link>}
        </div>
      )}
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="top">
          <div className="brand-col stack gap-24">
            <Logo height={150} />
            <p className="statement">Casting for Canadian film, television and commercial production.</p>
          </div>
          <div>
            <h4>Talent</h4>
            <ul>
              <li><Link to="/signup">Create a profile</Link></li>
              <li><Link to="/casting-roles">Casting categories</Link></li>
              <li><Link to="/login">Sign in</Link></li>
            </ul>
          </div>
          <div>
            <h4>Productions</h4>
            <ul>
              <li><a href="mailto:casting@canadacastingstudio.com">Post a casting call</a></li>
              <li><a href="mailto:casting@canadacastingstudio.com">Search talent</a></li>
              <li><Link to="/admin/login">Casting team sign in</Link></li>
            </ul>
          </div>
          <div>
            <h4>Company</h4>
            <ul>
              <li><Link to="/legal/terms">Terms of Service</Link></li>
              <li><Link to="/legal/privacy">Privacy Policy</Link></li>
              <li><a href="mailto:support@canadacastingstudio.com">Support</a></li>
            </ul>
          </div>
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
  const overlay = loc.pathname === '/';
  useEffect(() => { if (!loc.hash) window.scrollTo(0, 0); }, [loc.pathname, loc.hash]);
  return (
    <div className="grain">
      <SiteHeader overlay={overlay} />
      <main style={{ paddingTop: overlay ? 0 : 'var(--header-h)' }}><Outlet /></main>
      <SiteFooter />
    </div>
  );
}
