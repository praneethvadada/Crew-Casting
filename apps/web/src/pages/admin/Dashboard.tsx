import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { PageLoading } from '../../components/ui';
import { get, post } from '../../lib/api';
import { money, relative } from '../../lib/format';
import { AdminPage, Card, Kpi } from './kit';
import { useCastingRoles } from '../../lib/features';
import { useMonetization } from '../../lib/monetization';

const describe = (a: any) => {
  const map: Record<string, string> = {
    'auth.signup': 'New account created', 'auth.login': 'Signed in', 'auth.login_failed': 'Failed sign-in attempt', 'auth.email_verified': 'Email verified',
    'admin.form_published': 'Published a form', 'admin.form_created': 'Created a form', 'admin.role_created': 'Created a role', 'admin.role_published': 'Published a role',
    'admin.role_pricing_changed': 'Changed role pricing', 'admin.role_updated': 'Updated a role', 'admin.registration_verified': 'Verified a registration',
    'admin.payment_refunded': 'Issued a refund', 'admin.user_updated': 'Changed an account',
    'admin.profile_viewed': 'Viewed a master profile', 'admin.user_viewed': 'Viewed a user',
    'admin.notes_viewed': 'Opened the notes of a user', 'admin.note_created': 'Added a note', 'admin.note_updated': 'Edited a note', 'admin.note_deleted': 'Deleted a note',
    'admin.registration_viewed': 'Viewed a registration', 'admin.restricted_document_viewed': 'Opened a restricted document', 'casting.profile_accessed': 'Opened a casting profile',
  };
  return map[a.action] ?? a.action.replace(/[._]/g, ' ');
};

