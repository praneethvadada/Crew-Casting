import { api, post } from './api';

export interface Asset {
  id: string; category: 'image' | 'video' | 'pdf' | 'document'; classification: 'public' | 'private' | 'restricted';
  status: 'pending_upload' | 'uploaded' | 'processing' | 'ready' | 'failed' | 'rejected' | 'locked';
  filename: string; mimeType: string; extension: string; sizeBytes: number; label?: string | null; fieldKey?: string | null;
  url?: string; thumbUrl?: string; posterUrl?: string; hlsUrl?: string; downloadUrl?: string; variants?: Record<string, string>;
  width?: number; height?: number; durationSec?: number | null; error?: string | null; approved?: boolean; context?: string; createdAt?: string;
}

export interface UploadOptions {
  context: 'profile' | 'registration' | 'general' | 'identity' | 'role' | 'requirement' | 'site';
  registrationId?: string;
  fieldKey?: string;
  classification?: 'public' | 'private' | 'restricted';
  label?: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

const MIME_FALLBACK: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
  mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm', pdf: 'application/pdf',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain', rtf: 'application/rtf', odt: 'application/vnd.oasis.opendocument.text',
};

/** Request a presigned URL, PUT the bytes straight to S3 (with progress), then confirm. */
export async function uploadFile(file: File, o: UploadOptions): Promise<Asset> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const mimeType = file.type || MIME_FALLBACK[ext] || 'application/octet-stream';
  const { asset, upload } = await post<{ asset: Asset; upload: { url: string; method: string; headers: Record<string, string> } }>('/media/uploads', {
    filename: file.name, mimeType, sizeBytes: file.size, context: o.context, registrationId: o.registrationId, fieldKey: o.fieldKey, classification: o.classification, label: o.label,
  });
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(upload.method, upload.url);
    for (const [k, v] of Object.entries(upload.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && o.onProgress?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    o.signal?.addEventListener('abort', () => xhr.abort());
    xhr.send(file);
  });
  const done = await post<{ asset: Asset }>(`/media/uploads/${asset.id}/complete`);
  return done.asset;
}

export async function waitForProcessing(id: string, onUpdate?: (a: Asset) => void, timeoutMs = 10 * 60_000): Promise<Asset> {
  const start = Date.now();
  let delay = 700;
  for (;;) {
    const { asset } = await api<{ asset: Asset }>(`/media/assets/${id}`);
    onUpdate?.(asset);
    if (['ready', 'failed', 'rejected'].includes(asset.status) || Date.now() - start > timeoutMs) return asset;
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(delay * 1.4, 4000);
  }
}

export async function fetchAssets(ids: string[]): Promise<Asset[]> {
  if (!ids.length) return [];
  return (await post<{ items: Asset[] }>('/media/assets/batch', { ids })).items;
}
