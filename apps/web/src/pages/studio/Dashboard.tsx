import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Viewfinder } from '../../components/Editorial';
import { Icon } from '../../components/Icon';
import { PageLoading, Photo, Ring, Status } from '../../components/ui';
import { get } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { date, daysUntil, moneyExact, relative } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';
import { useAsset, useMyRegistrations, useNotifications, useProfile, useRoles, useThreads } from '../../lib/queries';
import { RegPass } from './RegPass';

/** Before the Master Profile is complete, the studio is an onboarding journey. */
function Onboarding({ completion, steps, firstName, emailVerified }: { completion: number; steps: string[]; firstName: string; emailVerified: boolean }) {
  const started = completion > 0;
  return (
    <div className="container onboard">
      <div className="stack gap-24">
        <span className="eyebrow">Welcome{firstName ? `, ${firstName}` : ''}</span>
        <h1 className="display-l">{started ? <>Let’s finish your <em>Master Profile.</em></> : <>First, build your <em>Master Profile.</em></>}</h1>
        <p className="lede">Your Master Profile holds everything that belongs to you — your details, photographs, videos, experience and documents. Once it’s complete, you can register for casting roles.</p>
        <ol className="journey">
          <li className="done"><span className="n"><Icon name="check" size={18} stroke={2.4} /></span><div><strong>Account created</strong><p>{emailVerified ? 'Email verified' : 'Verify your email before payment'}</p></div>{!emailVerified && <Link to="/studio/verify-email" className="link">Verify</Link>}</li>
          <li className="current"><span className="n">2</span><div><strong>Master Profile</strong><p>{completion}% complete · {steps.join(', ')}</p></div><span className="num" style={{ fontWeight: 700 }}>{completion}%</span></li>
          <li className="locked"><span className="n"><Icon name="lock" size={16} /></span><div><strong>Register for casting roles</strong><p>Choose Principal Actor, Dancer, Fighter and more</p></div></li>
          <li className="locked"><span className="n"><Icon name="lock" size={16} /></span><div><strong>Role requirements and payment</strong><p>Each role has its own information, media, fee and validity</p></div></li>
          <li className="locked"><span className="n"><Icon name="lock" size={16} /></span><div><strong>Active and visible to casting</strong><p>Your profile appears for the roles you registered</p></div></li>
        </ol>
        <div className="row gap-12 wrap">
          <Link to="/studio/profile" className="btn btn-gold">{started ? 'Continue my Master Profile' : 'Start my Master Profile'} <Icon name="arrow" size={18} /></Link>
          <Link to="/casting-roles" className="btn btn-ghost">Browse casting roles</Link>
        </div>
      </div>
      <aside className="onboard-aside hide-mobile" aria-label="Master Profile progress">
        <Viewfinder />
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
  const opps = useQuery({ queryKey: ['opportunities'], enabled: done, queryFn: () => get<{ items: any[] }>('/hiring/opportunities') });
  const pays = useQuery({ queryKey: ['payments'], enabled: done, queryFn: () => get<{ items: any[] }>('/payments/me/payments') });
  const head = useAsset(p?.headshotAssetId);
  if (profile.isLoading || !p) return <PageLoading />;
  if (!done) return <Onboarding completion={p.completion} steps={profile.data?.form?.steps.filter((s) => s.enabled).map((s) => s.title) ?? []} firstName={p.firstName || user?.firstName || ''} emailVerified={!!user?.emailVerified} />;

  const regByRole = new Map((regs.data?.registrations ?? []).map((r) => [r.roleId, r]));
  const allRoles = roles.data?.roles ?? [];
  const mine = allRoles.filter((r) => regByRole.has(r.id) && regByRole.get(r.id)!.status !== 'cancelled');
  const others = allRoles.filter((r) => !mine.includes(r));
  const active = (regs.data?.registrations ?? []).filter((r) => ['active', 'expiring_soon'].includes(r.status));
  const expiring = (regs.data?.registrations ?? []).filter((r) => r.status === 'expiring_soon' || r.status === 'expired');
  const name = p.displayName || `${p.firstName} ${p.lastName}`.trim();
  const headUrl = head.data?.asset.variants?.medium ?? head.data?.asset.url;
  const eligible = (opps.data?.items ?? []).filter((o) => o.eligible);

  return (
    <>
      <section className="marquee">
        <div className="container inner">
          {headUrl ? <Photo className="headshot" src={headUrl} alt={name} priority /> : <Link to="/studio/profile" className="headshot empty">Add your headshot</Link>}
          <div className="stack">
            <span className="eyebrow">My profile</span>
            <h1 style={{ marginTop: 10 }}>{name}</h1>
            <div className="facts">
              {p.city && <span><Icon name="pin" size={18} />{p.city}{p.province ? `, ${p.province}` : ''}</span>}
              <span><Icon name="layers" size={18} />{active.length} active role{active.length === 1 ? '' : 's'}</span>
              {eligible.length > 0 && <span><Icon name="clapper" size={18} />{eligible.length} casting call{eligible.length === 1 ? '' : 's'} for you</span>}
            </div>
            <div className="row gap-12 wrap" style={{ marginTop: 22 }}>
              <Link to="/studio/profile" className="btn btn-outline btn-sm"><Icon name="edit" size={16} /> Edit profile</Link>
              <Link to="/studio/casting-profile" className="btn btn-ghost btn-sm"><Icon name="eye" size={16} /> Preview casting profile</Link>
            </div>
          </div>
          <div className="side">
            <Ring value={p.completion} size={104} stroke={5} label="Master profile completion" />
            <span className="caption">Master Profile<br /><span className="status ok" style={{ marginTop: 4 }}>Completed</span></span>
          </div>
        </div>
      </section>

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

        <div className="dash-grid">
          <div className="stack gap-48">
            <section>
              <div className="block-head"><h2>My casting roles</h2><Link to="/studio/roles" className="link">Manage roles</Link></div>
              <div className="passes-list">
                {mine.map((role) => <RegPass key={role.id} role={role} reg={regByRole.get(role.id)} />)}
                {others.slice(0, mine.length ? 2 : 3).map((role) => <RegPass key={role.id} role={role} />)}
              </div>
              <Link to="/studio/register" className="btn btn-gold" style={{ marginTop: 22 }}><Icon name="plus" size={18} /> Register for {mine.length ? 'another' : 'a casting'} role</Link>
            </section>

            <section>
              <div className="block-head"><h2>Casting calls</h2><Link to="/studio/opportunities" className="link">All casting calls</Link></div>
              <div className="opp-grid">
                {(opps.data?.items ?? []).slice(0, 2).map((o) => (
                  <Link to={`/studio/opportunities/${o.id}`} className="opp" key={o.id}>
                    <div className="body">
                      <span className="prod">{o.production}</span><span className="ttl">{o.title}</span>
                      {o.eligible && <span className="status ok match">Matches your roles</span>}
                      <div className="specs"><div><small>Location</small>{o.locationCity}</div><div><small>Submissions close</small>{date(o.deadline, 'medium')}</div></div>
                    </div>
                  </Link>
                ))}
                {opps.data && opps.data.items.length === 0 && <p className="muted">No open casting calls right now. We’ll notify you when one matches your roles.</p>}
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
          </div>
        </div>
      </div>
    </>
  );
}
