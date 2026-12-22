import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Icon, IconTile } from '../../components/Icon';
import { PageLoading, Photo, Status, useToast } from '../../components/ui';
import { get } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { date, daysUntil, moneyExact, relative } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';
import { useAsset, useMyRegistrations, useNotifications, useProfile, useRoles, useTalentCategories, useThreads } from '../../lib/queries';
import { RegPass } from './RegPass';
import { MemberRoles } from './MemberRoles';
import { useCastingRoles } from '../../lib/features';
import { useMonetization } from '../../lib/monetization';

/** Before the Master Profile is complete, the studio is an onboarding journey. */
function Onboarding({ completion, steps, firstName, emailVerified }: { completion: number; steps: string[]; firstName: string; emailVerified: boolean }) {
  const { on: paid } = useMonetization();
  const { on: rolesOn } = useCastingRoles();
  const started = completion > 0;
  return (
    <div className="container onboard">
      <div className="stack gap-24">
        <span className="eyebrow">Welcome{firstName ? `, ${firstName}` : ''}</span>
        <h1 className="display-l">{started ? <>Let’s finish your <em>Master Profile.</em></> : <>First, build your <em>Master Profile.</em></>}</h1>
        <p className="lede">Your Master Profile holds everything that belongs to you — your details, the categories you work in, photographs, videos, experience and documents. {rolesOn ? 'Once it’s complete, you can register for casting roles.' : 'Once it’s complete, casting professionals can find you by category.'}</p>
        <ol className="journey">
          <li className="done"><span className="n"><Icon name="check" size={18} stroke={2.4} /></span><div><strong>Account created</strong><p>{emailVerified ? 'Email verified' : paid ? 'Verify your email before payment' : 'Verify your email before activation'}</p></div>{!emailVerified && <Link to="/studio/verify-email" className="link">Verify</Link>}</li>
          <li className="current"><span className="n">2</span><div><strong>Master Profile</strong><p>{completion}% complete · {steps.join(', ')}</p></div><span className="num" style={{ fontWeight: 700 }}>{completion}%</span></li>
          {rolesOn ? (
            <>
              <li className="locked"><span className="n"><Icon name="lock" size={16} /></span><div><strong>Register for casting roles</strong><p>Choose Principal Actor, Dancer, Fighter and more</p></div></li>
              <li className="locked"><span className="n"><Icon name="lock" size={16} /></span><div><strong>{paid ? 'Role requirements and payment' : 'Role requirements'}</strong><p>Each role has its own information, media{paid ? ', fee' : ''} and validity</p></div></li>
              <li className="locked"><span className="n"><Icon name="lock" size={16} /></span><div><strong>Active and visible to casting</strong><p>Your profile appears for the roles you registered</p></div></li>
            </>
          ) : (
            <li className="locked"><span className="n"><Icon name="lock" size={16} /></span><div><strong>Visible to casting</strong><p>Casting professionals find you by category, location and playing age</p></div></li>
          )}
        </ol>
        <div className="row gap-12 wrap">
          <Link to="/studio/profile" className="btn btn-primary">{started ? 'Continue my Master Profile' : 'Start my Master Profile'} <Icon name="arrow" size={18} /></Link>
          {rolesOn && <Link to="/casting-roles" className="btn btn-ghost">Browse casting roles</Link>}
        </div>
      </div>
      <aside className="onboard-aside hide-mobile" aria-label="Master Profile progress">
        <span className="eyebrow plain">Your Master Profile</span>
        <div className="big num">{completion}<span>%</span></div>
        <p className="muted">complete — saved automatically as you go, so you can leave and continue at any time.</p>
        {steps.length > 0 && (
          <ol className="onboard-steps">{steps.map((t, k) => <li key={t}><span className="n num">{String(k + 1).padStart(2, '0')}</span>{t}</li>)}</ol>
        )}
      </aside>
    </div>
  );
}

