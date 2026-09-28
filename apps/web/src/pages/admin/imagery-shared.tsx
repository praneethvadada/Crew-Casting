import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { FrameFallback } from '../../components/Editorial';
import { Icon } from '../../components/Icon';
import { ErrorNote, Modal, Photo, Spinner, useToast } from '../../components/ui';
import { ApiError, get, patch, post } from '../../lib/api';
import { date } from '../../lib/format';
import { photo } from '../../lib/photos';
import { uploadFile, waitForProcessing } from '../../lib/upload';

/**
 * Image library with rights records (brief: only client-owned, commissioned,
 * properly licensed or approved generated imagery; keep owner, licence source,
 * licence type, creator, restrictions and expiry for every image).
 */
export interface BrandImage {
  id: string; title: string; assetId: string | null; sourceUrl: string | null; url: string; servedUrl: string | null; alt: string;
  origin: Origin | null; copyrightOwner: string | null; licenseSource: string | null; licenseType: string | null; creator: string | null;
  usageRestrictions: string | null; licenseExpiresAt: string | null; creditLine: string | null; rightsDocumentAssetId: string | null;
  isPlaceholder: boolean; status: 'active' | 'archived'; updatedAt: string; issues: Issue[]; usage: { type: string; id: string; name: string }[];
}
export type Origin = 'client_owned' | 'commissioned' | 'licensed_stock' | 'generated' | 'placeholder';
export type Issue = 'placeholder' | 'missing_rights' | 'expired' | 'expiring_soon' | 'no_alt';

export const ORIGINS: [Exclude<Origin, 'placeholder'>, string][] = [
  ['client_owned', 'Client-owned photography'],
  ['commissioned', 'Commissioned — rights assigned or licensed to us'],
  ['licensed_stock', 'Licensed stock — commercial web & marketing rights'],
  ['generated', 'Approved generated imagery'],
];
export const originLabel = (o: Origin | null) => (o === 'placeholder' ? 'Temporary placeholder' : ORIGINS.find(([k]) => k === o)?.[1] ?? 'Not recorded');

const ISSUE: Record<Issue, [string, 'warn' | 'danger' | 'neutral']> = {
  expired: ['Licence expired — not shown', 'danger'],
  missing_rights: ['Rights details missing', 'danger'],
  placeholder: ['Placeholder — hidden in production', 'warn'],
  expiring_soon: ['Licence expires soon', 'warn'],
  no_alt: ['No description for screen readers', 'neutral'],
};

export function RightsStatus({ image }: { image: BrandImage }) {
  const first = (['expired', 'missing_rights', 'placeholder', 'expiring_soon', 'no_alt'] as Issue[]).find((i) => image.issues.includes(i));
  if (!first) return <span className="status ok">Rights recorded</span>;
  const [label, tone] = ISSUE[first];
  return <span className={`status ${tone}`}>{label}</span>;
}

export const useLibrary = (status: 'active' | 'archived' = 'active') =>
  useQuery({ queryKey: ['a-images', status], queryFn: () => get<{ items: BrandImage[]; summary: Record<string, number | boolean> }>(`/hiring/admin/images?status=${status}`) });

export function Thumb({ image, width = 120, ratio = '4/5' }: { image: Pick<BrandImage, 'url'> | null; width?: number; ratio?: string }) {
  return image
    ? <Photo src={photo(image.url, width * 2)} alt="" style={{ width, aspectRatio: ratio, flex: 'none' }} />
    : <FrameFallback style={{ width, aspectRatio: ratio, flex: 'none' }}><Icon name="image" size={24} /></FrameFallback>;
}

