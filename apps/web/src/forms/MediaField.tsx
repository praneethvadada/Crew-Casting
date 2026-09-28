import { getFieldType, type FormField } from '@ccs/shared/form-engine';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { AssetThumb, Lightbox } from '../components/Media';
import { useToast } from '../components/ui';
import { del } from '../lib/api';
import { bytes } from '../lib/format';
import { fetchAssets, uploadFile, waitForProcessing, type Asset, type UploadOptions } from '../lib/upload';

export interface UploadContext { context: UploadOptions['context']; registrationId?: string }

interface Item { key: string; asset?: Asset; file?: File; progress?: number; phase: 'uploading' | 'processing' | 'ready' | 'failed'; error?: string }

/**
 * Professional media management for a form field: drag-and-drop upload
 * straight to S3, progress → processing → ready states, previews, replace,
 * reorder (drag or keyboard) and removal.
 */
export function MediaField({ field, value, onChange, upload, disabled }: { field: FormField; value: unknown; onChange: (ids: string[]) => void; upload: UploadContext; disabled?: boolean }) {
  const def = getFieldType(field.type)?.media!;
  const ids = Array.isArray(value) ? (value as string[]) : [];
  const accept = (field.media?.accept?.length ? field.media.accept : def.defaultAccept).map((x) => x.toLowerCase());
  const maxMb = field.media?.maxSizeMb ?? def.defaultMaxSizeMb;
  const maxFiles = def.multiple ? field.media?.maxFiles ?? 10 : 1;
  const toast = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const [preview, setPreview] = useState<Asset | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const replacing = useRef<string | null>(null);
  const idsRef = useRef(ids);
  idsRef.current = ids;

  // Hydrate existing assets.
  useEffect(() => {
    const known = new Set(items.filter((i) => i.asset).map((i) => i.asset!.id));
    const missing = ids.filter((id) => !known.has(id));
    if (!missing.length) return;
    fetchAssets(missing).then((assets) => {
      setItems((cur) => {
        const byId = new Map(assets.map((a) => [a.id, a]));
        const next = [...cur];
        for (const id of missing) if (byId.has(id) && !next.some((i) => i.asset?.id === id)) {
          const a = byId.get(id)!;
          next.push({ key: id, asset: a, phase: a.status === 'ready' ? 'ready' : a.status === 'processing' ? 'processing' : a.status === 'failed' || a.status === 'rejected' ? 'failed' : 'ready', error: a.error ?? undefined });
        }
        return next;
      });
      for (const a of assets) if (a.status === 'processing') track(a.id, a.id);
    }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join(',')]);

  // Keep display order in sync with value order.
  const ordered = [
    ...ids.map((id) => items.find((i) => i.asset?.id === id)).filter(Boolean) as Item[],
    ...items.filter((i) => !i.asset || !ids.includes(i.asset.id)).filter((i) => i.phase === 'uploading' || i.phase === 'failed'),
  ];

  const patch = (key: string, p: Partial<Item>) => setItems((cur) => cur.map((i) => (i.key === key ? { ...i, ...p } : i)));

  const track = useCallback((key: string, id: string) => {
    waitForProcessing(id, (a) => patch(key, { asset: a })).then((a) => {
      patch(key, { asset: a, phase: a.status === 'ready' ? 'ready' : 'failed', error: a.error ?? undefined });
      if (a.status !== 'ready') {
        toast(a.error ?? `${a.filename} could not be processed`, 'error');
        onChange(idsRef.current.filter((x) => x !== id));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function validate(file: File): string | null {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!accept.includes(ext)) return `${file.name}: allowed formats are ${accept.map((a) => a.toUpperCase()).join(', ')}`;
    if (file.size > maxMb * 1024 * 1024) return `${file.name} is larger than ${maxMb} MB`;
    return null;
  }

  async function addFiles(list: FileList | File[]) {
    let files = Array.from(list);
    const replaceId = replacing.current;
    replacing.current = null;
    const room = replaceId ? 1 : maxFiles - ids.length;
    if (room <= 0) { toast(`You can upload up to ${maxFiles} file${maxFiles === 1 ? '' : 's'} here. Remove one first.`, 'error'); return; }
    if (files.length > room) { toast(`Only ${room} more file${room === 1 ? '' : 's'} can be added here.`, 'error'); files = files.slice(0, room); }
    for (const f of files) {
      const err = validate(f);
      if (err) { toast(err, 'error'); continue; }
      const key = `u-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      setItems((cur) => [...cur, { key, file: f, progress: 0, phase: 'uploading' }]);
      try {
        const asset = await uploadFile(f, { ...upload, fieldKey: field.key, onProgress: (p) => patch(key, { progress: p }) });
        patch(key, { asset, phase: asset.status === 'ready' ? 'ready' : 'processing', progress: 1 });
        let next = [...idsRef.current];
        if (replaceId) {
          next = next.map((x) => (x === replaceId ? asset.id : x));
          setItems((cur) => cur.filter((i) => i.asset?.id !== replaceId));
          del(`/media/assets/${replaceId}`).catch(() => undefined);
        } else next = def.multiple ? [...next, asset.id] : [asset.id];
        if (!def.multiple && ids[0] && ids[0] !== asset.id && !replaceId) { setItems((cur) => cur.filter((i) => i.asset?.id !== ids[0])); }
        onChange(next);
        if (asset.status !== 'ready') track(key, asset.id);
      } catch (e) {
        patch(key, { phase: 'failed', error: (e as Error).message });
      }
    }
  }

  function remove(item: Item) {
    setItems((cur) => cur.filter((i) => i.key !== item.key));
    if (item.asset) {
      onChange(ids.filter((x) => x !== item.asset!.id));
      del(`/media/assets/${item.asset.id}`).catch(() => undefined);
    }
  }

  function move(id: string, dir: -1 | 1) {
    const i = ids.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    const next = [...ids];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  }

  function dropOn(targetId: string) {
    if (!dragKey || dragKey === targetId) return;
    const next = ids.filter((x) => x !== dragKey);
    next.splice(next.indexOf(targetId) + (ids.indexOf(dragKey) < ids.indexOf(targetId) ? 1 : 0), 0, dragKey);
    onChange(next);
  }

  const full = ids.length >= maxFiles;
  const noun = def.category === 'any' ? 'files' : def.category === 'image' ? (def.multiple ? 'photographs' : 'photograph') : def.category === 'video' ? (def.multiple ? 'videos' : 'video') : def.category === 'pdf' ? 'PDF' : 'documents';

  return (
    <div className="media-field">
      {ordered.length > 0 && (
        <div className="media-grid">
          {ordered.map((item, k) => {
            const a = item.asset;
            const isDoc = a && (a.category === 'pdf' || a.category === 'document');
            return (
              <div
                key={item.key}
                className={`media-tile ${isDoc ? 'doc' : ''} ${dragKey === a?.id ? 'dragging' : ''} ${dropKey === a?.id && dragKey !== a?.id ? 'drop-target' : ''}`}
                draggable={!!a && def.multiple && !disabled}
                onDragStart={() => a && setDragKey(a.id)}
                onDragEnd={() => { setDragKey(null); setDropKey(null); }}
                onDragOver={(e) => { if (dragKey && a) { e.preventDefault(); setDropKey(a.id); } }}
                onDrop={(e) => { if (dragKey && a) { e.preventDefault(); e.stopPropagation(); dropOn(a.id); setDragKey(null); setDropKey(null); } }}
              >
                {a && item.phase !== 'uploading' && <AssetThumb asset={a} />}
                {def.multiple && a && <span className="order">{String(k + 1).padStart(2, '0')}</span>}
                {item.phase === 'uploading' && (
                  <div className="state"><span className="small">{item.file?.name}</span><div className="bar"><span style={{ width: `${Math.round((item.progress ?? 0) * 100)}%` }} /></div><span className="xsmall">Uploading · {Math.round((item.progress ?? 0) * 100)}%</span></div>
                )}
                {item.phase === 'processing' && <div className="state"><span className="spinner" /><span className="xsmall">{a?.category === 'video' ? 'Preparing streaming versions…' : 'Processing…'}</span></div>}
                {item.phase === 'failed' && <div className="state failed"><Icon name="alert" /><span className="xsmall">{item.error ?? 'Upload failed'}</span><button type="button" className="btn btn-xs btn-outline" onClick={() => remove(item)}>Dismiss</button></div>}
                {a && item.phase === 'ready' && (
                  <div className="overlay">
                    <div className="actions">
                      {def.multiple && <button type="button" onClick={() => move(a.id, -1)} aria-label="Move earlier" disabled={k === 0}><Icon name="arrowLeft" size={14} /></button>}
                      {def.multiple && <button type="button" onClick={() => move(a.id, 1)} aria-label="Move later" disabled={k === ids.length - 1}><Icon name="arrow" size={14} /></button>}
                      <button type="button" onClick={() => setPreview(a)} aria-label="Preview"><Icon name="eye" size={14} /></button>
                      {!disabled && <button type="button" onClick={() => { replacing.current = a.id; input.current?.click(); }} aria-label="Replace"><Icon name="refresh" size={14} /></button>}
                      {!disabled && <button type="button" onClick={() => remove(item)} aria-label="Remove"><Icon name="trash" size={14} /></button>}
                    </div>
                    <span className="name">{a.filename}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {!full && !disabled && (
        <div
          className={`dropzone ${over ? 'over' : ''}`}
          role="button" tabIndex={0}
          onClick={() => input.current?.click()}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.current?.click())}
          onDragOver={(e) => { if (!dragKey) { e.preventDefault(); setOver(true); } }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); }}
        >
          <span className="aperture"><Icon name={def.category === 'video' ? 'video' : def.category === 'image' ? 'camera' : 'doc'} size={22} /></span>
          <div className="stack gap-4">
            <span className="dz-title">{ids.length ? `Add ${def.multiple ? 'more ' : ''}${noun}` : `Upload ${noun}`}</span>
            <span className="small muted">Drag and drop, or <span className="link">browse your device</span></span>
            <div className="media-limits"><span>{accept.map((x) => x.toUpperCase()).join(' · ')}</span><span>Up to {maxMb >= 1024 ? `${maxMb / 1024} GB` : `${maxMb} MB`} each</span>{def.multiple && <span>{ids.length} / {maxFiles}</span>}</div>
          </div>
        </div>
      )}
      <input ref={input} type="file" hidden multiple={def.multiple} accept={accept.map((x) => `.${x}`).join(',')} onChange={(e) => { if (e.target.files?.length) addFiles(e.target.files); e.target.value = ''; }} />
      <Lightbox asset={preview} onClose={() => setPreview(null)} />
    </div>
  );
}

export { bytes };
