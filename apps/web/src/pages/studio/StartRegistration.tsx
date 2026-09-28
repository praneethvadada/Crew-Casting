import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getFieldType } from '@ccs/shared/form-engine';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { Viewfinder } from '../../components/Editorial';
import { Icon } from '../../components/Icon';
import { ErrorNote, PageLoading, Photo, Spinner } from '../../components/ui';
import { get, post } from '../../lib/api';
import { money, moneyExact } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';
import { photo } from '../../lib/photos';
import { useMyRegistrations, useProfile } from '../../lib/queries';
import { ProfileGate } from './ProfileGate';

interface Req { role: any; steps: { title: string; description?: string; fields: { label: string; type: string; required: boolean; media?: any; conditional: boolean }[] }[] }

/** Role requirements — shown before a registration begins. */
export default function StartRegistration() {
  const { slug } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const profile = useProfile();
  const regs = useMyRegistrations();
  const { data, isLoading } = useQuery({ queryKey: ['role-requirements', slug], queryFn: () => get<Req>(`/hiring/roles/${slug}/requirements`) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useDocumentTitle(data ? `${data.role.name} requirements` : 'Role requirements');
  if (isLoading || !data || profile.isLoading || regs.isLoading) return <PageLoading />;
  if (!profile.data!.profile.completedAt) return <ProfileGate completion={profile.data!.profile.completion} />;
  const { role, steps } = data;
  const existing = regs.data?.registrations.find((r) => r.roleId === role.id && r.status !== 'cancelled');
  if (existing) return <Navigate to={`/studio/registrations/${existing.id}`} replace />;

  const media = steps.flatMap((s) => s.fields).filter((f) => getFieldType(f.type)?.media);
  const info = steps.flatMap((s) => s.fields).filter((f) => !getFieldType(f.type)?.media);

  async function begin() {
    setBusy(true); setError(null);
    try {
      const r = await post<{ registration: { id: string } }>('/hiring/me/registrations', { roleId: role.id });
      qc.invalidateQueries({ queryKey: ['my-registrations'] });
      nav(`/studio/registrations/${r.registration.id}`);
    } catch (e) { setError(e); setBusy(false); }
  }

  return (
    <>
      <section className="page-band">
        <div className="container role-head band">
          <div className="stack gap-16">
            <Link to="/studio/register" className="back"><Icon name="arrowLeft" size={18} /> All roles</Link>
            <span className="eyebrow">Register as</span>
            <h1 className="display-xl">{role.name}</h1>
            {role.tagline && <p className="lede">{role.tagline}</p>}
          </div>
          {role.coverImageUrl && <Photo className="band-photo" src={photo(role.coverImageUrl, 900)} alt={role.name} priority><Viewfinder /></Photo>}
        </div>
      </section>
      <div className="container role-body" style={{ paddingTop: 48 }}>
        <div className="stack gap-40">
          <ErrorNote error={error} />
          <div className="stack gap-12">
            <span className="eyebrow">{role.name} requirements</span>
            <p className="lede" style={{ color: 'var(--ink)' }}>{role.description}</p>
            <div className="callout ok"><Icon name="check" /><span>Your Master Profile is complete and will be attached to this registration automatically. You won’t be asked for your name, contact details or general information again.</span></div>
          </div>
          <div className="stack gap-16">
            <h2 className="display-s">What you’ll provide</h2>
            <ol className="shotlist">
              {steps.map((s, k) => (
                <li key={s.title}><span className="n">{k + 1}</span><div><strong>{s.title}</strong><p>{s.fields.filter((f) => !f.conditional).map((f) => f.label).join(' · ')}</p></div></li>
              ))}
            </ol>
          </div>
          {media.length > 0 && (
            <div className="stack gap-16">
              <h2 className="display-s">Photos, videos and documents</h2>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Item</th><th>Required</th><th>Formats</th><th>Limits</th></tr></thead>
                  <tbody>
                    {media.map((f) => {
                      const def = getFieldType(f.type)!.media!;
                      const accept = (f.media?.accept?.length ? f.media.accept : def.defaultAccept).map((x: string) => x.toUpperCase()).join(', ');
                      const max = f.media?.maxSizeMb ?? def.defaultMaxSizeMb;
                      return (
                        <tr key={f.label}>
                          <td><strong>{f.label}</strong><span className="sub">{def.category === 'any' ? 'Any media' : def.category === 'image' ? 'Photograph' : def.category === 'video' ? 'Video' : def.category === 'pdf' ? 'PDF' : 'Document'}{def.multiple ? 's' : ''}</span></td>
                          <td>{f.required ? 'Required' : 'Optional'}</td>
                          <td>{accept}</td>
                          <td>{def.multiple ? `Up to ${f.media?.maxFiles ?? 10} files, ` : ''}{max >= 1024 ? `${max / 1024} GB` : `${max} MB`} each</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {info.length > 0 && <p className="muted">Plus {info.filter((f) => f.required).length} required question{info.filter((f) => f.required).length === 1 ? '' : 's'} about your {role.name.toLowerCase()} experience. Your answers save automatically.</p>}
        </div>
        <aside className="ticket">
          <span className="eyebrow">Registration</span>
          <div className="display-m">{role.name}</div>
          <div className="ticket-rows">
            <div><span>Validity</span><strong>{role.validityLabel}</strong></div>
            <div><span>Registration fee</span><strong>{moneyExact(role.quote.subtotalCents, role.currency)}</strong></div>
            {role.quote.taxCents > 0 && <div><span>{role.taxLabel ?? 'Tax'}</span><strong>{moneyExact(role.quote.taxCents, role.currency)}</strong></div>}
            <div className="total"><span>Total</span><strong>{money(role.quote.totalCents, role.currency)} <small>{role.currency}</small></strong></div>
          </div>
          <button className="btn btn-gold btn-block" onClick={begin} disabled={busy}>{busy ? <Spinner size={18} /> : <>Begin {role.name} registration <Icon name="arrow" size={18} /></>}</button>
          <p className="xsmall muted" style={{ textAlign: 'center' }}>You’ll review everything before paying.</p>
        </aside>
      </div>
    </>
  );
}
