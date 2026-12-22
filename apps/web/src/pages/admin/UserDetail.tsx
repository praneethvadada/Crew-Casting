import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { AssetThumb, Lightbox } from '../../components/Media';
import { Confirm, Empty, PageLoading, Ring, Status, useToast } from '../../components/ui';
import { get, patch } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { date, dateTime, moneyExact } from '../../lib/format';
import type { Asset } from '../../lib/upload';
import { AdminPage, Card } from './kit';
import { AnswersView } from './MasterProfileView';
import { UserNotes } from './UserNotes';
import { useCastingRoles } from '../../lib/features';
import { useMonetization } from '../../lib/monetization';

const TABS = ['Overview', 'Master Profile', 'Role registrations', 'Media', 'Payments', 'Notes', 'History'] as const;

export default function UserDetail() {
  const { on: monetized } = useMonetization();
  const { on: rolesOn } = useCastingRoles();
  const { id } = useParams();
  const { user: me } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Overview');
  const [confirm, setConfirm] = useState<string | null>(null);
  const [preview, setPreview] = useState<Asset | null>(null);
  const u = useQuery({ queryKey: ['a-user', id], queryFn: () => get<{ user: any; history: any[] }>(`/auth/admin/users/${id}`) });
  const profile = useQuery({ queryKey: ['a-profile', id], retry: false, queryFn: () => get<{ profile: any; form: any; consents: any[] }>(`/accounts/admin/profiles/${id}`) });
  const cats = useQuery({ queryKey: ['a-categories'], queryFn: () => get<{ categories: { slug: string; label: string }[] }>('/hiring/admin/talent-categories') });
  const regs = useQuery({ queryKey: ['a-user-regs', id], enabled: rolesOn, queryFn: () => get<{ items: any[] }>(`/hiring/admin/registrations?userId=${id}&pageSize=100`) });
  const pays = useQuery({ queryKey: ['a-user-pays', id], queryFn: () => get<{ items: any[] }>(`/payments/admin/payments?userId=${id}&pageSize=100`) });
  const media = useQuery({ queryKey: ['a-user-media', id], enabled: tab === 'Media', queryFn: () => get<{ items: any[] }>(`/media/admin/assets?userId=${id}&pageSize=100`) });
  if (!u.data) return <PageLoading />;
  const user = u.data.user;
  const p = profile.data?.profile;
  const name = `${user.firstName} ${user.lastName}`;
  const paid = (pays.data?.items ?? []).filter((x) => ['succeeded', 'partially_refunded'].includes(x.status)).reduce((n, x) => n + x.totalCents - x.refundedCents, 0);

  async function setStatus(status: string) {
    await patch(`/auth/admin/users/${id}`, { status });
    toast(`Account ${status === 'active' ? 'reactivated' : status}`);
    setConfirm(null);
    qc.invalidateQueries({ queryKey: ['a-user', id] });
  }
  async function openAsset(a: any) {
    // Opening a restricted document is fetched individually so the access is audited.
    const r = await get<{ asset: Asset }>(`/media/assets/${a.id}`);
    setPreview(r.asset);
  }

  return (
    <AdminPage title={name} crumbs={[{ to: '/admin/users', label: 'Users' }]}
      intro={<span className="row gap-16 wrap"><span>{user.email}</span><Status status={user.status} label={user.status === 'active' ? 'Active account' : undefined} />{user.emailVerified ? <Status status="active" label="Email verified" /> : <Status status="pending" label="Email not verified" />}</span>}
      actions={<>
        {user.role === 'talent' && <Link to={`/admin/talent/${id}`} className="btn btn-outline btn-sm"><Icon name="eye" size={16} /> Casting profile</Link>}
        {user.id !== me?.id && (user.status === 'active'
          ? <button className="btn btn-danger btn-sm" onClick={() => setConfirm('suspended')}>Suspend account</button>
          : <button className="btn btn-dark btn-sm" onClick={() => setStatus('active')}>Reactivate account</button>)}
      </>}>
      <div className="tabs" style={{ marginBottom: 28 }}>
        {TABS.filter((t) => (monetized || t !== 'Payments') && (rolesOn || t !== 'Role registrations')).map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}{t === 'Role registrations' && regs.data ? <span className="count">{regs.data.items.length}</span> : null}{t === 'Notes' && user.noteCount ? <span className="count">{user.noteCount}</span> : null}</button>)}
      </div>

      {tab === 'Overview' && (
        <div className="a-grid cols-2">
          <Card title="Master Profile">
            {p ? (
              <div className="row gap-24">
                <Ring value={p.completion} size={96} stroke={5} />
                <div className="stack gap-8">
                  {p.completedAt ? <Status status="active" label={`Completed ${date(p.completedAt)}`} /> : <Status status="pending" label="Not yet complete" />}
                  <span className="muted">{[p.city, p.province].filter(Boolean).join(', ') || 'Location not provided'}</span>
                  {(p.talentCategories ?? []).length > 0 && <span className="row gap-4 wrap">{(p.talentCategories as string[]).map((s) => <span className="tag-soft" key={s}>{cats.data?.categories.find((c) => c.slug === s)?.label ?? s}</span>)}</span>}
                  <button className="link" onClick={() => setTab('Master Profile')} style={{ alignSelf: 'flex-start' }}>View submitted profile</button>
                </div>
              </div>
            ) : <span className="muted">No profile yet.</span>}
          </Card>
          <Card title="Account">
            <dl className="dl">
              <dt>Joined</dt><dd>{dateTime(user.createdAt)}</dd>
              {p?.memberNo && <><dt>Member number</dt><dd style={{ fontVariantNumeric: 'tabular-nums' }}>{p.memberNo}</dd></>}
              <dt>Last sign-in</dt><dd>{user.lastLoginAt ? dateTime(user.lastLoginAt) : '—'}</dd>
              {rolesOn && <><dt>Role registrations</dt><dd>{regs.data?.items.length ?? '—'} ({regs.data?.items.filter((r) => ['active', 'expiring_soon'].includes(r.status)).length ?? 0} active)</dd></>}
              {monetized && <><dt>Total paid</dt><dd>{moneyExact(paid, 'CAD')}</dd></>}
            </dl>
          </Card>
          {rolesOn && (
            <Card title="Role registrations" action={<button className="link" onClick={() => setTab('Role registrations')}>View all</button>} flush>
              <div className="a-list">
                {(regs.data?.items ?? []).map((r) => <Link to={`/admin/registrations/${r.id}`} key={r.id}><strong>{r.role?.name}</strong><span className="muted">{r.expiresAt ? `until ${date(r.expiresAt, 'medium')}` : ''}</span><span style={{ marginLeft: 'auto' }}><Status status={r.status} /></span></Link>)}
                {regs.data?.items.length === 0 && <div className="muted">No role registrations yet.</div>}
              </div>
            </Card>
          )}
          <Card title="Consents" flush>
            <div className="a-list">
              {(profile.data?.consents ?? []).map((c) => <div key={c.id}><span>{c.document_type.replace(/_/g, ' ')} <span className="muted">v{c.document_version}</span></span><span className="muted" style={{ marginLeft: 'auto' }}>{c.withdrawn_at ? 'Withdrawn' : date(c.accepted_at, 'medium')}</span></div>)}
            </div>
          </Card>
        </div>
      )}

      {tab === 'Master Profile' && (profile.data?.form && p ? <AnswersView form={profile.data.form} data={p.data} /> : <Empty title="No master profile submitted" />)}

      {tab === 'Role registrations' && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Role</th><th>Status</th><th>Started</th><th>Activated</th><th>Expires</th>{monetized && <th>Paid</th>}</tr></thead>
            <tbody>
              {(regs.data?.items ?? []).map((r) => (
                <tr key={r.id}><td><Link to={`/admin/registrations/${r.id}`} className="link">{r.role?.name}</Link></td><td><Status status={r.status} /></td><td>{date(r.createdAt, 'medium')}</td><td>{r.activatedAt ? date(r.activatedAt, 'medium') : '—'}</td><td>{r.expiresAt ? date(r.expiresAt, 'medium') : '—'}</td>{monetized && <td>{r.totalCents != null ? moneyExact(r.totalCents, r.currency ?? 'CAD') : '—'}</td>}</tr>
              ))}
              {regs.data?.items.length === 0 && <tr><td colSpan={6} className="muted">No role registrations.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'Media' && (
        media.isLoading ? <PageLoading /> : !media.data?.items.length ? <Empty icon="image" title="No media uploaded" /> : (
          <div className="media-grid">
            {media.data.items.map((a) => (
              <button key={a.id} className={`media-tile ${a.category === 'pdf' || a.category === 'document' ? 'doc' : ''}`} onClick={() => openAsset(a)} style={{ textAlign: 'left', color: 'inherit' }}>
                {a.status === 'ready' && a.classification !== 'restricted' ? <AssetThumb asset={a} /> : <div className="docface"><span className="ext">{a.classification === 'restricted' ? <Icon name="lock" size={26} /> : a.extension.toUpperCase()}</span><span className="xsmall">{a.filename}</span></div>}
                <span className="order" style={{ left: 'auto', right: 10 }}>{a.classification === 'public' ? 'Casting-visible' : a.classification === 'private' ? 'Private' : 'Restricted'}</span>
              </button>
            ))}
          </div>
        )
      )}

      {tab === 'Payments' && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Description</th><th>Receipt / transaction</th><th>Status</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
            <tbody>
              {(pays.data?.items ?? []).map((x) => <tr key={x.id}><td>{date(x.createdAt, 'medium')}</td><td>{x.description}</td><td className="mono">{x.receiptNumber ?? x.providerRef?.slice(-12) ?? '—'}</td><td><Status status={x.status} /></td><td className="num" style={{ textAlign: 'right' }}>{moneyExact(x.totalCents, x.currency)}</td></tr>)}
              {pays.data?.items.length === 0 && <tr><td colSpan={5} className="muted">No payments.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'Notes' && <UserNotes userId={id!} name={name} />}

      {tab === 'History' && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>When</th><th>Event</th><th>IP address</th></tr></thead>
            <tbody>{u.data.history.map((h, k) => <tr key={k}><td>{dateTime(h.occurred_at)}</td><td>{h.action.replace(/[._]/g, ' ')}</td><td className="mono">{h.ip ?? '—'}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      <Lightbox asset={preview} onClose={() => setPreview(null)} />
      <Confirm open={!!confirm} title="Suspend this account?" danger confirmLabel="Suspend" onClose={() => setConfirm(null)} onConfirm={() => setStatus(confirm!)}
        body="The user will be signed out everywhere and cannot sign in until reactivated. Their registrations and data are kept." />
    </AdminPage>
  );
}
