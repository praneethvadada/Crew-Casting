/**
 * The current theme shows no website photographs. The admin image library
 * (Admin → Imagery & rights) is kept for later use, and this helper sizes its
 * images; people's own uploads (headshots, galleries) never go through here.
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
