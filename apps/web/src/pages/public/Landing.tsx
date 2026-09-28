import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { SitePhoto } from '../../components/Editorial';
import { Icon } from '../../components/Icon';
import { get } from '../../lib/api';
import { date, money, validity } from '../../lib/format';
import { useDocumentTitle, useReveal } from '../../lib/hooks';

interface Role { id: string; slug: string; name: string; tagline: string; currency: string; feeCents: number; validityValue: number; validityUnit: string }
interface Call { id: string; title: string; production: string; roleName: string | null; locationCity: string | null; locationProvince: string | null; deadline: string | null }

const useRoles = () => useQuery({ queryKey: ['roles'], queryFn: () => get<{ roles: Role[] }>('/hiring/roles') });
const useCalls = () => useQuery({ queryKey: ['featured-opps'], queryFn: () => get<{ items: Call[] }>('/hiring/opportunities/featured') });

function Hero() {
  const roles = useRoles().data?.roles;
  const calls = useCalls().data?.items;
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="container hero-grid">
        <div className="hero-copy">
          <span className="eyebrow" style={{ animation: 'riseIn .9s var(--ease) .05s both' }}>Canada Casting Studio Inc.</span>
          <h1 id="hero-title" className="hero-title">
            <span className="line" style={{ animationDelay: '.15s' }}>Where Canadian</span>
            <span className="line" style={{ animationDelay: '.3s' }}>productions</span>
            <span className="line" style={{ animationDelay: '.45s' }}><em>find their cast.</em></span>
          </h1>
          <p className="lede" style={{ animation: 'riseIn 1s var(--ease) .7s both' }}>
            Build one professional casting profile, register for the roles you perform, and be considered by the teams casting film, television and commercial work across Canada.
          </p>
          <div className="hero-ctas" style={{ animation: 'riseIn 1s var(--ease) .85s both' }}>
            <Link to="/signup" className="btn btn-gold">Create your casting profile <Icon name="arrow" size={18} /></Link>
            <Link to="/casting-roles" className="btn btn-outline">Explore casting roles</Link>
          </div>
          <dl className="hero-facts" style={{ animation: 'riseIn 1s var(--ease) 1s both' }}>
            <div><dt>Casting categories</dt><dd>{roles ? roles.length : '—'}</dd></div>
            <div><dt>Productions casting now</dt><dd>{calls ? calls.length : '—'}</dd></div>
            <div><dt>Your details</dt><dd className="word">Private by default</dd></div>
          </dl>
        </div>
        <SitePhoto slot="home.hero" width={1300} className="hero-photo" priority />
      </div>
    </section>
  );
}

