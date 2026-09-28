import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { fileTypeFromFile } from 'file-type';
import type { Db, EventBus, Logger, MediaCategory } from '@ccs/shared';
import { config } from './config.js';
import { DETECTED_OK } from './rules.js';
import { scanFile } from './scanner.js';
import { download, put, putFile } from './storage.js';

export const IMAGE_SIZES = { thumb: 320, small: 640, medium: 1280, large: 2048 } as const;

/** HLS ladder; only renditions at or below the source height are produced. */
const LADDER = [
  { name: '360p', height: 360, vbr: '800k', abr: '96k', bandwidth: 900_000 },
  { name: '480p', height: 480, vbr: '1400k', abr: '128k', bandwidth: 1_550_000 },
  { name: '720p', height: 720, vbr: '2800k', abr: '128k', bandwidth: 3_000_000 },
  { name: '1080p', height: 1080, vbr: '5000k', abr: '192k', bandwidth: 5_300_000 },
];

class Rejected extends Error {}

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} exited ${code}: ${err.slice(-800)}`))));
  });
}

let ffmpegAvailable: boolean | null = null;
async function hasFfmpeg() {
  if (ffmpegAvailable === null) ffmpegAvailable = await run(config.FFMPEG_PATH, ['-version']).then(() => true, () => false);
  return ffmpegAvailable;
}

async function looksLikeText(path: string) {
  const buf = (await readFile(path)).subarray(0, 8192);
  return !buf.includes(0);
}

export async function processAsset(db: Db, bus: EventBus, log: Logger, assetId: string) {
  const a = (await db.query('SELECT * FROM media_assets WHERE id = $1', [assetId])).rows[0];
  if (!a || !['uploaded', 'processing'].includes(a.status)) return;
  await db.query(`UPDATE media_assets SET status = 'processing', updated_at = now() WHERE id = $1`, [assetId]);

  const dir = await mkdtemp(join(tmpdir(), 'ccs-media-'));
  const src = join(dir, `original.${a.extension}`);
  const base = a.s3_key.replace(/\/original\.[^/]+$/, '');
  try {
    await download(a.s3_key, src);
    const size = (await stat(src)).size;
    if (size !== Number(a.size_bytes)) throw new Rejected('File size does not match the upload request');

    // 1. Never trust the extension: validate the real content type.
    const detected = await fileTypeFromFile(src);
    let detectedMime = detected?.mime as string | undefined;
    if (!detectedMime && a.category === 'document' && ['txt', 'rtf'].includes(a.extension) && (await looksLikeText(src))) detectedMime = 'text/plain';
    if (!detectedMime || !DETECTED_OK[a.category as MediaCategory].includes(detectedMime)) {
      throw new Rejected(`This file's content does not match a supported ${a.category} format`);
    }

    // 2. Malware scan (when enabled).
    const scan = await scanFile(src);
    if (!scan.clean) throw new Rejected(`File rejected by security scan (${scan.signature})`);

    const variants: Record<string, unknown> = {};
    let width: number | null = null, height: number | null = null, duration: number | null = null;

    if (a.category === 'image') {
      // Auto-orient, strip EXIF/GPS (privacy), and create responsive WebP variants.
      const img = sharp(src, { failOn: 'error' }).rotate();
      const meta = await img.metadata();
      width = meta.autoOrient?.width ?? meta.width ?? null;
      height = meta.autoOrient?.height ?? meta.height ?? null;
      for (const [name, px] of Object.entries(IMAGE_SIZES)) {
        if (name !== 'thumb' && width && height && Math.max(width, height) < px * 0.8 && name !== 'small') continue;
        const out = await sharp(src).rotate().resize({ width: px, height: px, fit: 'inside', withoutEnlargement: true }).webp({ quality: name === 'thumb' ? 72 : 82 }).toBuffer();
        const key = `${base}/img/${name}.webp`;
        await put(key, out, 'image/webp');
        variants[name] = key;
      }
      // Privacy: replace the stored original with a copy that carries no EXIF/GPS
      // metadata (sharp drops metadata unless asked to keep it). HEIC/HEIF, which
      // sharp cannot re-encode, is stored as a metadata-free JPEG instead.
      const fmt = meta.format === 'jpeg' || meta.format === 'png' || meta.format === 'webp' ? meta.format : 'jpeg';
      const clean = await sharp(src, { failOn: 'error' }).rotate().toFormat(fmt, fmt === 'jpeg' ? { quality: 92 } : {}).toBuffer();
      await put(a.s3_key, clean, fmt === 'jpeg' ? 'image/jpeg' : `image/${fmt}`);
    } else if (a.category === 'video') {
      if (await hasFfmpeg()) {
        const probe = JSON.parse(await run(config.FFPROBE_PATH, ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', src]));
        const v = probe.streams.find((s: any) => s.codec_type === 'video');
        if (!v) throw new Rejected('No video stream found in this file');
        const hasAudio = probe.streams.some((s: any) => s.codec_type === 'audio');
        width = v.width; height = v.height;
        duration = Number(probe.format?.duration ?? 0) || null;
        const sourceShort = Math.min(v.width, v.height);
        const ladder = LADDER.filter((r) => r.height <= Math.max(sourceShort, 360));
        const hlsDir = join(dir, 'hls');
        const master: string[] = ['#EXTM3U', '#EXT-X-VERSION:3'];
        for (const r of ladder) {
          const rd = join(hlsDir, r.name);
          await run('mkdir', ['-p', rd]);
          const scale = v.width >= v.height ? `scale=-2:${r.height}` : `scale=${r.height}:-2`;
          await run(config.FFMPEG_PATH, [
            '-y', '-i', src, '-vf', scale, '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'main', '-crf', '21',
            '-maxrate', r.vbr, '-bufsize', `${parseInt(r.vbr) * 2}k`, '-g', '48', '-keyint_min', '48', '-sc_threshold', '0',
            ...(hasAudio ? ['-c:a', 'aac', '-b:a', r.abr, '-ac', '2'] : ['-an']),
            '-f', 'hls', '-hls_time', '4', '-hls_playlist_type', 'vod', '-hls_segment_filename', join(rd, 'seg_%04d.ts'), join(rd, 'index.m3u8'),
          ]);
          for (const f of await readdir(rd)) {
            await putFile(`${base}/hls/${r.name}/${f}`, join(rd, f), f.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t');
          }
          const w = Math.round((r.height * Math.max(v.width, v.height)) / Math.min(v.width, v.height) / 2) * 2;
          const res = v.width >= v.height ? `${w}x${r.height}` : `${r.height}x${w}`;
          master.push(`#EXT-X-STREAM-INF:BANDWIDTH=${r.bandwidth},RESOLUTION=${res},NAME="${r.name}"`, `${r.name}/index.m3u8`);
        }
        await put(`${base}/hls/master.m3u8`, master.join('\n') + '\n', 'application/vnd.apple.mpegurl');
        variants.hls = `${base}/hls/master.m3u8`;
        variants.renditions = ladder.map((r) => r.name);
        const poster = join(dir, 'poster.jpg');
        await run(config.FFMPEG_PATH, ['-y', '-ss', String(Math.min(1, (duration ?? 2) / 2)), '-i', src, '-frames:v', '1', '-q:v', '3', poster]);
        await put(`${base}/img/poster.webp`, await sharp(poster).resize({ width: 1280, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer(), 'image/webp');
        await put(`${base}/img/thumb.webp`, await sharp(poster).resize({ width: 320 }).webp({ quality: 72 }).toBuffer(), 'image/webp');
        variants.poster = `${base}/img/poster.webp`;
        variants.thumb = `${base}/img/thumb.webp`;
      } else {
        // Degraded mode (no ffmpeg on this host): serve the original progressively.
        variants.progressive = a.s3_key;
        log.warn({ assetId }, 'ffmpeg unavailable — video stored without adaptive renditions');
      }
    }

    await db.query(
      `UPDATE media_assets SET status = 'ready', detected_mime = $2, variants = $3, width = $4, height = $5, duration_sec = $6,
         scan_status = $7, approved = approved OR $8, ready_at = now(), updated_at = now(), error = NULL WHERE id = $1`,
      [assetId, detectedMime, variants, width, height, duration, scan.scanned ? 'clean' : 'not_scanned', config.MEDIA_AUTO_APPROVE],
    );
    await bus.publish('MediaProcessingCompleted', { assetId, userId: a.owner_user_id, status: 'ready' });
  } catch (err) {
    const rejected = err instanceof Rejected;
    const message = rejected ? (err as Error).message : 'We could not process this file. Please try another file.';
    if (!rejected) log.error({ err, assetId }, 'media processing failed');
    await db.query(`UPDATE media_assets SET status = $2, error = $3, updated_at = now() WHERE id = $1`, [assetId, rejected ? 'rejected' : 'failed', message]);
    await bus.publish('MediaProcessingCompleted', { assetId, userId: a.owner_user_id, status: rejected ? 'rejected' : 'failed', error: message });
    if (!rejected) throw err;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
