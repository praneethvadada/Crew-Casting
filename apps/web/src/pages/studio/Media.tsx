import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { AssetThumb, Lightbox } from '../../components/Media';
import { Confirm, Empty, PageLoading, Status, useToast } from '../../components/ui';
import { del, get } from '../../lib/api';
import { bytes } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';
import type { Asset } from '../../lib/upload';

const FILTERS = [['', 'All'], ['image', 'Photographs'], ['video', 'Video'], ['pdf', 'PDFs'], ['document', 'Documents']] as const;

export default function Media() {
  useDocumentTitle('Media library');
  const [cat, setCat] = useState('');
  const [preview, setPreview] = useState<Asset | null>(null);
  const [remove, setRemove] = useState<Asset | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['my-assets', cat], queryFn: () => get<{ items: Asset[]; usage: { bytes: number; files: number; maxFiles: number } }>(`/media/me/assets${cat ? `?category=${cat}` : ''}`) });
  return (
    <div className="container">
      <div className="page-head">
        <div className="stack"><span className="eyebrow">Your media</span><h1 className="display-l">Media library</h1><p className="lede">Every photograph, reel and document you’ve uploaded. Add media from your profile or a role registration.</p></div>
        {data && <div className="stack gap-4" style={{ alignItems: 'flex-end' }}><span className="display-s num">{data.usage.files}<span className="small muted"> / {data.usage.maxFiles} files</span></span><span className="small muted">{bytes(data.usage.bytes)} stored securely</span></div>}
      </div>
      <div className="tabs" style={{ marginBottom: 28 }}>
        {FILTERS.map(([v, l]) => <button key={v} className={cat === v ? 'on' : ''} onClick={() => setCat(v)}>{l}</button>)}
      </div>
      {isLoading ? <PageLoading /> : !data?.items.length ? (
        <Empty icon="camera" title="Nothing here yet">Upload your headshot, portfolio and reels from your Master Profile.</Empty>
      ) : (
        <div className="media-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
          {data.items.map((a) => (
            <div className={`media-tile ${a.category === 'pdf' || a.category === 'document' ? 'doc' : ''}`} key={a.id} style={{ cursor: 'default' }}>
              {a.status === 'ready' ? <AssetThumb asset={a} /> : <div className={`state ${a.status === 'failed' || a.status === 'rejected' ? 'failed' : ''}`}><Status status={a.status} /><span className="xsmall">{a.error ?? a.filename}</span></div>}
              <div className="overlay">
                <div className="actions">
                  {a.status === 'ready' && <button onClick={() => setPreview(a)} aria-label="Preview"><Icon name="eye" size={14} /></button>}
                  <button onClick={() => setRemove(a)} aria-label="Delete"><Icon name="trash" size={14} /></button>
                </div>
                <div className="stack gap-4"><span className="name">{a.filename}</span><span className="xsmall" style={{ color: 'var(--ink-2)' }}>{a.classification === 'public' ? 'Casting-visible' : a.classification === 'private' ? 'Private' : 'Restricted'} · {bytes(a.sizeBytes)}</span></div>
              </div>
            </div>
          ))}
        </div>
      )}
      <Lightbox asset={preview} onClose={() => setPreview(null)} />
      <Confirm open={!!remove} title="Delete this file?" danger confirmLabel="Delete" onClose={() => setRemove(null)}
        body="It will be removed from your profile and any registration that uses it. This cannot be undone."
        onConfirm={async () => { await del(`/media/assets/${remove!.id}`); setRemove(null); toast('File deleted'); qc.invalidateQueries({ queryKey: ['my-assets'] }); }} />
    </div>
  );
}
