import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Icon, IconTile } from '../../components/Icon';
import { RoleCard, type RoleCardData } from '../../components/RoleCard';
import { get } from '../../lib/api';
import { useDocumentTitle, useReveal } from '../../lib/hooks';
import { useCastingRoles } from '../../lib/features';
import { useMonetization } from '../../lib/monetization';

const useRoles = (enabled: boolean) => useQuery({ queryKey: ['roles'], enabled, queryFn: () => get<{ roles: RoleCardData[] }>('/hiring/roles') });

/** What a talent's studio contains: shown as an example on the home page. */
const PREVIEW_TILES = [
  { icon: 'idBadge', title: 'Master profile', text: 'Your details, written once' },
  { icon: 'image', title: 'Photos and videos', text: 'Your media library' },
  { icon: 'layers', title: 'Casting roles', text: 'One registration per role', roles: true },
  { icon: 'layers', title: 'Categories', text: 'Tell casting what you do', roles: false },
  { icon: 'eye', title: 'Casting profile', text: 'See what casting sees' },
  { icon: 'mail', title: 'Messages', text: 'Contact through the studio' },
  { icon: 'shield', title: 'Privacy controls', text: 'Consents and your data' },
];

function Hero() {
  const { on: rolesOn } = useCastingRoles();
  const roles = useRoles(rolesOn).data?.roles;
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="container hero-grid">
        <div className="hero-copy">
          <span className="badge">Casting for Canadian film and television</span>
          <h1 id="hero-title" className="hero-title">Where Canadian productions <em>find their cast.</em></h1>
          <p className="lede">
            {rolesOn
              ? 'Build one professional casting profile, register for the roles you perform, and be considered by the teams casting film, television and commercial work across Canada.'
              : 'Build one professional casting profile, choose the kinds of work you do, and be found by the teams casting film, television and commercial work across Canada.'}
          </p>
          <div className="hero-ctas">
            <Link to="/signup" className="btn btn-primary">Create your casting profile <Icon name="arrow" size={18} /></Link>
            {rolesOn ? <Link to="/casting-roles" className="btn btn-outline">Explore casting roles</Link> : <a href="#process" className="btn btn-outline">How it works</a>}
          </div>
          <ul className="hero-facts">
            {rolesOn && <li><IconTile name="layers" size="sm" />{roles ? `${roles.length} casting categories` : 'Casting categories'}</li>}
            <li><IconTile name="eye" size="sm" />Seen by directors and producers</li>
            <li><IconTile name="lock" size="sm" />Private by default</li>
          </ul>
        </div>
        <div className="studio-preview" aria-hidden="true">
          <div className="head">
            <span className="icon-tile lg"><Icon name="user" size={30} /></span>
            <div>
              <h2>Your studio</h2>
              <p>Professional talent dashboard</p>
            </div>
          </div>
          <div className="tile-grid">
            {PREVIEW_TILES.filter((t) => t.roles === undefined || t.roles === rolesOn).map((t) => (
              <div className="tile" key={t.title}>
                <IconTile name={t.icon} size="sm" />
                <h3>{t.title}</h3>
                <p>{t.text}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Studio() {
  const { on: rolesOn } = useCastingRoles();
  const ref = useReveal<HTMLDivElement>();
  return (
    <section className="section" ref={ref}>
      <div className="container">
        <div className="section-head reveal">
          <span className="eyebrow">The studio</span>
          <h2 className="display-l">We connect performers with the people casting Canadian screen work.</h2>
          <p className="lede">{rolesOn ? 'Through one verified profile, registered role by role, and seen only by casting.' : 'Through one verified profile, searchable by category, and seen only by casting.'}</p>
        </div>
        <div className="audiences">
          <div className="reveal">
            <IconTile name="user" />
            <h3>For talent</h3>
            <p>{rolesOn ? 'Your Master Profile holds who you are, your experience and your portfolio. Each casting role you register for adds only what that role needs.' : 'Your Master Profile holds who you are, the categories you work in, your experience and your portfolio.'}</p>
            <Link to="/signup" className="link">Start your profile</Link>
          </div>
          <div className="reveal" style={{ animationDelay: '.1s' }}>
            <IconTile name="clapper" />
            <h3>For productions</h3>
            <p>{rolesOn ? 'Directors and producers browse the profiles of talent with an active registration, by role, location and playing age.' : 'Directors and producers search the profiles of talent by category, location and playing age.'} When they want to meet someone, our casting team makes the contact — personal details are never shared.</p>
            <a href="mailto:casting@canadacastingstudio.com" className="link">Talk to our casting team</a>
          </div>
        </div>
      </div>
    </section>
  );
}

function RolesIndex() {
  const { on: paid } = useMonetization();
  const ref = useReveal<HTMLDivElement>();
  const roles = useRoles(true).data?.roles;
  return (
    <section className="section alt" id="roles" ref={ref}>
      <div className="container">
        <div className="section-head row-head reveal">
          <div className="stack gap-12" style={{ maxWidth: 640 }}>
            <span className="eyebrow">Casting roles</span>
            <h2 className="display-l">Register for the roles you perform.</h2>
            <p className="lede">Each category is its own registration, with its own requirements{paid ? ', fee' : ''} and validity period — all set by our casting team.</p>
          </div>
          <Link to="/casting-roles" className="btn btn-outline">Every role and its requirements</Link>
        </div>
        <div className="role-grid">
          {!roles && Array.from({ length: 8 }).map((_, k) => <div key={k} className="skeleton" style={{ height: 200 }} />)}
          {roles?.map((r, k) => (
            <div key={r.slug} className="reveal" style={{ animationDelay: `${Math.min(k, 7) * 50}ms`, display: 'flex' }}>
              <RoleCard role={r} showPrice={paid} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Process() {
  const { on: paid } = useMonetization();
  const { on: rolesOn } = useCastingRoles();
  const ref = useReveal<HTMLDivElement>();
  const steps = rolesOn ? [
    ['Create your account', 'Sign up and confirm your email address.'],
    ['Complete your Master Profile', 'Personal details, experience, skills, photographs and documents — saved as you go.'],
    ['Register as a casting role', paid ? 'Choose a role, add its requirements and media, review everything, then pay its registration fee.' : 'Choose a role, add its requirements and media, review everything, then activate it.'],
    ['Be seen by productions', 'Directors and producers browse active profiles. If they are interested, our casting team contacts you.'],
  ] : [
    ['Create your account', 'Sign up and confirm your email address.'],
    ['Complete your Master Profile', 'Personal details, the categories you work in, experience, skills, photographs and videos — saved as you go.'],
    ['Be found by productions', 'Directors and producers search by category, location and playing age. If they are interested, our casting team contacts you.'],
  ];
  return (
    <section className="section" id="process" ref={ref}>
      <div className="container">
        <div className="section-head reveal">
          <span className="eyebrow">How it works</span>
          <h2 className="display-l">{rolesOn ? <>Your profile first. <em>Then the roles.</em></> : <>One profile. <em>Found by category.</em></>}</h2>
        </div>
        <ol className="steps-grid">
          {steps.map(([t, d], k) => (
            <li key={t} className="step-card reveal" style={{ animationDelay: `${k * 70}ms` }}>
              <span className="n">{k + 1}</span>
              <h3>{t}</h3>
              <p>{d}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Privacy() {
  const ref = useReveal<HTMLDivElement>();
  return (
    <section className="section alt" ref={ref}>
      <div className="container privacy-grid">
        <div className="section-head reveal" style={{ marginBottom: 0 }}>
          <span className="eyebrow">Privacy by design</span>
          <h2 className="display-m">Seen by the people casting — and no one else.</h2>
        </div>
        <div className="privacy-cards">
          {[
            ['lock', 'Private by default', 'Your email, phone and address are never shown to casting. Conversations go through Canada Casting Studio.'],
            ['shield', 'Documents kept sealed', 'Identity documents are stored separately, seen only by our verification team, and every access is recorded.'],
            ['eye', 'You stay in control', 'Preview exactly what casting sees, and request a copy or deletion of your data at any time.'],
          ].map(([icon, t, d], k) => (
            <div key={t} className="reveal" style={{ animationDelay: `${k * 90}ms` }}>
              <IconTile name={icon} />
              <h3>{t}</h3>
              <p>{d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Closing() {
  const { on: rolesOn } = useCastingRoles();
  const ref = useReveal<HTMLDivElement>();
  return (
    <section className="section" ref={ref}>
      <div className="container">
        <div className="cta-card reveal">
          <div>
            <h2 className="display-l">Step into the frame.</h2>
            <p>Create your casting profile today and be ready when the right role comes along.</p>
          </div>
          <div className="btns">
            <Link to="/signup" className="btn btn-light">Create your casting profile</Link>
            {rolesOn && <Link to="/casting-roles" className="btn btn-light-outline">View casting roles</Link>}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Landing() {
  useDocumentTitle('');
  const { on: rolesOn } = useCastingRoles();
  return (
    <>
      <Hero />
      <Studio />
      {rolesOn && <RolesIndex />}
      <Process />
      <Privacy />
      <Closing />
    </>
  );
}
