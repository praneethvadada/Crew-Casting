import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { ErrorNote, PageLoading, Photo, Spinner, Status, useToast } from '../../components/ui';
import { get, patch, post } from '../../lib/api';
import { date } from '../../lib/format';
import { photo } from '../../lib/photos';
import { useAuth } from '../../lib/auth';
import { CoverField } from './imagery-shared';
import { AdminPage, Card, Field, Person } from './kit';
import { NewThreadModal } from './NewThread';

const PROVINCES = ['Alberta', 'British Columbia', 'Manitoba', 'New Brunswick', 'Newfoundland and Labrador', 'Nova Scotia', 'Ontario', 'Prince Edward Island', 'Quebec', 'Saskatchewan', 'Northwest Territories', 'Nunavut', 'Yukon'];
const EMPTY = { title: '', production: '', productionType: 'Feature film', description: '', roleId: '', locationCity: '', locationProvince: '', ageMin: '', ageMax: '', genders: [] as string[], skills: '', experienceLevel: '', shootStart: '', shootEnd: '', shootDetails: '', compensation: '', additionalRequirements: '', deadline: '', coverImageId: '', coverImageUrl: '' };

export default function OpportunityEditor() {
  const { id } = useParams();
  const isNew = id === 'new';
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  /** The image library is admin-only; casting professionals publish calls without imagery. */
  const isStaffAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const detail = useQuery({ queryKey: ['a-req', id], enabled: !isNew, queryFn: () => get<{ requirement: any; applications: any[] }>(`/hiring/admin/requirements/${id}`) });
  const matches = useQuery({ queryKey: ['a-req-matches', id], enabled: !isNew, queryFn: () => get<{ items: any[] }>(`/hiring/admin/requirements/${id}/matches`) });
  const roles = useQuery({ queryKey: ['a-roles'], queryFn: () => get<{ roles: any[] }>('/hiring/admin/roles') });
  const [f, setF] = useState(EMPTY);
  const [tab, setTab] = useState<'details' | 'submissions' | 'matches'>('details');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [msg, setMsg] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    const r = detail.data?.requirement;
    if (!r) return;
    setF({ title: r.title, production: r.production, productionType: r.productionType ?? '', description: r.description ?? '', roleId: r.roleId ?? '', locationCity: r.locationCity ?? '', locationProvince: r.locationProvince ?? '',
      ageMin: r.ageMin?.toString() ?? '', ageMax: r.ageMax?.toString() ?? '', genders: r.genders ?? [], skills: (r.skills ?? []).join(', '), experienceLevel: r.experienceLevel ?? '',
      shootStart: r.shootStart ?? '', shootEnd: r.shootEnd ?? '', shootDetails: r.shootDetails ?? '', compensation: r.compensation ?? '', additionalRequirements: r.additionalRequirements ?? '',
      deadline: r.deadline ? r.deadline.slice(0, 10) : '', coverImageId: r.coverImageId ?? '', coverImageUrl: r.coverImageUrl ?? '' });
  }, [detail.data]);
  if (!isNew && !detail.data) return <PageLoading />;
  const r = detail.data?.requirement;
  const inp = (k: keyof typeof EMPTY) => ({ value: f[k] as string, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value }) });

  async function save() {
    setBusy(true); setError(null);
    const n = (s: string) => (s === '' ? null : Number(s));
    const body = {
      title: f.title, production: f.production, productionType: f.productionType || null, description: f.description || null, roleId: f.roleId || null,
      locationCity: f.locationCity || null, locationProvince: f.locationProvince || null, ageMin: n(f.ageMin), ageMax: n(f.ageMax), genders: f.genders,
      skills: f.skills.split(',').map((s) => s.trim()).filter(Boolean), experienceLevel: f.experienceLevel || null, shootStart: f.shootStart || null, shootEnd: f.shootEnd || null,
      shootDetails: f.shootDetails || null, compensation: f.compensation || null, additionalRequirements: f.additionalRequirements || null,
      deadline: f.deadline ? new Date(`${f.deadline}T23:59:00`).toISOString() : null, ...(isStaffAdmin ? { coverImageId: f.coverImageId || null } : {}),
    };
    try {
      const res = isNew ? await post<{ requirement: any }>('/hiring/admin/requirements', body) : await patch<{ requirement: any }>(`/hiring/admin/requirements/${id}`, body);
      toast(isNew ? 'Casting call saved as a draft' : 'Changes saved');
      qc.invalidateQueries({ queryKey: ['a-reqs'] });
      if (isNew) nav(`/admin/opportunities/${res.requirement.id}`, { replace: true }); else { detail.refetch(); matches.refetch(); }
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  async function setStatus(status: string) {
    try { await post(`/hiring/admin/requirements/${id}/status`, { status }); toast(status === 'open' ? 'Casting call is open — matching talent have been notified' : 'Status updated'); detail.refetch(); qc.invalidateQueries({ queryKey: ['a-reqs'] }); }
    catch (e) { setError(e); }
  }
  async function setApp(appId: string, status: string) { await patch(`/hiring/admin/applications/${appId}`, { status }); detail.refetch(); }

  return (
    <AdminPage title={isNew ? 'New casting call' : f.title} crumbs={[{ to: '/admin/opportunities', label: 'Casting calls' }]}
      intro={r && <span className="row gap-16 wrap"><Status status={r.status} label={r.status === 'draft' ? 'Draft' : undefined} /><span>{r.production}</span>{r.publishedAt && <span>Opened {date(r.publishedAt)}</span>}</span>}
      actions={<>
        {r?.status === 'draft' && <button className="btn btn-dark btn-sm" onClick={() => setStatus('open')}>Open casting call</button>}
        {r?.status === 'open' && <button className="btn btn-outline btn-sm" onClick={() => setStatus('closed')}>Close</button>}
        {r?.status === 'closed' && <button className="btn btn-outline btn-sm" onClick={() => setStatus('open')}>Reopen</button>}
        {r && r.status !== 'archived' && <button className="btn btn-ghost btn-sm" onClick={() => setStatus('archived')}>Archive</button>}
        <button className="btn btn-gold btn-sm" onClick={save} disabled={busy || f.title.length < 2 || !f.production}>{busy ? <Spinner size={16} /> : isNew ? 'Save draft' : 'Save changes'}</button>
      </>}>
      {!isNew && (
        <div className="tabs" style={{ marginBottom: 24 }}>
          <button className={tab === 'details' ? 'on' : ''} onClick={() => setTab('details')}>Details</button>
          <button className={tab === 'submissions' ? 'on' : ''} onClick={() => setTab('submissions')}>Submissions<span className="count">{detail.data?.applications.length}</span></button>
          <button className={tab === 'matches' ? 'on' : ''} onClick={() => setTab('matches')}>Suggested talent<span className="count">{matches.data?.items.length ?? ''}</span></button>
        </div>
      )}
      <ErrorNote error={error} />
      {tab === 'details' && (
        <div className="editor" style={{ marginTop: error ? 20 : 0 }}>
          <div className="stack gap-24">
            <Card title="Production">
              <div className="form-grid">
                <Field label="Casting call title" full><input className="input" {...inp('title')} placeholder="e.g. Lead — Detective Anya Roy" /></Field>
                <Field label="Production"><input className="input" {...inp('production')} placeholder="Northern Light (Feature film)" /></Field>
                <Field label="Production type"><select className="select" {...inp('productionType')}><option>Feature film</option><option>Television series</option><option>Limited series</option><option>Commercial</option><option>Music video</option><option>Short film</option><option>Theatre</option></select></Field>
                <Field label="Description" full><textarea className="textarea" rows={5} {...inp('description')} /></Field>
              </div>
            </Card>
            <Card title="Who you’re looking for">
              <div className="form-grid">
                <Field label="Casting role" hint="Only talent with an active registration for this role can submit."><select className="select" {...inp('roleId')}><option value="">Any role</option>{roles.data?.roles.filter((x) => x.status !== 'archived').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
                <Field label="Experience"><input className="input" {...inp('experienceLevel')} placeholder="e.g. Professional" /></Field>
                <Field label="Age from"><input className="input" type="number" min={0} {...inp('ageMin')} /></Field>
                <Field label="Age to"><input className="input" type="number" min={0} {...inp('ageMax')} /></Field>
                <div className="field full"><span className="field-label">Gender</span>
                  <div className="chip-select">{[['female', 'Female'], ['male', 'Male'], ['non_binary', 'Non-binary']].map(([v, l]) => <button type="button" key={v} className={f.genders.includes(v) ? 'on' : ''} onClick={() => setF({ ...f, genders: f.genders.includes(v) ? f.genders.filter((x) => x !== v) : [...f.genders, v] })}>{l}</button>)}</div>
                  <span className="field-help">Leave all unselected for any gender.</span>
                </div>
                <Field label="Skills" full hint="Separate with commas — used to rank suggested talent."><input className="input" {...inp('skills')} placeholder="Bhangra, Bollywood" /></Field>
                <Field label="Additional requirements" full><textarea className="textarea" rows={3} {...inp('additionalRequirements')} /></Field>
              </div>
            </Card>
            <Card title="Location & schedule">
              <div className="form-grid">
                <Field label="City"><input className="input" {...inp('locationCity')} /></Field>
                <Field label="Province"><select className="select" {...inp('locationProvince')}><option value="">—</option>{PROVINCES.map((p) => <option key={p}>{p}</option>)}</select></Field>
                <Field label="Shoot starts"><input className="input" type="date" {...inp('shootStart')} /></Field>
                <Field label="Shoot ends"><input className="input" type="date" {...inp('shootEnd')} /></Field>
                <Field label="Shoot details" full><textarea className="textarea" rows={3} {...inp('shootDetails')} /></Field>
                <Field label="Compensation"><input className="input" {...inp('compensation')} placeholder="e.g. ACTRA scale" /></Field>
                <Field label="Submissions close"><input className="input" type="date" {...inp('deadline')} /></Field>
              </div>
            </Card>
          </div>
          <div className="side">
            {isStaffAdmin && (
              <div className="a-card"><header><h2>Image (optional)</h2></header>
                <div className="body">
                  <CoverField
                    imageId={f.coverImageId || null}
                    imageUrl={f.coverImageUrl || null}
                    onChange={(img) => setF((s) => ({ ...s, coverImageId: img?.id ?? '', coverImageUrl: img?.url ?? '' }))}
                    hint="Shown only on the casting call’s own page. Lists stay typographic."
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {tab === 'submissions' && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Talent</th><th>Submitted</th><th>Note</th><th>Status</th><th /></tr></thead>
            <tbody>
              {detail.data!.applications.map((a) => (
                <tr key={a.id}>
                  <td><Link to={`/admin/talent/${a.userId}`}><Person name={a.name ?? 'Unknown'} sub={[a.age ? `Age ${a.age}` : null, a.city].filter(Boolean).join(' · ')} /></Link></td>
                  <td>{date(a.createdAt, 'medium')}</td>
                  <td style={{ maxWidth: 320 }}>{a.note ?? <span className="muted">—</span>}</td>
                  <td><Status status={a.status} /></td>
                  <td><div className="row gap-8">
                    {a.status !== 'shortlisted' && <button className="btn btn-outline btn-xs" onClick={() => setApp(a.id, 'shortlisted')}>Shortlist</button>}
                    {a.status !== 'declined' && <button className="btn btn-ghost btn-xs" onClick={() => setApp(a.id, 'declined')}>Decline</button>}
                    <button className="btn btn-ghost btn-xs" onClick={() => setMsg({ id: a.userId, name: a.name })}>Message</button>
                  </div></td>
                </tr>
              ))}
              {!detail.data!.applications.length && <tr><td colSpan={5} className="muted">No submissions yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {tab === 'matches' && (
        <div className="talent-grid">
          {(matches.data?.items ?? []).map((m) => (
            <div className="talent-card" key={m.userId}>
              <Link to={`/admin/talent/${m.userId}`}><Photo src={m.headshotUrl} alt="" /></Link>
              <div className="body">
                <Link to={`/admin/talent/${m.userId}`} className="nm">{m.name}</Link>
                <span className="muted xsmall">{[m.age ? `Age ${m.age}` : null, m.city].filter(Boolean).join(' · ')}</span>
                <span className="rl">{m.reasons.join(' · ') || 'Active registration'}</span>
                <button className="btn btn-outline btn-xs" style={{ marginTop: 8, alignSelf: 'flex-start' }} onClick={() => setMsg({ id: m.userId, name: m.name })}>Invite to submit</button>
              </div>
            </div>
          ))}
          {matches.data && !matches.data.items.length && <p className="muted">No active registrations match these criteria yet.</p>}
        </div>
      )}
      {msg && <NewThreadModal open onClose={() => setMsg(null)} talentUserId={msg.id} talentName={msg.name} requirementId={id} subject={`${f.title} — ${f.production}`} />}
    </AdminPage>
  );
}
