import { useQuery } from '@tanstack/react-query';
import { useCastingRoles } from '../../lib/features';
import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Confirm, ErrorNote, Spinner, useToast } from '../../components/ui';
import { get, post } from '../../lib/api';
import { dateTime } from '../../lib/format';
import { AdminPage, Field } from './kit';

type Audience = 'all' | 'role' | 'people';
interface Person { id: string; firstName: string; lastName: string; email: string }

/** Admin announcements: in-app notification (and optional email) to all talent, a role's active talent, or chosen people. */
export default function Notifications() {
  const toast = useToast();
  const { on: rolesOn } = useCastingRoles();
  const [audience, setAudience] = useState<Audience>('all');
  const [roleId, setRoleId] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [q, setQ] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [email, setEmail] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const roles = useQuery({ queryKey: ['a-roles'], enabled: rolesOn, queryFn: () => get<{ roles: any[] }>('/hiring/admin/roles') });
  const roleAudience = useQuery({
    queryKey: ['a-audience', roleId], enabled: audience === 'role' && !!roleId,
    queryFn: () => get<{ userIds: string[] }>(`/hiring/admin/audiences/role/${roleId}`),
  });
  const [dq, setDq] = useState('');
  useEffect(() => { const t = setTimeout(() => setDq(q), 250); return () => clearTimeout(t); }, [q]);
  const search = useQuery({
    queryKey: ['a-user-search', dq], enabled: audience === 'people' && dq.trim().length >= 2,
    queryFn: () => get<{ items: Person[] }>(`/auth/admin/users?q=${encodeURIComponent(dq)}&role=talent&pageSize=8`),
  });
  const history = useQuery({ queryKey: ['a-broadcasts'], queryFn: () => get<{ items: any[] }>('/accounts/admin/audit?action=admin.broadcast_sent') });

  const role = roles.data?.roles.find((r) => r.id === roleId);
  const recipients = audience === 'all' ? null : audience === 'role' ? roleAudience.data?.userIds.length ?? 0 : people.length;
  const audienceLabel = audience === 'all' ? 'All talent' : audience === 'role' ? `Active ${role?.name ?? 'role'} registrations` : `${people.length} selected ${people.length === 1 ? 'person' : 'people'}`;
  const ready = title.trim() && body.trim() && (audience === 'all' || (recipients ?? 0) > 0) && (!link || link.startsWith('/'));

  async function send() {
    setBusy(true); setError(null);
    try {
      const userIds = audience === 'role' ? roleAudience.data?.userIds : audience === 'people' ? people.map((p) => p.id) : undefined;
      const r = await post<{ recipients: number }>('/accounts/admin/notifications/broadcast', { userIds, title, body, link: link || undefined, email, audienceLabel });
      toast(`Sent to ${r.recipients} ${r.recipients === 1 ? 'person' : 'people'}`);
      setTitle(''); setBody(''); setLink(''); setEmail(false); setPeople([]); setConfirm(false);
      history.refetch();
    } catch (e) { setError(e); setConfirm(false); } finally { setBusy(false); }
  }

  return (
    <AdminPage title="Notifications" intro="Send an announcement to talent. It appears in their Studio notifications and, if you choose, by email.">
      <div className="editor">
        <section className="a-card">
          <header><h2>New announcement</h2></header>
          <div className="body stack gap-24">
            <ErrorNote error={error} />
            <div className="field">
              <span className="field-label">Who receives it</span>
              <div className="segmented" role="radiogroup">
                {([['all', 'All talent'], ['role', 'By casting role'], ['people', 'Selected people']] as [Audience, string][]).filter(([k]) => rolesOn || k !== 'role').map(([k, l]) => (
                  <button key={k} type="button" className={audience === k ? 'on' : ''} onClick={() => setAudience(k)}>{l}</button>
                ))}
              </div>
            </div>
            {audience === 'role' && (
              <Field label="Casting role" hint={!roleId ? 'Talent with an active registration for the role receive it.' : roleAudience.isFetching ? 'Counting recipients…' : `${recipients} ${recipients === 1 ? 'person has' : 'people have'} an active registration for this role.`}>
                <select className="select" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
                  <option value="">Choose a role…</option>
                  {roles.data?.roles.filter((r) => r.status !== 'archived').map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </Field>
            )}
            {audience === 'people' && (
              <div className="stack gap-12">
                <Field label="Find people" hint="Search talent by name or email.">
                  <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Maya or maya@…" />
                </Field>
                {search.data && dq.length >= 2 && (
                  <div className="ruled-list">
                    {search.data.items.filter((u) => !people.some((p) => p.id === u.id)).map((u) => (
                      <button key={u.id} type="button" className="pick-row" onClick={() => setPeople([...people, u])}>
                        <span><strong>{u.firstName} {u.lastName}</strong> <span className="muted small">{u.email}</span></span><Icon name="plus" size={16} />
                      </button>
                    ))}
                    {search.data.items.length === 0 && <p className="muted small" style={{ padding: '12px 0' }}>No talent found.</p>}
                  </div>
                )}
                {people.length > 0 && (
                  <div className="stack gap-8">
                    <span className="field-label">Recipients</span>
                    {people.map((p) => (
                      <div key={p.id} className="row between" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                        <span>{p.firstName} {p.lastName} <span className="muted small">{p.email}</span></span>
                        <button className="icon-btn" onClick={() => setPeople(people.filter((x) => x.id !== p.id))} aria-label={`Remove ${p.firstName}`}><Icon name="close" size={16} /></button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            <Field label="Title"><input className="input" maxLength={140} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Renewal reminder: update your portfolio" /></Field>
            <Field label="Message"><textarea className="textarea" rows={5} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
            <Field label="Link (optional)" hint="A page in the Studio, e.g. /studio/profile"><input className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="/studio/…" /></Field>
            <label className="switch"><input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} /><span className="track" /> Also send by email</label>
            <div className="row gap-12 wrap">
              <button className="btn btn-primary" disabled={!ready || busy} onClick={() => setConfirm(true)}><Icon name="send" size={16} /> Send announcement</button>
              <span className="muted small">{audience === 'all' ? 'Goes to every talent profile.' : `${recipients ?? 0} recipient${recipients === 1 ? '' : 's'}`}</span>
            </div>
          </div>
        </section>

        <div className="side">
          <section className="a-card">
            <header><h2>Preview</h2><span className="muted small">In the Studio</span></header>
            <div className="body">
              <div className="list-card">
                <div className="item"><span className="unread" /><div className="stack gap-4 grow"><strong>{title || 'Title'}</strong><span className="muted small" style={{ whiteSpace: 'pre-wrap' }}>{body || 'Your message appears here.'}</span></div></div>
              </div>
            </div>
          </section>
          <section className="a-card">
            <header><h2>Recently sent</h2></header>
            <div className="body">
              {history.isLoading && <Spinner />}
              <ul className="ruled-list">
                {history.data?.items.slice(0, 12).map((h) => (
                  <li key={h.id}>
                    <strong>{h.meta.title}</strong>
                    <span className="small muted" style={{ display: 'block' }}>{h.meta.audience ?? 'All talent'} · {h.meta.recipients} sent{h.meta.email ? ' · with email' : ''} · {dateTime(h.occurred_at)}</span>
                  </li>
                ))}
              </ul>
              {history.data?.items.length === 0 && <p className="muted small">No announcements yet.</p>}
            </div>
          </section>
        </div>
      </div>
      <Confirm open={confirm} title="Send this announcement?" body={<>“{title}” will be sent to <strong>{audienceLabel}</strong>{email ? ', in the Studio and by email' : ' in the Studio'}. This cannot be undone.</>} confirmLabel="Send now" busy={busy} onConfirm={send} onClose={() => setConfirm(false)} />
    </AdminPage>
  );
}
