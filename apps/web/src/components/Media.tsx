import Hls from 'hls.js';
import { useEffect, useRef, useState } from 'react';
import { tokenStore } from '../lib/api';
import { bytes } from '../lib/format';
import type { Asset } from '../lib/upload';
import { Icon } from './Icon';

/** Adaptive (HLS) playback: hls.js picks 360p–1080p from measured bandwidth. */
export function VideoPlayer({ asset, autoPlay = false }: { asset: Asset; autoPlay?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [level, setLevel] = useState<string | null>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (asset.hlsUrl) {
      if (Hls.isSupported()) {
        const hls = new Hls({
          // Playlists come from our API (need the session token); segments are presigned S3 URLs.
          xhrSetup: (xhr, url) => { if (url.includes('/api/v1/')) xhr.setRequestHeader('Authorization', `Bearer ${tokenStore.get()}`); },
          capLevelToPlayerSize: true,
        });
        hls.loadSource(asset.hlsUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.LEVEL_SWITCHED, (_e, d) => setLevel(hls.levels[d.level]?.height ? `${hls.levels[d.level].height}p` : null));
        return () => hls.destroy();
      }
    } else if (asset.url) {
      video.src = asset.url;
    }
  }, [asset.hlsUrl, asset.url]);
  return (
    <div className="player">
      <video ref={ref} controls playsInline autoPlay={autoPlay} poster={asset.posterUrl} preload="metadata" />
      {level && <span className="q">{level} · ADAPTIVE</span>}
    </div>
  );
}

export function Lightbox({ asset, onClose }: { asset: Asset | null; onClose: () => void }) {
  useEffect(() => {
    if (!asset) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [asset, onClose]);
  if (!asset) return null;
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={asset.filename}>
      <header>
        <div className="stack gap-4"><span>{asset.label || asset.filename}</span><span className="xsmall" style={{ opacity: .75 }}>{asset.extension.toUpperCase()} · {bytes(asset.sizeBytes)}{asset.width ? ` · ${asset.width}×${asset.height}` : ''}</span></div>
        <div className="row gap-8">
          {asset.downloadUrl && <a className="btn btn-outline btn-sm" href={asset.downloadUrl}>Download</a>}
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close"><Icon name="close" size={22} /></button>
        </div>
      </header>
      <div className="stage" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {asset.category === 'image' && <img src={asset.variants?.large ?? asset.url} alt={asset.label ?? ''} />}
        {asset.category === 'video' && <div style={{ width: 'min(1200px, 100%)' }}><VideoPlayer asset={asset} autoPlay /></div>}
        {asset.category === 'pdf' && asset.url && <iframe src={asset.url} title={asset.filename} />}
        {asset.category === 'document' && <div className="empty"><Icon name="doc" size={40} /><p>Preview is not available for this document type.</p>{asset.downloadUrl && <a className="btn btn-primary" href={asset.downloadUrl}>Download {asset.extension.toUpperCase()}</a>}</div>}
      </div>
    </div>
  );
}

export function AssetThumb({ asset }: { asset: Asset }) {
  if (asset.category === 'image' && asset.thumbUrl) return <img src={asset.variants?.small ?? asset.thumbUrl} alt={asset.label ?? ''} />;
  if (asset.category === 'video') return (<>{asset.posterUrl || asset.thumbUrl ? <img src={asset.posterUrl ?? asset.thumbUrl} alt="" /> : <div className="docface"><Icon name="video" size={26} /></div>}<span className="play"><Icon name="play" size={18} /></span></>);
  return (
    <div className="docface">
      <span className="ext">{asset.extension.toUpperCase()}</span>
      <span className="small" style={{ wordBreak: 'break-word' }}>{asset.label || asset.filename}</span>
      <span className="xsmall muted">{bytes(asset.sizeBytes)}</span>
    </div>
  );
}