export default function Dashboard() {
  const { on: paid } = useMonetization();
  const { on: rolesOn } = useCastingRoles();
  const cats = useQuery({ queryKey: ['a-categories'], enabled: !rolesOn, queryFn: () => get<{ categories: { slug: string; label: string }[] }>('/hiring/admin/talent-categories') });
  const auth = useQuery({ queryKey: ['a-auth-stats'], queryFn: () => get<any>('/auth/admin/stats') });
  const acct = useQuery({ queryKey: ['a-acct-stats'], queryFn: () => get<any>('/accounts/admin/stats') });
  const hiring = useQuery({ queryKey: ['a-hiring-stats'], queryFn: () => get<any>('/hiring/admin/stats') });
  const pay = useQuery({ queryKey: ['a-pay-stats'], queryFn: () => get<any>('/payments/admin/payments/stats') });
  const media = useQuery({ queryKey: ['a-media-stats'], queryFn: () => get<any>('/media/admin/stats') });
  const activity = useQuery({
    queryKey: ['a-activity'],
    queryFn: async () => {
      const [a, h, p] = await Promise.all([get<any>('/auth/admin/audit?pageSize=15'), get<any>('/hiring/admin/audit'), get<any>('/payments/admin/audit')]);
      const items = [...a.items, ...h.items.slice(0, 15), ...p.items.slice(0, 15)]
        .filter((x) => !['auth.login', 'admin.user_viewed', 'admin.registration_viewed', 'admin.payment_viewed', 'admin.profile_viewed', 'admin.notes_viewed'].includes(x.action))
        .sort((x, y) => +new Date(y.occurred_at) - +new Date(x.occurred_at)).slice(0, 12);
      const ids = [...new Set(items.map((x) => x.actor_id).filter(Boolean))];
      const { users } = ids.length ? await post<{ users: any[] }>('/auth/admin/users/lookup', { ids }) : { users: [] };
      const names = new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]));
      return items.map((x) => ({ ...x, actorName: names.get(x.actor_id) ?? 'System' }));
    },
  });
  if (!auth.data || !hiring.data || !acct.data || !pay.data) return <PageLoading />;
  const r = hiring.data.registrations as Record<string, number>;
  const activeRegs = (r.active ?? 0) + (r.expiring_soon ?? 0);
  const cad = (pay.data.totals as any[]).find((t) => t.currency === 'CAD');
  const pending = (pay.data.byStatus as any[]).find((s) => s.status === 'pending')?.n ?? 0;
  const failed = (pay.data.byStatus as any[]).find((s) => s.status === 'failed')?.n ?? 0;
  const processing = (media.data?.byCategory ?? []).reduce((n: number, c: any) => n + c.processing, 0);
  const mediaFailed = (media.data?.byCategory ?? []).reduce((n: number, c: any) => n + c.failed, 0);
  const revenueByRole = new Map((pay.data.byRole as any[]).map((x) => [x.role_id, x]));
  const maxActive = Math.max(1, ...(hiring.data.byRole as any[]).map((x) => x.active));
  const byCategory = (acct.data.byCategory ?? []) as { slug: string; n: number }[];
  const maxCat = Math.max(1, ...byCategory.map((b) => b.n));

  const attention = [
    { n: r.under_verification ?? 0, label: 'Registrations awaiting verification', to: '/admin/registrations?status=under_verification' },
    { n: hiring.data.threads.awaiting, label: 'Conversations awaiting a reply', to: '/admin/messages' },
    { n: acct.data.openPrivacyRequests, label: 'Open privacy requests', to: '/admin/compliance' },
    { n: media.data?.awaitingApproval ?? 0, label: 'Casting-visible media awaiting approval', to: '/admin/media?approved=false' },
    { n: pending, label: 'Payments pending confirmation', to: '/admin/payments?status=pending' },
    { n: hiring.data.expiring.within7, label: 'Registrations expiring within 7 days', to: '/admin/registrations?status=expiring_soon' },
  ].filter((a) => (paid || !a.to.startsWith('/admin/payments')) && (rolesOn || !a.to.startsWith('/admin/registrations')));

  return (
    <AdminPage title="Operations dashboard" intro="What needs attention today, and how the platform is performing.">
      <div className="kpis" style={{ marginBottom: 28 }}>
        <Kpi label="Total users" value={auth.data.users.talent} sub={`${auth.data.users.new7} new this week`} />
        <Kpi label="Master profiles completed" value={acct.data.profiles.completed} sub={`${acct.data.profiles.total ? Math.round((acct.data.profiles.completed / acct.data.profiles.total) * 100) : 0}% of all profiles`} />
        {rolesOn && <Kpi label="Active role registrations" value={activeRegs} sub={`${hiring.data.recent.activated7} activated this week`} to="/admin/registrations?status=active" />}
        {paid && <Kpi label="Revenue (net)" value={money(cad?.net ?? 0, 'CAD')} sub={`${cad?.n ?? 0} successful payments`} to="/admin/payments" />}
        {rolesOn && <Kpi label="Expiring in 30 days" value={hiring.data.expiring.within30} sub={`${r.expired ?? 0} already expired`} to="/admin/registrations?status=expiring_soon" />}
        {paid && <Kpi label="Payments needing attention" value={pending + failed} sub={`${pending} pending · ${failed} failed`} to="/admin/payments?status=failed" />}
        <Kpi label="Media processing" value={processing} sub={`${mediaFailed} failed or rejected`} to="/admin/media" />
        <Kpi label="Conversations awaiting reply" value={hiring.data.threads.awaiting} sub={`${hiring.data.threads.total} conversations in total`} to="/admin/messages" />
      </div>

      <div className="admin-grid-2">
        <div className="stack gap-24">
          <Card title="Needs attention" flush>
            <div className="a-list">
              {attention.map((a) => (
                <Link to={a.to} key={a.label} style={{ opacity: a.n ? 1 : 0.55 }}>
                  <Icon name={a.n ? 'alert' : 'check'} size={20} />
                  <span>{a.label}</span>
                  <span className="count">{a.n}</span>
                </Link>
              ))}
            </div>
          </Card>
          {rolesOn ? (
            <Card title="Registrations by role" action={<Link to="/admin/roles" className="link">Manage roles</Link>}>
              {(hiring.data.byRole as any[]).map((x) => (
                <div className="bar-row" key={x.id}>
                  <span style={{ fontWeight: 600 }}>{x.name}</span>
                  <span className="track" title={`${x.active} active of ${x.total}`}><span style={{ width: `${(x.active / maxActive) * 100}%` }} /></span>
                  <span className="v">{x.active}</span>
                </div>
              ))}
              <p className="muted xsmall" style={{ marginTop: 10 }}>Active registrations per role.{paid && <> Revenue by role: {(hiring.data.byRole as any[]).filter((x) => revenueByRole.has(x.id)).map((x) => `${x.name} ${money(revenueByRole.get(x.id).net, 'CAD')}`).join(' · ') || 'none yet'}.</>}</p>
            </Card>
          ) : (
            <Card title="Talent by category" action={<Link to="/admin/categories" className="link">Manage categories</Link>}>
              {(cats.data?.categories ?? []).map((x) => {
                const n = byCategory.find((b) => b.slug === x.slug)?.n ?? 0;
                return (
                  <div className="bar-row" key={x.slug}>
                    <span style={{ fontWeight: 600 }}>{x.label}</span>
                    <span className="track" title={`${n} completed profiles`}><span style={{ width: `${(n / maxCat) * 100}%` }} /></span>
                    <span className="v">{n}</span>
                  </div>
                );
              })}
              <p className="muted xsmall" style={{ marginTop: 10 }}>Completed Master Profiles per category. A person counts once for each category they chose.</p>
            </Card>
          )}
        </div>
        <Card title="Recent activity" action={<Link to="/admin/audit" className="link">Audit log</Link>} flush>
          <ul className="activity">
            {(activity.data ?? []).map((a) => (
              <li key={`${a.id}-${a.hash}`}><span><strong>{a.actorName}</strong> · {describe(a)}</span><span className="muted xsmall">{relative(a.occurred_at)}</span></li>
            ))}
            {activity.data?.length === 0 && <li><span className="muted">No activity yet.</span><span /></li>}
          </ul>
        </Card>
      </div>
    </AdminPage>
  );
}