type Draft = {
  title: string; alt: string; origin: string; copyrightOwner: string; creator: string; licenseSource: string; licenseType: string;
  usageRestrictions: string; licenseExpiresAt: string; creditLine: string; isPlaceholder: boolean;
};
const toDraft = (i?: BrandImage | null): Draft => ({
  title: i?.title ?? '', alt: i?.alt ?? '', origin: i?.origin && i.origin !== 'placeholder' ? i.origin : '', copyrightOwner: i?.copyrightOwner ?? '',
  creator: i?.creator ?? '', licenseSource: i?.licenseSource ?? '', licenseType: i?.licenseType ?? '', usageRestrictions: i?.usageRestrictions ?? '',
  licenseExpiresAt: i?.licenseExpiresAt?.slice(0, 10) ?? '', creditLine: i?.creditLine ?? '', isPlaceholder: i?.isPlaceholder ?? false,
});

function F({ label, hint, error, full, children }: { label: string; hint?: ReactNode; error?: string; full?: boolean; children: ReactNode }) {
  return (
    <label className={`field ${full ? 'full' : ''} ${error ? 'invalid' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint && <span className="field-help">{hint}</span>}
    </label>
  );
}

/** Create or edit a library image together with its rights record. */
export function ImageEditor({ image, onSaved, onCancel }: { image?: BrandImage | null; onSaved: (img: BrandImage) => void; onCancel?: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [d, setD] = useState<Draft>(() => toDraft(image));
  const [assetId, setAssetId] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(image?.url ?? null);
  const [doc, setDoc] = useState<{ id: string; name: string } | null>(image?.rightsDocumentAssetId ? { id: image.rightsDocumentAssetId, name: 'Rights document on file' } : null);
  const [uploading, setUploading] = useState<'image' | 'doc' | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const imgInput = useRef<HTMLInputElement>(null);
  const docInput = useRef<HTMLInputElement>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const inp = (k: keyof Draft) => ({ value: d[k] as string, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, e.target.value as never) });

  async function pickImage(file: File) {
    setUploading('image'); setError(null);
    try {
      const a = await uploadFile(file, { context: 'site' });
      const ready = await waitForProcessing(a.id);
      if (ready.status !== 'ready') throw new Error(ready.error ?? 'The image could not be processed');
      setAssetId(a.id);
      setPreview(`/api/v1/media/public/assets/${a.id}`);
      if (!d.title) set('title', file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '));
    } catch (e) { setError(e); } finally { setUploading(null); }
  }
  async function pickDoc(file: File) {
    setUploading('doc'); setError(null);
    try {
      const a = await uploadFile(file, { context: 'general', classification: 'private' });
      setDoc({ id: a.id, name: file.name });
    } catch (e) { setError(e); } finally { setUploading(null); }
  }
  async function openDoc() {
    if (!doc) return;
    const { asset } = await get<{ asset: { url?: string; downloadUrl?: string } }>(`/media/assets/${doc.id}`);
    const u = asset.url ?? asset.downloadUrl;
    if (u) window.open(u, '_blank', 'noopener');
  }

  async function save() {
    setBusy(true); setError(null); setFields({});
    const body: Record<string, unknown> = {
      title: d.title, alt: d.alt, copyrightOwner: d.copyrightOwner || null, creator: d.creator || null, licenseSource: d.licenseSource || null,
      licenseType: d.licenseType || null, usageRestrictions: d.usageRestrictions || null, licenseExpiresAt: d.licenseExpiresAt || null,
      creditLine: d.creditLine || null, isPlaceholder: d.isPlaceholder, origin: d.isPlaceholder ? 'placeholder' : d.origin || null,
      rightsDocumentAssetId: doc?.id ?? null,
    };
    if (assetId) body.assetId = assetId;
    try {
      const r = image
        ? await patch<{ image: BrandImage }>(`/hiring/admin/images/${image.id}`, body)
        : await post<{ image: BrandImage }>('/hiring/admin/images', body);
      qc.invalidateQueries({ queryKey: ['a-images'] });
      qc.invalidateQueries({ queryKey: ['a-site-images'] });
      qc.invalidateQueries({ queryKey: ['site-images'] });
      toast(image ? 'Image and rights record saved' : 'Image added to the library');
      onSaved(r.image);
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setFields(e.fields);
      setError(e);
    } finally { setBusy(false); }
  }

  const hasFile = !!(assetId || image);
  return (
    <div className="stack gap-24">
      <div className="row gap-24 wrap" style={{ alignItems: 'flex-start' }}>
        {preview ? <Photo src={photo(preview, 500)} alt="" style={{ width: 180, aspectRatio: '4/5', flex: 'none' }} /> : <FrameFallback style={{ width: 180, aspectRatio: '4/5', flex: 'none' }}><Icon name="image" size={28} /></FrameFallback>}
        <div className="stack gap-12 grow" style={{ minWidth: 220 }}>
          <p className="muted">Upload the approved file. Licensed images are stored with us — never linked from another website.</p>
          <div className="row gap-12 wrap">
            <button type="button" className="btn btn-dark btn-sm" onClick={() => imgInput.current?.click()} disabled={!!uploading}>
              {uploading === 'image' ? <><Spinner size={16} /> Processing…</> : <><Icon name="upload" size={16} /> {hasFile ? 'Replace file' : 'Upload image'}</>}
            </button>
          </div>
          {fields.assetId && <span className="field-error">{fields.assetId}</span>}
          {fields.sourceUrl && <span className="field-error">{fields.sourceUrl}</span>}
          <input ref={imgInput} type="file" accept=".jpg,.jpeg,.png,.webp" hidden onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; if (x) pickImage(x); }} />
        </div>
      </div>

      <div className="form-grid">
        <F label="Title" error={fields.title} full><input className="input" {...inp('title')} placeholder="e.g. Soundstage, Pinewood Toronto — March shoot" /></F>
        <F label="Description for screen readers" hint="What the photograph shows, in one sentence." full><input className="input" {...inp('alt')} /></F>
      </div>

      <section className="stack gap-16">
        <div className="stack gap-4"><h3 className="title">Rights record</h3><p className="muted small">Keep the evidence that Canada Casting Studio may use this image commercially.</p></div>
        <label className="switch"><input type="checkbox" checked={d.isPlaceholder} onChange={(e) => set('isPlaceholder', e.target.checked)} /><span className="track" /> Temporary placeholder — never shown in production</label>
        {!d.isPlaceholder && (
          <div className="form-grid">
            <F label="Where the image comes from" error={fields.origin} full>
              <select className="select" {...inp('origin')}><option value="">Choose…</option>{ORIGINS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </F>
            <F label="Copyright owner" error={fields.copyrightOwner}><input className="input" {...inp('copyrightOwner')} placeholder="e.g. Canada Casting Studio Inc." /></F>
            <F label="Photographer / creator"><input className="input" {...inp('creator')} /></F>
            <F label="Licence type" error={fields.licenseType}><input className="input" {...inp('licenseType')} placeholder="e.g. Royalty-free, commercial web & marketing" /></F>
            <F label="Licence source" hint="Agency, contract or agreement reference."><input className="input" {...inp('licenseSource')} /></F>
            <F label="Licence expires" hint="Leave empty if perpetual. Expired images stop showing automatically."><input className="input" type="date" {...inp('licenseExpiresAt')} /></F>
            <F label="Public credit (optional)" hint="Shown under the photograph."><input className="input" {...inp('creditLine')} placeholder="Photograph: Name" /></F>
            <F label="Usage restrictions" full><textarea className="textarea" rows={3} {...inp('usageRestrictions')} placeholder="e.g. Web and social only; not for print advertising" /></F>
            <div className="field full">
              <span className="field-label">Licence or release document</span>
              <div className="row gap-12 wrap">
                {doc ? <><span className="row gap-8"><Icon name="doc" size={18} />{doc.name}</span><button type="button" className="link" onClick={openDoc}>Open</button><button type="button" className="btn btn-ghost btn-xs" onClick={() => setDoc(null)}>Remove</button></> : <span className="muted">No document on file</span>}
                <button type="button" className="btn btn-outline btn-xs" onClick={() => docInput.current?.click()} disabled={!!uploading}>{uploading === 'doc' ? <Spinner size={14} /> : doc ? 'Replace' : 'Upload PDF'}</button>
              </div>
              <input ref={docInput} type="file" accept=".pdf,.doc,.docx" hidden onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; if (x) pickDoc(x); }} />
            </div>
          </div>
        )}
      </section>

      <ErrorNote error={error} />
      <div className="row gap-12">
        <button type="button" className="btn btn-gold" onClick={save} disabled={busy || !!uploading || (!hasFile && !image)}>{busy ? <Spinner size={16} /> : image ? 'Save' : 'Add to library'}</button>
        {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  );
}

/** Choose an image from the library (or add a new one) for a role, casting call or website slot. */
export function ImagePicker({ open, onClose, onPick, title = 'Choose a photograph' }: { open: boolean; onClose: () => void; onPick: (img: BrandImage) => void; title?: string }) {
  const lib = useLibrary('active');
  const [adding, setAdding] = useState(false);
  const close = () => { setAdding(false); onClose(); };
  return (
    <Modal open={open} onClose={close} title={adding ? 'Add an image' : title} eyebrow="Image library" wide>
      {adding ? (
        <ImageEditor onSaved={(img) => { setAdding(false); onPick(img); }} onCancel={() => setAdding(false)} />
      ) : (
        <div className="stack gap-20">
          <div className="row between wrap gap-12">
            <p className="muted">Only images with a rights record should be used on the website. <Link to="/admin/imagery" className="link" onClick={close}>Manage the library</Link></p>
            <button className="btn btn-dark btn-sm" onClick={() => setAdding(true)}><Icon name="plus" size={16} /> Add new image</button>
          </div>
          {lib.isLoading && <Spinner />}
          <div className="picker-grid">
            {lib.data?.items.map((img) => (
              <button key={img.id} className="picker-item" onClick={() => onPick(img)}>
                <Photo src={photo(img.url, 400)} alt="" style={{ aspectRatio: '4/5' }} />
                <strong>{img.title}</strong>
                <RightsStatus image={img} />
              </button>
            ))}
          </div>
          {lib.data?.items.length === 0 && <p className="muted">The library is empty. Add the first approved image.</p>}
        </div>
      )}
    </Modal>
  );
}

/** Cover-image field for role and casting-call editors. */
export function CoverField({ imageId, imageUrl, onChange, hint }: { imageId: string | null; imageUrl: string | null; onChange: (img: BrandImage | null) => void; hint: ReactNode }) {
  const [open, setOpen] = useState(false);
  const lib = useLibrary('active');
  const current = lib.data?.items.find((i) => i.id === imageId) ?? null;
  const shownUrl = current?.url ?? imageUrl;
  return (
    <div className="row gap-24 wrap" style={{ alignItems: 'flex-start' }}>
      <Thumb image={shownUrl ? { url: shownUrl } : null} width={180} />
      <div className="stack gap-12 grow" style={{ minWidth: 240 }}>
        <p className="muted">{hint}</p>
        {current && (
          <div className="stack gap-4">
            <strong>{current.title}</strong>
            <span className="small muted">{originLabel(current.origin)}{current.licenseExpiresAt ? ` · licence until ${date(current.licenseExpiresAt)}` : ''}</span>
            <RightsStatus image={current} />
          </div>
        )}
        <div className="row gap-12 wrap">
          <button type="button" className="btn btn-dark btn-sm" onClick={() => setOpen(true)}><Icon name="image" size={16} /> {imageId ? 'Change image' : 'Choose from library'}</button>
          {imageId && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>Remove</button>}
        </div>
      </div>
      <ImagePicker open={open} onClose={() => setOpen(false)} onPick={(img) => { setOpen(false); onChange(img); }} />
    </div>
  );
}
