import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { AssetThumb, Lightbox } from '../../components/Media';
import { Confirm, Empty, PageLoading, Status, useToast } from '../../components/ui';
import { del, get } from '../../lib/api';
import { bytes } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';
import { useCastingRoles } from '../../lib/features';
import { uploadFile, type Asset } from '../../lib/upload';

/** A reel is a short video the member marks as a reel; it is stored as a video with this label prefix. */
const REEL_PREFIX = 'Reel · ';
const isReel = (a: Asset) => a.category === 'video' && !!a.label?.startsWith(REEL_PREFIX);

type Kind = 'image' | 'video' | 'reel';
const KINDS: { kind: Kind; title: string; text: string; icon: string; accept: string; button: string }[] = [
  { kind: 'image', title: 'Images', text: 'Headshots and full-length photos', icon: 'image', accept: 'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif', button: 'Upload images' },
  { kind: 'video', title: 'Videos', text: 'Showreels and self-tapes', icon: 'video', accept: 'video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.m4v,.webm', button: 'Upload videos' },
  { kind: 'reel', title: 'Reels', text: 'Short vertical clips', icon: 'reel', accept: 'video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.m4v,.webm', button: 'Upload reels' },
];

const FILTERS = [['', 'All'], ['image', 'Images'], ['video', 'Videos'], ['reel', 'Reels'], ['document', 'Documents']] as const;

