import type { DataClassification, MediaCategory } from '@ccs/shared';

/** Platform-wide ceilings. Individual form fields may be stricter. */
export const CATEGORY_RULES: Record<MediaCategory, { ext: string[]; mime: string[]; maxBytes: number }> = {
  image: { ext: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'], mime: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'], maxBytes: 25 * 1024 ** 2 },
  video: { ext: ['mp4', 'mov', 'm4v', 'webm'], mime: ['video/mp4', 'video/quicktime', 'video/x-m4v', 'video/webm'], maxBytes: 2 * 1024 ** 3 },
  pdf: { ext: ['pdf'], mime: ['application/pdf'], maxBytes: 50 * 1024 ** 2 },
  document: {
    ext: ['pdf', 'doc', 'docx', 'txt', 'rtf', 'odt'],
    mime: ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain', 'application/rtf', 'text/rtf', 'application/vnd.oasis.opendocument.text'],
    maxBytes: 25 * 1024 ** 2,
  },
};

/** What the file's *content* (magic bytes) may be for each category. */
export const DETECTED_OK: Record<MediaCategory, string[]> = {
  image: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/avif'],
  video: ['video/mp4', 'video/quicktime', 'video/x-m4v', 'video/webm', 'video/matroska', 'video/x-matroska'],
  pdf: ['application/pdf'],
  document: ['application/pdf', 'application/x-cfb', 'application/zip', 'application/rtf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.oasis.opendocument.text', 'text/plain'],
};

export function categorize(ext: string, mime: string): MediaCategory | null {
  if (CATEGORY_RULES.image.ext.includes(ext) && mime.startsWith('image/')) return 'image';
  if (CATEGORY_RULES.video.ext.includes(ext) && mime.startsWith('video/')) return 'video';
  if (ext === 'pdf') return 'pdf';
  if (CATEGORY_RULES.document.ext.includes(ext)) return 'document';
  return null;
}

export function defaultClassification(category: MediaCategory, context: string): DataClassification {
  if (context === 'identity') return 'restricted';
  if (context === 'role' || context === 'requirement' || context === 'site') return 'public';
  return category === 'image' || category === 'video' ? 'public' : 'private';
}
