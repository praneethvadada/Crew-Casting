#!/usr/bin/env node
// Builds every brand asset from the official transparent logo artwork
// (infra/brand/ccs-logo-source.png). The artwork is only trimmed,
// cropped and resized — never redrawn or recoloured.
const sharp = require('sharp');
const OUT = process.argv[2] ?? 'apps/web/public/brand';

(async () => {
  const src = process.env.LOGO_SOURCE ?? 'infra/brand/ccs-logo-source.png';
  const trimmed = await sharp(src).trim({ threshold: 1 }).png().toBuffer();
  const { data, info } = await sharp(trimmed).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const alphaRow = (y) => { let n = 0; for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] > 40) n++; return n; };

  // The wordmark sits below the mark, separated by a band of fully empty rows.
  let gapStart = -1, gapEnd = -1;
  for (let y = Math.floor(H * 0.55); y < H; y++) {
    const empty = alphaRow(y) === 0;
    if (empty && gapStart < 0) gapStart = y;
    if (!empty && gapStart >= 0) { gapEnd = y; break; }
  }
  if (gapStart < 0 || gapEnd < 0) throw new Error('Could not find the gap between mark and wordmark');

  const bbox = (y0, y1) => {
    let x0 = W, x1 = 0, t = H, b = 0;
    for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); t = Math.min(t, y); b = Math.max(b, y); }
    const pad = 4;
    return { left: Math.max(0, x0 - pad), top: Math.max(0, t - pad), width: Math.min(W, x1 + pad + 1) - Math.max(0, x0 - pad), height: Math.min(H, b + pad + 1) - Math.max(0, t - pad) };
  };
  const markBox = bbox(0, gapStart);
  const wordBox = bbox(gapEnd, H);
  console.log('logo', W, 'x', H, 'mark', markBox, 'wordmark', wordBox);

  // Full logo (max 1000px wide — sharp at 2x for display sizes up to 500px), mark and wordmark. Light and dark variants are
  // identical because the artwork is transparent; both names are kept for the UI.
  const logo = await sharp(trimmed).resize({ width: Math.min(W, 1000), withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer();
  const mark = await sharp(trimmed).extract(markBox).resize({ height: 360, withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer();
  const word = await sharp(trimmed).extract(wordBox).resize({ width: 1000, withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer();
  for (const suffix of ['', '-light']) {
    await sharp(logo).toFile(`${OUT}/ccs-logo${suffix}.png`);
    await sharp(mark).toFile(`${OUT}/ccs-mark${suffix}.png`);
    await sharp(word).toFile(`${OUT}/ccs-wordmark${suffix}.png`);
  }
  // Printable version on white (receipts, emails).
  await sharp(logo).flatten({ background: '#ffffff' }).png().toFile(`${OUT}/ccs-logo-on-white.png`);

  // Favicons / app icons: the mark on white.
  const iconMark = await sharp(mark).resize(400, 400, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const icon = await sharp({ create: { width: 512, height: 512, channels: 4, background: '#ffffff' } }).composite([{ input: iconMark, gravity: 'centre' }]).png().toBuffer();
  for (const s of [32, 48, 180, 192, 512]) await sharp(icon).resize(s, s).png().toFile(`${OUT}/icon-${s}.png`);

  // favicon.ico (PNG-compressed 16/32/48 entries) — browsers ask for /favicon.ico on their own, so it lives at the site root.
  const pngs = await Promise.all([16, 32, 48].map((n) => sharp(icon).resize(n, n).png().toBuffer()));
  const head = Buffer.alloc(6); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let offset = 6 + 16 * pngs.length;
  const dir = pngs.map((b, i) => { const e = Buffer.alloc(16); const n = [16, 32, 48][i]; e[0] = n; e[1] = n; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(b.length, 8); e.writeUInt32LE(offset, 12); offset += b.length; return e; });
  require('node:fs').writeFileSync(`${OUT}/../favicon.ico`, Buffer.concat([head, ...dir, ...pngs]));

  // Social-share card (1200x630): the full logo with its shadow, centred on white.
  const card = await sharp(logo).resize({ height: 540, fit: 'inside' }).toBuffer();
  await sharp({ create: { width: 1200, height: 630, channels: 4, background: '#ffffff' } }).composite([{ input: card, gravity: 'centre' }]).png({ compressionLevel: 9 }).toFile(`${OUT}/og-image.png`);
})().catch((e) => { console.error(e); process.exit(1); });
