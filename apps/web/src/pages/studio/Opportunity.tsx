import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Viewfinder } from '../../components/Editorial';
import { Icon } from '../../components/Icon';
import { ErrorNote, PageLoading, Photo, Spinner, Status, useToast } from '../../components/ui';
import { get, post } from '../../lib/api';
import { date } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';
import { photo } from '../../lib/photos';

export default function Opportunity() {
  const { id } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading, refetch } = useQuery({ queryKey: ['opportunity', id], queryFn: () => get<{ opportunity: any; eligible: boolean; myApplication: any }>(`/hiring/opportunities/${id}`) });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useDocumentTitle(data?.opportunity.title ?? 'Casting call');
  if (isLoading || !data) return <PageLoading />;
  const o = data.opportunity;
  const applied = data.myApplication && data.myApplication.status !== 'withdrawn';
  async function apply() {
    setBusy(true); setError(null);
    try { await post(`/hiring/opportunities/${o.id}/apply`, { note: note || undefined }); toast('Submitted. The casting team will be in touch through Messages.'); refetch(); qc.invalidateQueries({ queryKey: ['opportunities'] }); }
    catch (e) { setError(e); } finally { setBusy(false); }
  }
  const specs = [
    ['Role', o.roleName ?? 'Open call'], ['Location', [o.locationCity, o.locationProvince].filter(Boolean).join(', ') || '—'],
    ['Age range', o.ageMin || o.ageMax ? `${o.ageMin ?? '—'}–${o.ageMax ?? '—'}` : 'Any'], ['Gender', o.genders?.length ? o.genders.join(', ') : 'Any'],
    ['Shoot dates', o.shootStart ? `${date(o.shootStart, 'medium')} – ${date(o.shootEnd, 'medium')}` : 'TBC'], ['Compensation', o.compensation ?? '—'],
    ['Experience', o.experienceLevel ?? 'Any'], ['Submissions close', date(o.deadline)],
  ];
  return (
    <>
      <section className="page-band">
        <div className="container role-head band">
          <div className="stack gap-16">
            <Link to="/studio/opportunities" className="back"><Icon name="arrowLeft" size={18} /> Casting calls</Link>
            <span className="eyebrow">{o.production}{o.productionType ? ` · ${o.productionType}` : ''}</span>
            <h1 className="display-l" style={{ maxWidth: '18ch', animation: 'riseIn 1s var(--ease) both' }}>{o.title}</h1>
          </div>
          {o.coverImageUrl && <Photo className="band-photo" src={photo(o.coverImageUrl, 900)} alt={o.production} priority><Viewfinder /></Photo>}
        </div>
      </section>
      <div className="container role-body" style={{ paddingTop: 40 }}>
        <div className="stack gap-40">
          <div className="spec-sheet" style={{ gridTemplateColumns: 'repeat(4, minmax(0,1fr))' }}>{specs.map(([k, v]) => <div key={k}><small>{k}</small><span style={{ fontSize: 22 }}>{v}</span></div>)}</div>
          {o.description && <div className="stack gap-12"><span className="eyebrow">The role</span><p className="lede" style={{ color: 'var(--ink)', whiteSpace: 'pre-wrap' }}>{o.description}</p></div>}
          {o.shootDetails && <div className="stack gap-12"><span className="eyebrow">Shoot details</span><p style={{ whiteSpace: 'pre-wrap', color: 'var(--ink-2)' }}>{o.shootDetails}</p></div>}
          {o.skills?.length > 0 && <div className="stack gap-12"><span className="eyebrow">Skills</span><p className="lede" style={{ color: 'var(--ink)' }}>{o.skills.join(' · ')}</p></div>}
          {o.additionalRequirements && <div className="stack gap-12"><span className="eyebrow">Additional requirements</span><p style={{ whiteSpace: 'pre-wrap', color: 'var(--ink-2)' }}>{o.additionalRequirements}</p></div>}
        </div>
        <aside className="ticket">
          <span className="eyebrow">Your submission</span>
          {applied ? (
            <div className="stack gap-12"><Status status={data.myApplication.status} /><p className="muted">Submitted {date(data.myApplication.created_at)}. Your casting profile has been shared with the casting team for this call.</p>
              <button className="btn btn-ghost btn-sm" onClick={async () => { await post(`/hiring/opportunities/${o.id}/withdraw`); refetch(); }}>Withdraw submission</button></div>
          ) : !data.eligible ? (
            <div className="stack gap-12"><p>An active <strong>{o.roleName}</strong> registration is required to submit for this call.</p><Link to={`/studio/register/${o.roleSlug}`} className="btn btn-gold btn-block">Register as {o.roleName}</Link></div>
          ) : o.status !== 'open' ? <p className="muted">This casting call is closed.</p> : (
            <div className="stack gap-12">
              <ErrorNote error={error} />
              <label className="field"><span className="field-label">Note to the casting team (optional)</span><textarea className="textarea" rows={4} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Availability, relevant experience…" /></label>
              <button className="btn btn-gold btn-block" onClick={apply} disabled={busy}>{busy ? <Spinner size={16} /> : 'Submit my casting profile'}</button>
              <p className="xsmall muted">Only your casting-visible profile is shared. Contact details stay private.</p>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
