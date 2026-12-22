import { useQuery } from '@tanstack/react-query';
import { RichText } from '../../forms/RichTextEditor';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { Lightbox, VideoPlayer } from '../../components/Media';
import { Empty, PageLoading, Photo, Status } from '../../components/ui';
import { get } from '../../lib/api';
import { date } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';
import type { Asset } from '../../lib/upload';

export interface CastingProfileData {
  profile: { userId: string; name: string; age: number | null; gender: string | null; city: string | null; province: string | null; headshotAssetId: string | null; talentCategoryLabels?: string[]; email?: string; phone?: string; data: Record<string, unknown>; answers: Answer[] };
  roles: { registrationId: string; roleName: string; roleSlug: string; status: string; expiresAt: string | null; answers: Answer[] }[];
  media: (Asset & { fieldKey?: string })[];
  audience: 'owner' | 'admin' | 'casting';
}
interface Answer { key: string; label: string; type: string; section: string; value: unknown; display: string }
const MEDIA = new Set(['image', 'images', 'video', 'videos', 'pdf', 'pdfs', 'document', 'documents', 'media']);
const SPEC_KEYS = ['height', 'playing_age', 'build', 'eye_colour', 'hair_colour', 'experience_level'];
const LABEL_OVERRIDE: Record<string, string> = { experience_level: 'Experience' };