export default function Dashboard() {
  useDocumentTitle('Your studio');
  const { user } = useAuth();
  const profile = useProfile();
  const roles = useRoles();
  const regs = useMyRegistrations();
  const notes = useNotifications();
  const threads = useThreads();
  const p = profile.data?.profile;
  const done = !!p && p.completion >= 100 && !!p.completedAt;
  const { on: monetized } = useMonetization();
  const { on: rolesOn } = useCastingRoles();
  const cats = useTalentCategories();
  const pays = useQuery({ queryKey: ['payments'], enabled: done && monetized, queryFn: () => get<{ items: any[] }>('/payments/me/payments') });
  const head = useAsset(p?.headshotAssetId);
  const toast = useToast();
  if (profile.isLoading || !p) return <PageLoading />;
  if (!done) return <Onboarding completion={p.completion} steps={profile.data?.form?.steps.filter((s) => s.enabled).map((s) => s.title) ?? []} firstName={p.firstName || user?.firstName || ''} emailVerified={!!user?.emailVerified} />;

  const regByRole = new Map((regs.data?.registrations ?? []).map((r) => [r.roleId, r]));
  const allRoles = roles.data?.roles ?? [];
  const mine = allRoles.filter((r) => regByRole.has(r.id) && regByRole.get(r.id)!.status !== 'cancelled');
  const others = allRoles.filter((r) => !mine.includes(r));
  const active = (regs.data?.registrations ?? []).filter((r) => ['active', 'expiring_soon'].includes(r.status));
  const expiring = !rolesOn ? [] : (regs.data?.registrations ?? []).filter((r) => r.status === 'expiring_soon' || r.status === 'expired');
  const name = p.displayName || `${p.firstName} ${p.lastName}`.trim();
  const headUrl = head.data?.asset.variants?.medium ?? head.data?.asset.url;
  const unread = threads.data?.unread ?? 0;
  const first = `${p.firstName} ${p.lastName}`.trim();
  const place = [p.city, p.province, p.country].filter(Boolean).join(', ');
  const myCategories = (p.talentCategories ?? []).map((slug) => cats.data?.categories.find((c) => c.slug === slug)?.label ?? slug);
  const tiles: { to?: string; icon: string; title: string; soon?: boolean }[] = [
    { to: '/studio/media?show=image', icon: 'image', title: 'My Images' },
    { to: '/studio/media?show=reel', icon: 'reel', title: 'My Reels' },
    { to: '/studio/media?show=video', icon: 'video', title: 'My Videos' },
    { to: '/studio/media', icon: 'folder', title: 'My Portfolio' },
    { to: '/studio/profile', icon: 'idBadge', title: 'Master Profile' },
    ...(rolesOn ? [{ to: '/studio/roles', icon: 'layers', title: 'My Casting Roles' }] : []),
    { to: '/studio/casting-profile', icon: 'eye', title: 'Casting Profile' },
    { to: '/studio/messages', icon: 'mail', title: unread ? `Messages (${unread})` : 'Messages' },
    { to: '/studio/settings', icon: 'settings', title: 'Settings and Privacy' },
    ...(monetized ? [{ to: '/studio/payments', icon: 'receipt', title: 'Payments and Receipts' }] : []),
    { icon: 'award', title: 'My Credits', soon: true },
    { icon: 'briefcase', title: 'My Jobs', soon: true },
    { icon: 'calendar', title: 'Auditions', soon: true },
    { icon: 'users', title: 'My Network', soon: true },
  ];

  return (
    <>
      <div className="container home-top">
        <section className="hero-banner" aria-label="Welcome">
          <h1>Where Talent Meets Opportunity.</h1>
          <p>Discover. Connect. Create.</p>
          <div className="row gap-12 wrap">
            {rolesOn ? <Link to="/studio/register" className="btn btn-light">Find casting roles</Link> : <Link to="/studio/media" className="btn btn-light">Add photos and videos</Link>}
            <Link to="/studio/profile" className="btn btn-soft">My Master Profile</Link>
          </div>
        </section>

        <section className="profile-card" aria-label="My profile">
          <div className="pic">
            {headUrl ? <Photo className="headshot" src={headUrl} alt={name} priority /> : <Link to="/studio/profile" className="headshot empty">Add your picture</Link>}
            <Link to="/studio/profile" className="btn btn-soft btn-sm"><Icon name="upload" size={16} /> Change picture</Link>
          </div>
          <div className="info">
            <div className="facts-grid">
              <div><div className="label-sm">Name (official)</div><div className="val-lg">{first || name}</div></div>
              <div><div className="label-sm">Credit name (official)</div><div className="val-lg">{p.displayName || <Link to="/studio/profile" className="link" style={{ fontSize: 18 }}>Add it in your Master Profile</Link>}</div></div>
              <div><div className="label-sm">City, state, country</div><div className="val-md">{place || <Link to="/studio/profile" className="link">Add it in your Master Profile</Link>}</div></div>
              <div><div className="label-sm">Joined</div><div className="val-md row gap-8 wrap">{p.memberNo ? <>Member no. {p.memberNo}</> : 'Member'} <span className="tag-soft">{date(p.createdAt, 'medium')}</span></div></div>
            </div>
            <MemberRoles profile={p} />
            <div className="row gap-12 wrap">
              <span className="badge"><Icon name="check" size={14} stroke={2.6} /> Master profile completed</span>
              {rolesOn
                ? <span className="muted small">{active.length} active casting role{active.length === 1 ? '' : 's'}</span>
                : myCategories.length > 0
                  ? <span className="row gap-8 wrap" aria-label="My categories">{myCategories.map((c) => <span className="tag-soft" key={c}>{c}</span>)}</span>
                  : <Link to="/studio/profile" className="link small">Choose your categories</Link>}
              <Link to="/studio/profile" className="btn btn-outline btn-sm"><Icon name="edit" size={16} /> Edit Master Profile</Link>
            </div>
          </div>
        </section>
      </div>

      <div className="container">
        {expiring.map((r) => (
          <div className={`callout ${r.status === 'expired' ? 'danger' : ''}`} key={r.id} style={{ marginTop: 28 }}>
            <Icon name="clock" />
            <div className="row between wrap gap-16 grow">
              <span><strong>{r.role.name}</strong> {r.status === 'expired' ? `expired on ${date(r.expiresAt)}.` : `expires in ${daysUntil(r.expiresAt)} days (${date(r.expiresAt)}).`} Renew to stay visible — your profile and media are kept.</span>
              <Link to={`/studio/registrations/${r.id}/payment?renew=1`} className="btn btn-dark btn-sm">Renew</Link>
            </div>
          </div>
        ))}

        <section className="dash-tiles">
          <div className="block-head"><h2>My Professional Profile</h2><span className="muted small">Manage your entertainment career</span></div>
          <div className="tile-grid c3">
            {tiles.filter((t) => !t.soon).map((t) => (
              <Link key={t.title} to={t.to!} className="tile"><Icon name={t.icon} size={32} /><h3>{t.title}</h3></Link>
            ))}
          </div>
          <div className="block-head" style={{ marginTop: 26 }}><h2 style={{ fontSize: 20 }}>Coming soon</h2></div>
          <div className="tile-grid">
            {tiles.filter((t) => t.soon).map((t) => (
              <div key={t.title} className="tile soon" aria-disabled="true"><Icon name={t.icon} size={32} /><h3>{t.title}</h3><span className="tag-soft">Soon</span></div>
            ))}
          </div>
        </section>

        <section className="job-search" id="search" aria-label="Search for auditions and jobs">
          <div className="row gap-12 wrap"><h2>Find auditions and jobs</h2><span className="tag-soft">Preview</span></div>
          <form className="row gap-12 wrap" onSubmit={(e) => { e.preventDefault(); toast('Searching auditions and jobs is coming soon. Casting teams contact you through Messages for now.'); }}>
            <label className="bigsearch"><Icon name="search" size={22} /><input type="search" placeholder="Search for online auditions/jobs" aria-label="Search for online auditions or jobs" /></label>
            <button className="btn btn-primary btn-lg" type="submit">Search</button>
          </form>
        </section>

        <div className="dash-grid">
          <div className="stack gap-40">
            {rolesOn && (
              <section>
                <div className="block-head"><h2>My casting roles</h2><Link to="/studio/roles" className="link">Manage roles</Link></div>
                <div className="passes-list">
                  {mine.map((role) => <RegPass key={role.id} role={role} reg={regByRole.get(role.id)} />)}
                  {others.slice(0, mine.length ? 2 : 3).map((role) => <RegPass key={role.id} role={role} />)}
                </div>
                <Link to="/studio/register" className="btn btn-primary" style={{ marginTop: 22 }}><Icon name="plus" size={18} /> Register for {mine.length ? 'another' : 'a casting'} role</Link>
              </section>
            )}

            <section>
              <div className="block-head"><h2>How productions find you</h2><Link to="/studio/casting-profile" className="link">Preview my casting profile</Link></div>
              <div className="how-found">
                <p className="lede" style={{ color: 'var(--ink)' }}>
                  {!rolesOn
                    ? (myCategories.length > 0
                      ? <>Directors and producers search for talent by category, location and playing age. You appear in searches for <strong>{myCategories.join(', ')}</strong>.</>
                      : <>Directors and producers search for talent by category, location and playing age. <Link to="/studio/profile" className="link">Choose your categories</Link> in your Master Profile so casting can find you.</>)
                    : active.length
                      ? <>Directors and producers browse the casting profiles of talent with an active registration. Yours is visible for <strong>{active.map((r) => r.role.name).join(', ')}</strong>.</>
                      : <>Directors and producers browse the casting profiles of talent with an active registration. Register for a casting role to become visible.</>}
                </p>
                <p className="muted">If a production is interested, our casting team contacts you through Messages. You never need to apply — keep your profile, photographs and videos current.</p>
              </div>
            </section>
          </div>

          <div className="stack gap-40">
            <section>
              <div className="block-head"><h2>Messages</h2><Link to="/studio/messages" className="link">Inbox</Link></div>
              <div className="list-card">
                {(threads.data?.items ?? []).slice(0, 4).map((t) => (
                  <Link to={`/studio/messages/${t.id}`} key={t.id}>
                    {t.unread > 0 ? <span className="unread" /> : <Icon name="mail" size={18} />}
                    <div className="stack gap-4 grow"><strong>{t.subject}</strong><span className="muted xsmall" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.lastMessage?.body}</span></div>
                    <span className="muted xsmall">{relative(t.lastMessageAt)}</span>
                  </Link>
                ))}
                {threads.data?.items.length === 0 && <div className="item muted">No messages yet. Casting inquiries and audition details will appear here.</div>}
              </div>
            </section>
            <section>
              <div className="block-head"><h2>Notifications</h2><Link to="/studio/notifications" className="link">View all</Link></div>
              <div className="list-card">
                {(notes.data?.items ?? []).slice(0, 4).map((n) => (
                  <Link to={n.link ?? '/studio/notifications'} key={n.id}>
                    {!n.readAt ? <span className="unread" /> : <Icon name="bell" size={18} />}
                    <div className="stack gap-4 grow"><strong>{n.title}</strong><span className="muted xsmall">{n.body}</span></div>
                  </Link>
                ))}
                {notes.data?.items.length === 0 && <div className="item muted">You’re all caught up.</div>}
              </div>
            </section>
            {monetized && (
            <section>
              <div className="block-head"><h2>Payments</h2><Link to="/studio/payments" className="link">History</Link></div>
              <div className="list-card">
                {(pays.data?.items ?? []).slice(0, 3).map((x) => (
                  <Link to={x.receiptNumber ? `/studio/payments/${x.id}/receipt` : '/studio/payments'} key={x.id}>
                    <Icon name="receipt" size={18} />
                    <div className="stack gap-4 grow"><strong>{x.description}</strong><span className="muted xsmall">{date(x.createdAt, 'medium')}</span></div>
                    <div className="stack gap-4" style={{ alignItems: 'flex-end' }}><span className="num" style={{ fontWeight: 700 }}>{moneyExact(x.totalCents, x.currency)}</span><Status status={x.status} /></div>
                  </Link>
                ))}
                {pays.data?.items.length === 0 && <div className="item muted">No payments yet.</div>}
              </div>
            </section>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
