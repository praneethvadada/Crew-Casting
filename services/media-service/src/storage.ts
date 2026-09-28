import {
  CreateBucketCommand, DeleteObjectsCommand, GetBucketLocationCommand, GetObjectCommand, HeadBucketCommand, HeadObjectCommand, ListObjectsV2Command,
  PutObjectCommand, S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createWriteStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import { CANADIAN_REGIONS, config } from './config.js';

const credentials = config.S3_ACCESS_KEY_ID ? { accessKeyId: config.S3_ACCESS_KEY_ID, secretAccessKey: config.S3_SECRET_ACCESS_KEY ?? '' } : undefined;
// Checksums only when required: default flexible checksums get baked into
// presigned URLs and break direct browser uploads (and some S3-compatible stores).
const base = {
  region: config.S3_REGION, forcePathStyle: config.S3_FORCE_PATH_STYLE, credentials,
  requestChecksumCalculation: 'WHEN_REQUIRED' as const, responseChecksumValidation: 'WHEN_REQUIRED' as const,
};

/** Server-side operations (inside the private network). */
export const s3 = new S3Client({ ...base, endpoint: config.S3_ENDPOINT });
/** Presigning only — hostname must be reachable by browsers. No network calls are made with it. */
const s3Public = new S3Client({ ...base, endpoint: config.S3_PUBLIC_ENDPOINT ?? config.S3_ENDPOINT });
const Bucket = config.S3_BUCKET;
const sse = config.S3_SSE ? { ServerSideEncryption: config.S3_SSE as 'AES256' | 'aws:kms' } : {};

/** Logical separation of media by data classification. */
export const PREFIX = { public: 'public-approved-media', private: 'private-media', restricted: 'sensitive-documents' } as const;

export async function ensureBucket() {
  try {
    await s3.send(new HeadBucketCommand({ Bucket }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket }));
  }
}

/** Presigned PUT that locks content type and exact byte length. */
/** Refuses to run unless the media bucket physically lives in a Canadian AWS region. */
export async function assertCanadianBucket() {
  const r = await s3.send(new GetBucketLocationCommand({ Bucket }));
  const region = r.LocationConstraint || 'us-east-1';
  if (!CANADIAN_REGIONS.includes(region)) {
    throw new Error(`Media bucket "${Bucket}" is in ${region}. Media must be stored in Canada (${CANADIAN_REGIONS.join(' or ')}).`);
  }
  return region;
}

export function presignUpload(key: string, contentType: string, contentLength: number) {
  return getSignedUrl(
    s3Public,
    new PutObjectCommand({ Bucket, Key: key, ContentType: contentType, ContentLength: contentLength }),
    { expiresIn: 15 * 60, signableHeaders: new Set(['content-type', 'content-length']) },
  );
}

export function presignGet(key: string, opts: { ttl?: number; downloadName?: string; contentType?: string } = {}) {
  return getSignedUrl(
    s3Public,
    new GetObjectCommand({
      Bucket, Key: key,
      ResponseContentDisposition: opts.downloadName ? `attachment; filename="${opts.downloadName.replace(/[^\w.\- ]/g, '_')}"` : undefined,
      ResponseContentType: opts.contentType,
    }),
    { expiresIn: opts.ttl ?? config.SIGNED_URL_TTL_SECONDS },
  );
}

export async function head(key: string) {
  return s3.send(new HeadObjectCommand({ Bucket, Key: key }));
}

export async function download(key: string, dest: string) {
  const r = await s3.send(new GetObjectCommand({ Bucket, Key: key }));
  await pipeline(r.Body as Readable, createWriteStream(dest));
}

export async function getText(key: string): Promise<string> {
  const r = await s3.send(new GetObjectCommand({ Bucket, Key: key }));
  return (r.Body as any).transformToString('utf8');
}

export async function put(key: string, body: Buffer | string, contentType: string, cacheControl = 'private, max-age=31536000, immutable') {
  await s3.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType, CacheControl: cacheControl, ...sse }));
}

export async function putFile(key: string, path: string, contentType: string) {
  await put(key, await readFile(path), contentType);
}

export async function deletePrefix(prefix: string) {
  let token: string | undefined;
  do {
    const list = await s3.send(new ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken: token }));
    const objs = (list.Contents ?? []).map((o) => ({ Key: o.Key! }));
    if (objs.length) await s3.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: objs } }));
    token = list.IsTruncated ? list.NextContinuationToken : undefined;
  } while (token);
}
