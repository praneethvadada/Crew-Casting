import { useQuery } from '@tanstack/react-query';
import { get } from './api';

/**
 * Photography is never hard-coded in the web app. Every photograph comes from
 * the admin-managed image library (Admin → Imagery & rights), which keeps the
 * rights record for each image; the server only serves images that are within
 * licence, and never serves temporary placeholders in production.
 */

const VARIANTS: [number, string][] = [[360, 'thumb'], [720, 'small'], [1400, 'medium'], [Infinity, 'large']];

/** Sizes a library image URL for the width it is displayed at. */
export const photo = (url: string | null | undefined, w: number): string => {
  if (!url) return '';
  if (url.includes('images.unsplash.com')) return url.replace(/w=\d+/, `w=${w}`);
  if (url.startsWith('/api/v1/media/public/assets/') && !url.includes('?')) {
    return `${url}?variant=${VARIANTS.find(([max]) => w <= max)![1]}`;
  }
  return url;
};

export type SiteSlot = 'home.hero' | 'home.feature' | 'home.closing';
export interface SiteImage { url: string; alt: string; credit: string | null }

export const useSiteImages = () =>
  useQuery({
    queryKey: ['site-images'],
    queryFn: () => get<{ images: Partial<Record<SiteSlot, SiteImage | null>> }>('/hiring/site/images'),
    staleTime: 5 * 60_000,
  });