export default function Media() {
  const { on: rolesOn } = useCastingRoles();
  useDocumentTitle('Portfolio');
  const [params, setParams] = useSearchParams();
  const add = params.get('add') as Kind | null;
  const q = (params.get('q') ?? '').trim().toLowerCase();
  const [cat, setCat] = useState(['image', 'video', 'reel', 'document'].includes(params.get('show') ?? '') ? params.get('show')! : '');
  const [preview, setPreview] = useState<Asset | null>(null);
  const [remove, setRemove] = useState<Asset | null>(null);
  const [busy, setBusy] = useState<Kind | null>(null);
  const [progress, setProgress] = useState(0);
  const qc = useQueryClient();
  const toast = useToast();
  const refs = useRef<Record<Kind, HTMLInputElement | null>>({ image: null, video: null, reel: null });
  const { data, isLoading } = useQuery({
    queryKey: ['my-assets'],
    queryFn: () => get<{ items: Asset[]; usage: { bytes: number; files: number; maxFiles: number } }>('/media/me/assets'),
    refetchInterval: (query) => (query.state.data?.items.some((a) => ['pending_upload', 'uploaded', 'processing'].includes(a.status)) ? 4000 : false),
  });

  // The "Upload …" tabs in the header land here with ?add=image|video|reel: bring that card into view.
  useEffect(() => {
    if (!add) return;
    document.getElementById(`add-${add}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    refs.current[add]?.closest('button')?.focus?.();
  }, [add]);

  const items = useMemo(() => {
    let list = data?.items ?? [];
    if (cat === 'image') list = list.filter((a) => a.category === 'image');
    else if (cat === 'video') list = list.filter((a) => a.category === 'video' && !isReel(a));
    else if (cat === 'reel') list = list.filter(isReel);
    else if (cat === 'document') list = list.filter((a) => a.category === 'pdf' || a.category === 'document');
    if (q) list = list.filter((a) => `${a.label ?? ''} ${a.filename}`.toLowerCase().includes(q));
    return list;
  }, [data, cat, q]);

  const onPick = async (kind: Kind, files: FileList | null) => {
    if (!files?.length) return;
    setBusy(kind);
    let ok = 0;
    for (const file of Array.from(files)) {
      try {
        setProgress(0);
        await uploadFile(file, { context: 'general', label: kind === 'reel' ? `${REEL_PREFIX}${file.name}` : undefined, onProgress: setProgress });
        ok++;
      } catch (e: any) {
        toast(`${file.name}: ${e?.message ?? 'upload failed'}`);
      }
    }
    setBusy(null);
    if (ok) { toast(ok === 1 ? 'Uploaded. We are preparing it now.' : `${ok} files uploaded. We are preparing them now.`); qc.invalidateQueries({ queryKey: ['my-assets'] }); }
    const next = new URLSearchParams(params); next.delete('add'); setParams(next, { replace: true });
  };

  return (
    <div className="container">
      <div className="page-head">
        <div className="stack"><span className="eyebrow">Your work</span><h1 className="display-l">Portfolio</h1><p className="lede">Your images, videos and reels in one place. You choose what casting teams can see.</p></div>
        {data && <div className="stack gap-4" style={{ alignItems: 'flex-end' }}><span className="display-s num">{data.usage.files}<span className="small muted"> / {data.usage.maxFiles} files</span></span><span className="small muted">{bytes(data.usage.bytes)} stored securely in Canada</span></div>}
      </div>

      <div className="upload-cards">
        {KINDS.map((k) => (
          <div key={k.kind} id={`add-${k.kind}`} className={`upload-card ${add === k.kind ? 'hl' : ''}`}>
            <span className="icon-tile"><Icon name={k.icon} size={26} /></span>
            <div className="stack gap-4"><h2 className="title">{k.title}</h2><p className="muted">{k.text}</p></div>
            <input ref={(el) => { refs.current[k.kind] = el; }} type="file" accept={k.accept} multiple hidden onChange={(e) => { onPick(k.kind, e.target.files); e.target.value = ''; }} />
            <button className="btn btn-primary" disabled={!!busy} onClick={() => refs.current[k.kind]?.click()}>
              {busy === k.kind ? `Uploading… ${Math.round(progress * 100)}%` : <><Icon name="upload" size={18} /> {k.button}</>}
            </button>
          </div>
        ))}
      </div>

      <div className="tabs" style={{ margin: '36px 0 28px' }}>
        {FILTERS.map(([v, l]) => <button key={v} className={cat === v ? 'on' : ''} onClick={() => setCat(v)}>{l}</button>)}
      </div>
      {q && <p className="muted" style={{ marginBottom: 16 }}>Showing results for “{params.get('q')}”. <button className="link" onClick={() => { const n = new URLSearchParams(params); n.delete('q'); setParams(n, { replace: true }); }}>Clear search</button></p>}
      {isLoading ? <PageLoading /> : !items.length ? (
        <Empty icon="camera" title={q ? 'No matches' : 'Nothing here yet'}>{q ? 'Try a different word, or clear the search.' : 'Upload your first images, videos or reels with the buttons above.'}</Empty>
      ) : (
        <div className="media-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
          {items.map((a) => (
            <div className={`media-tile ${a.category === 'pdf' || a.category === 'document' ? 'doc' : ''}`} key={a.id} style={{ cursor: 'default' }}>
              {a.status === 'ready' ? <AssetThumb asset={a} /> : <div className={`state ${a.status === 'failed' || a.status === 'rejected' ? 'failed' : ''}`}><Status status={a.status} /><span className="xsmall">{a.error ?? a.filename}</span></div>}
              <div className="overlay">
                <div className="actions">
                  {a.status === 'ready' && <button onClick={() => setPreview(a)} aria-label="Preview"><Icon name="eye" size={14} /></button>}
                  <button onClick={() => setRemove(a)} aria-label="Delete"><Icon name="trash" size={14} /></button>
                </div>
                <div className="stack gap-4"><span className="name">{isReel(a) ? a.label!.slice(REEL_PREFIX.length) : a.filename}</span><span className="xsmall" style={{ color: 'var(--ink-2)' }}>{isReel(a) ? 'Reel · ' : ''}{a.classification === 'public' ? 'Casting-visible' : a.classification === 'private' ? 'Private' : 'Restricted'} · {bytes(a.sizeBytes)}</span></div>
              </div>
            </div>
          ))}
        </div>
      )}
      <Lightbox asset={preview} onClose={() => setPreview(null)} />
      <Confirm open={!!remove} title="Delete this file?" danger confirmLabel="Delete" onClose={() => setRemove(null)}
        body={rolesOn ? 'It will be removed from your profile and any registration that uses it. This cannot be undone.' : 'It will be removed from your profile. This cannot be undone.'}
        onConfirm={async () => { await del(`/media/assets/${remove!.id}`); setRemove(null); toast('File deleted'); qc.invalidateQueries({ queryKey: ['my-assets'] }); }} />
    </div>
  );
}
