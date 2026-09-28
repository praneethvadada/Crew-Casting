import type { CSSProperties, ReactNode } from 'react';
import { photo, useSiteImages, type SiteSlot } from '../lib/photos';
import { Mark } from './Brand';
import { Photo } from './ui';

/** Camera-viewfinder corner marks laid over a frame (a quiet cinematic cue). */
export function Viewfinder() {
  return <span className="viewfinder" aria-hidden><i /><i /><i /><i /></span>;
}

/** Shown wherever a photograph is not available: a composed ivory frame, never an empty box. */
export function FrameFallback({ className, style, children }: { className?: string; style?: CSSProperties; children?: ReactNode }) {
  return (
    <div className={`frame-fallback ${className ?? ''}`} style={style} aria-hidden={!children}>
      <Viewfinder />
      {children ?? <Mark height={56} />}
    </div>
  );
}

/**
 * A photograph from one of the website's image slots (Admin → Imagery & rights).
 * Renders the typographic fallback when the slot is empty, the licence has
 * expired, or (in production) the slot still holds a temporary placeholder.
 */
export function SitePhoto({ slot, width, className, style, frame = true, priority, fallback }: {
  slot: SiteSlot; width: number; className?: string; style?: CSSProperties; frame?: boolean; priority?: boolean; fallback?: ReactNode;
}) {
  const { data, isLoading } = useSiteImages();
  const img = data?.images?.[slot];
  if (isLoading) return <div className={`photo ${className ?? ''}`} style={style} />;
  if (!img) return fallback === undefined ? <FrameFallback className={className} style={style} /> : <>{fallback}</>;
  return (
    <figure className={`site-photo ${className ?? ''}`} style={style}>
      <Photo src={photo(img.url, width)} alt={img.alt} priority={priority}>{frame && <Viewfinder />}</Photo>
      {img.credit && <figcaption>{img.credit}</figcaption>}
    </figure>
  );
}