/** Editorial talent portfolio — shared by the talent preview and casting/admin views. */
export function CastingPortfolio({ data, banner }: { data: CastingProfileData; banner?: React.ReactNode }) {
  const [preview, setPreview] = useState<Asset | null>(null);
  const { profile, roles, media } = data;
  const byId = new Map(media.map((m) => [m.id, m]));
  const head = profile.headshotAssetId ? byId.get(profile.headshotAssetId) : undefined;
  const photos = media.filter((m) => m.category === 'image' && m.id !== profile.headshotAssetId && m.status === 'ready');
  const videos = media.filter((m) => m.category === 'video' && m.status === 'ready');
  const docs = media.filter((m) => (m.category === 'pdf' || m.category === 'document') && m.status === 'ready');
  const ans = (k: string) => profile.answers.find((a) => a.key === k);
  const specs = SPEC_KEYS.map((k) => ans(k)).filter(Boolean) as Answer[];
  const langs = ans('languages')?.display;
  const skills = (ans('special_skills')?.value as string[] | undefined) ?? [];
  const unions = ans('union_status')?.display;
  const bio = ans('bio')?.display;
  const credits = ans('credits')?.display;
  const other = profile.answers.filter((a) => !MEDIA.has(a.type) && !['first_name', 'last_name', 'stage_name', 'bio', 'credits', 'languages', 'special_skills', 'union_status', 'location', 'gender', ...(roles.length ? [] : ['talent_categories']), ...SPEC_KEYS].includes(a.key));
  const activeRoles = roles.filter((r) => ['active', 'expiring_soon'].includes(r.status));

  return (
    <div>
      {banner}
      <section className="portfolio-hero">
        <div className="lead">
          {head ? <Photo src={head.variants?.large ?? head.url} alt={profile.name} priority /> : <div className="tile-fallback"><img src="/brand/ccs-mark-light.png?v=3" alt="" /></div>}
        </div>
        <div className="info">
          <span className="eyebrow">Canada Casting Studio talent</span>
          <h1 className="name">{profile.name}</h1>
          <div className="credits-line">{roles.length ? (activeRoles.length ? activeRoles : roles).map((r) => <span key={r.registrationId}>{r.roleName}</span>) : (profile.talentCategoryLabels ?? []).map((c) => <span key={c}>{c}</span>)}{!roles.length && !(profile.talentCategoryLabels ?? []).length && <span style={{ color: 'var(--ink-3)' }}>No category chosen yet</span>}</div>
          <div className="row gap-24 wrap" style={{ color: 'var(--ink-2)', fontSize: 18 }}>
            {profile.city && <span className="row gap-8"><Icon name="pin" size={18} />{profile.city}{profile.province ? `, ${profile.province}` : ''}</span>}
            {profile.age != null && <span>Age {profile.age}</span>}
            {unions && <span>{unions}</span>}
          </div>
          {specs.length > 0 && (
            <div className="spec-sheet">
              {specs.map((s) => <div key={s.key}><small>{LABEL_OVERRIDE[s.key] ?? s.label.replace(/\s*\(.*\)/, '')}</small><span>{s.display}</span></div>)}
            </div>
          )}
          {data.audience !== 'casting' && (profile.email || profile.phone) && (
            <div className="callout"><Icon name="lock" size={18} /><span>Contact (hidden from casting): {profile.email}{profile.phone ? ` · ${profile.phone}` : ''}</span></div>
          )}
        </div>
      </section>

      <div className="container" style={{ paddingTop: 72, paddingBottom: 96 }}>
        {(bio || langs || skills.length > 0) && (
          <section className="dual" style={{ alignItems: 'start', marginBottom: 80 }}>
            <div className="stack gap-16">
              <span className="eyebrow">Biography</span>
              {bio && (ans('bio')?.type === 'rich_text' ? <RichText value={ans('bio')?.value} className="lead-text" /> : <p style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(22px, 2.2vw, 30px)', lineHeight: 1.4, whiteSpace: 'pre-wrap' }}>{bio}</p>)}
              {credits && <><span className="eyebrow" style={{ marginTop: 24 }}>Selected credits</span>{ans('credits')?.type === 'rich_text' ? <RichText value={ans('credits')?.value} /> : <p style={{ whiteSpace: 'pre-wrap', color: 'var(--ink-2)' }}>{credits}</p>}</>}
            </div>
            <div className="stack gap-32">
              {langs && <div className="stack gap-12"><span className="eyebrow">Languages</span><div className="row gap-8 wrap">{langs.split(', ').map((l) => <span className="tag" key={l}>{l}</span>)}</div></div>}
              {skills.length > 0 && <div className="stack gap-12"><span className="eyebrow">Special skills</span><div className="row gap-8 wrap">{skills.map((l) => <span className="tag" key={l}>{l}</span>)}</div></div>}
              {other.length > 0 && <dl className="dl">{other.map((a) => <div key={a.key} style={{ display: 'contents' }}><dt>{a.label}</dt><dd>{a.type === 'rich_text' ? <RichText value={a.value} /> : a.display}</dd></div>)}</dl>}
            </div>
          </section>
        )}

        {videos.length > 0 && (
          <section style={{ marginBottom: 80 }}>
            <div className="block-head"><h2>Reels</h2><span className="muted">Quality adjusts automatically to the viewer’s connection</span></div>
            <div className="reels">{videos.map((v) => <div key={v.id} className="stack gap-8"><VideoPlayer asset={v} /><span className="small muted">{v.label ?? v.filename}</span></div>)}</div>
          </section>
        )}

        {photos.length > 0 && (
          <section style={{ marginBottom: 80 }}>
            <div className="block-head"><h2>Portfolio</h2><span className="muted">{photos.length} photographs</span></div>
            <div className="gallery">{photos.map((p) => <button key={p.id} onClick={() => setPreview(p)}><img src={p.variants?.medium ?? p.url} alt="" loading="lazy" /></button>)}</div>
          </section>
        )}

        {roles.map((r) => r.answers.length > 0 && (
          <section className="role-dossier" key={r.registrationId}>
            <div className="stack gap-12"><span className="eyebrow">Casting category</span><h2 className="display-m">{r.roleName}</h2><Status status={r.status} />{r.expiresAt && <span className="muted">Registered until {date(r.expiresAt)}</span>}</div>
            <dl>{r.answers.filter((a) => !MEDIA.has(a.type)).map((a) => <div key={a.key} style={{ display: 'contents' }}><dt>{a.label}</dt><dd>{a.type === 'rich_text' ? <RichText value={a.value} /> : a.display}</dd></div>)}</dl>
          </section>
        ))}

        {docs.length > 0 && data.audience !== 'casting' && (
          <section style={{ marginTop: 40 }}>
            <div className="block-head"><h2>Documents</h2></div>
            <div className="media-grid">{docs.map((d) => <button className="media-tile doc" key={d.id} onClick={() => setPreview(d)} style={{ textAlign: 'left', color: 'inherit' }}><div className="docface"><span className="ext">{d.extension.toUpperCase()}</span><span className="small">{d.label ?? d.filename}</span><span className="xsmall muted">{d.classification === 'restricted' ? 'Restricted' : 'Private'}</span></div></button>)}</div>
          </section>
        )}
      </div>
      <Lightbox asset={preview} onClose={() => setPreview(null)} />
    </div>
  );
}

export default function CastingProfile() {
  useDocumentTitle('Casting profile preview');
  const [params] = useSearchParams();
  const { data, isLoading } = useQuery({ queryKey: ['casting-profile'], queryFn: () => get<CastingProfileData>('/hiring/me/casting-profile') });
  if (isLoading) return <PageLoading />;
  if (!data) return <Empty title="Profile unavailable" />;
  return (
    <CastingPortfolio data={data} banner={
      (data.profile as any).castingVisible === false ? (
        <div className="banner">
          <span className="row gap-12"><Icon name="lock" size={20} /><span><strong>Hidden from casting.</strong> You withdrew your Casting Visibility Consent, so casting professionals cannot find or view this profile.</span></span>
          <Link to="/studio/settings" className="btn btn-outline btn-xs">Review consent</Link>
        </div>
      ) :
      <div className="banner">
        <span className="row gap-12"><Icon name="eye" size={20} /><span><strong>This is what casting professionals see.</strong> <span className="hide-mobile">Contact details, private answers and identity documents are never shown.</span></span></span>
        <div className="row gap-8">{params.get('welcome') && <Link to="/studio/register" className="btn btn-primary btn-xs">Register for a role</Link>}<Link to="/studio/profile" className="btn btn-outline btn-xs">Edit profile</Link></div>
      </div>
    } />
  );
}