function Studio() {
  const ref = useReveal<HTMLDivElement>();
  return (
    <section className="section statement-section" ref={ref}>
      <div className="container statement-grid">
        <span className="eyebrow reveal">The studio</span>
        <div className="stack gap-48">
          <p className="statement reveal">
            We connect performers with the people casting Canadian screen work — through one verified profile, registered role by role, and seen only by casting.
          </p>
          <div className="audiences">
            <div className="reveal">
              <h3>For talent</h3>
              <p>Your Master Profile holds who you are, your experience and your portfolio. Each casting role you register for adds only what that role needs.</p>
              <Link to="/signup" className="link">Start your profile</Link>
            </div>
            <div className="reveal" style={{ animationDelay: '.12s' }}>
              <h3>For productions</h3>
              <p>Casting professionals search active registrations by role, location and playing age, and reach talent through the studio — never through personal contact details.</p>
              <a href="mailto:casting@canadacastingstudio.com" className="link">Talk to our casting team</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function RolesIndex() {
  const ref = useReveal<HTMLDivElement>();
  const roles = useRoles().data?.roles;
  return (
    <section className="section alt" id="roles" ref={ref}>
      <div className="container index-grid">
        <div className="index-head">
          <span className="eyebrow reveal">Casting categories</span>
          <h2 className="display-l reveal">Register for the roles you perform.</h2>
          <p className="lede reveal">Each category is its own registration, with its own requirements, fee and validity period — all set by our casting team.</p>
          <Link to="/casting-roles" className="link reveal">Every category and its requirements</Link>
        </div>
        <ol className="role-index">
          {!roles && Array.from({ length: 6 }).map((_, k) => <li key={k} className="skeleton" style={{ height: 88, marginBottom: 8 }} />)}
          {roles?.map((r, k) => (
            <li key={r.id} className="reveal" style={{ animationDelay: `${Math.min(k, 6) * 60}ms` }}>
              <Link to={`/casting-roles/${r.slug}`}>
                <span className="idx">{String(k + 1).padStart(2, '0')}</span>
                <span className="body"><span className="name">{r.name}</span><span className="tagline">{r.tagline}</span></span>
                <span className="terms"><strong>{r.feeCents ? `${money(r.feeCents, r.currency)} ${r.currency}` : 'No fee'}</strong><span>{validity(r.validityValue, r.validityUnit)}</span></span>
                <Icon name="arrow" size={20} />
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Process() {
  const ref = useReveal<HTMLDivElement>();
  const steps = [
    ['Create your account', 'Sign up and confirm your email address.'],
    ['Complete your Master Profile', 'Personal details, experience, skills, photographs and documents — saved as you go.'],
    ['Register as a casting role', 'Choose a role, add its requirements and media, review everything, then pay its registration fee.'],
    ['Be considered', 'Active registrations are visible to casting and open matching casting calls to you.'],
  ];
  return (
    <section className="section" id="process" ref={ref}>
      <div className="container">
        <div className="process-head">
          <span className="eyebrow reveal">How it works</span>
          <h2 className="display-l reveal">Your profile first.<br /><em>Then the roles.</em></h2>
        </div>
        <ol className="film-frame process reveal reveal-cut">
          {steps.map(([t, d], k) => (
            <li key={t}>
              <span className="n">Step {k + 1}</span>
              <h3>{t}</h3>
              <p>{d}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Production() {
  const ref = useReveal<HTMLDivElement>();
  return (
    <section className="section feature" ref={ref}>
      <div className="container feature-grid">
        <SitePhoto slot="home.feature" width={1800} className="feature-photo reveal reveal-focus" />
        <div className="feature-copy">
          <span className="eyebrow reveal">Privacy by design</span>
          <h2 className="display-m reveal">Seen by the people casting — and no one else.</h2>
          <dl className="terms-list">
            {[
              ['Private by default', 'Your email, phone and address are never shown to casting. Conversations go through Canada Casting Studio.'],
              ['Documents kept sealed', 'Identity documents are stored separately, seen only by our verification team, and every access is recorded.'],
              ['You stay in control', 'Preview exactly what casting sees, and request a copy or deletion of your data at any time.'],
            ].map(([t, d], k) => (
              <div key={t} className="reveal" style={{ animationDelay: `${k * 100}ms` }}><dt>{t}</dt><dd>{d}</dd></div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

function CallSheet() {
  const ref = useReveal<HTMLDivElement>();
  const { data } = useCalls();
  if (data && !data.items.length) return null;
  return (
    <section className="section alt" id="call-sheet" ref={ref}>
      <div className="container">
        <div className="callsheet-head">
          <div className="stack gap-16">
            <span className="eyebrow reveal">Casting calls</span>
            <h2 className="display-l reveal">Productions casting now.</h2>
          </div>
          <p className="lede reveal">Casting calls are matched to active registrations. Sign in to read the full requirements and submit your profile.</p>
        </div>
        <div className="callsheet" role="list">
          {(data?.items ?? []).map((o, k) => (
            <Link to="/login" role="listitem" className="slate reveal" key={o.id} style={{ animationDelay: `${k * 80}ms` }}>
              <span className="scene num">{String(k + 1).padStart(2, '0')}</span>
              <div><div className="prod">{o.production}</div><div className="ttl">{o.title}</div></div>
              <div className="col"><small>Looking for</small>{o.roleName ?? 'Open call'}</div>
              <div className="col"><small>Location</small>{[o.locationCity, o.locationProvince].filter(Boolean).join(', ') || 'Canada'}</div>
              <div className="col"><small>Submissions close</small>{o.deadline ? date(o.deadline, 'medium') : 'Open'}</div>
              <Icon name="arrow" size={20} />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function Closing() {
  const ref = useReveal<HTMLDivElement>();
  return (
    <section className="section closing" ref={ref}>
      <div className="container closing-grid">
        <div className="stack gap-32">
          <span className="eyebrow reveal">Your next scene</span>
          <h2 className="display-xl reveal">Step into<br /><em>the frame.</em></h2>
          <div className="row gap-16 wrap reveal">
            <Link to="/signup" className="btn btn-gold">Create your casting profile</Link>
            <Link to="/casting-roles" className="btn btn-outline">View casting categories</Link>
          </div>
        </div>
        <SitePhoto slot="home.closing" width={1400} className="closing-photo reveal reveal-focus" fallback={null} />
      </div>
    </section>
  );
}

export default function Landing() {
  useDocumentTitle('');
  return (
    <>
      <Hero />
      <Studio />
      <RolesIndex />
      <Process />
      <Production />
      <CallSheet />
      <Closing />
    </>
  );
}
