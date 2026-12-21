# Media

AWS S3 is used **only for media**. The bucket is private, and all access goes through short-lived presigned URLs. The media-service database stores only metadata and object keys.

## Upload flow

```mermaid
sequenceDiagram
  participant W as Browser
  participant M as Media service
  participant S as S3 (private)
  participant Q as Worker (BullMQ)
  W->>M: POST /media/uploads {filename, mimeType, sizeBytes, context, fieldKey…}
  M->>M: category from ext+mime, size limit, 400-file quota, classification
  M-->>W: asset (pending_upload) + presigned PUT (signs content-type & content-length, 15 min)
  W->>S: PUT bytes directly (progress shown)
  W->>M: POST /media/uploads/:id/complete
  M->>S: HEAD — size must equal declared size
  M->>Q: job "process" (asset → processing)
  Q->>S: download original
  Q->>Q: content sniff (magic bytes) → malware scan → variants / HLS
  Q->>S: upload variants
  Q->>M: status ready | failed | rejected (+ event MediaProcessingCompleted)
  W->>M: poll GET /media/assets/:id until ready
```

The browser-side helpers are in `apps/web/src/lib/upload.ts`:
- `uploadFile` does the XHR PUT with progress.
- `waitForProcessing` polls until the asset is ready.
- Form media fields (`apps/web/src/forms/MediaField.tsx`) store the resulting **asset IDs** as the answer.

## Categories and platform limits (`services/media-service/src/rules.ts`)

| Category | Extensions | Max size |
|---|---|---|
| image | jpg, jpeg, png, webp, heic, heif | 25 MB |
| video | mp4, mov, m4v, webm | 2 GB |
| pdf | pdf | 50 MB |
| document | pdf, doc, docx, txt, rtf, odt | 25 MB |

Individual form fields may be stricter (see [06-form-engine.md](06-form-engine.md)). Each user may have up to **400 files**.

## Classification and storage layout

| Classification | S3 prefix | Default for | Who can view |
|---|---|---|---|
| `public` | `public-approved-media/` | images and videos (profile, registration); role and casting-call images | Owner, admins; casting professionals only when **approved** and **ready** |
| `private` | `private-media/` | PDFs and documents (résumés etc.) | Owner and admins |
| `restricted` | `sensitive-documents/` | anything uploaded with `context = identity` (ID, work permits) | Owner and admins only; **never** casting. Every admin view is audited. |

- **Key format:** `<prefix>/<ownerUserId>/<assetId>/original.<ext>`, with variants under `…/img/` and `…/hls/`.
- **Changing classification:** owners can make a file more private, but never less private. Restricted always stays restricted.
- **Admin-only contexts:** `role`, `requirement` and `site` images can only be uploaded by admins. They are auto-approved and served publicly through `GET /media/public/assets/:id?variant=`, which redirects (302) to a presigned URL.
- **Image library:** `site` is the context for **Imagery & rights** uploads. The rights record for each file (owner, licence, creator, restrictions, expiry, licence document) lives in hiring-service `brand_images`; whether it may be shown is decided there (see [09](09-security-and-privacy.md) and DECISIONS D-17). Licence documents are uploaded as private `general` documents.
- **Portfolio uploads (2026-12-21):** the studio's Portfolio page uploads straight with context `general` (no Master Profile field needed) through the same presigned flow. **Reels** are videos uploaded with the label prefix `Reel · ` (the page filters on it); there is no separate reel pipeline. Files stay private by default; the member chooses what casting sees.

## Processing (`services/media-service/src/processor.ts`)

1. **Content sniffing** with `file-type`. The real content must match the category, so a renamed `.exe` is rejected.
2. **Malware scan:** ClamAV over the INSTREAM protocol when `MALWARE_SCANNER=clamav`; otherwise skipped (`scan_status = not_scanned`).
3. **Images** (sharp):
   - auto-orient, and **strip EXIF/GPS**;
   - WebP variants `thumb` 320, `small` 640, `medium` 1280, `large` 2048 px (never upscaled).
4. **Video** (ffmpeg/ffprobe):
   - HLS ladder of 360p / 480p / 720p / 1080p (only renditions at or below the source), H.264 + AAC, 4-second segments;
   - a poster and a thumbnail (WebP).
   - **Degraded mode:** if `ffmpeg` isn't installed, the original is served as progressive video.
5. **Result:**
   - `ready`, with `approved = MEDIA_AUTO_APPROVE`;
   - `failed` (retried 3× with backoff);
   - `rejected` when sniffing or the scan fails, and the owner is notified.

## Serving

- **Signed URLs:** images and documents come back as presigned GET URLs (default `SIGNED_URL_TTL_SECONDS=600`). Documents also get a `downloadUrl` with `Content-Disposition: attachment`.
- **HLS video:**
  - Playlists are served *through the API* (`/media/assets/:id/hls/master.m3u8` and `/…/:rendition/index.m3u8`), so they are authorised per viewer.
  - Segment lines are rewritten to presigned URLs that last 3 hours.
  - The web player (`hls.js` in `apps/web/src/components/Media.tsx`) sends the bearer token on playlist requests.
- **Composed views:** other services get signed assets filtered for an audience (`owner`, `admin` or `casting`) via `POST /internal/assets/resolve`.

## Deletion and moderation

- **Delete:** the owner (or an admin) deletes an asset. It is marked `deleted`, and a `purge` job removes every S3 object under its prefix after 60 seconds. The deletion is audited.
- **Moderation:** in the admin **Media review** page (`/admin/media`), admins can approve, un-approve or reject.
  - Reject sets the status to `rejected` and notifies the owner.
  - With `MEDIA_AUTO_APPROVE=false`, nothing is visible to casting until approved.

## Local vs production

| | Local | Production |
|---|---|---|
| Store | SeaweedFS on `localhost:9000` (bucket created automatically) | AWS S3, `ca-central-1`, private, SSE (`S3_SSE=AES256` or `aws:kms`), versioning plus a lifecycle policy |
| CORS | `-s3.allowedOrigins` = `PUBLIC_WEB_URL` | Bucket CORS: `PUT`/`GET` from the web origin; headers `content-type`, `content-length` |
| Credentials | dev key/secret | IAM user or role limited to this bucket |
| Worker | in-process (`MEDIA_ROLE=all`) | separate container (`MEDIA_ROLE=worker`) with ffmpeg; API on `MEDIA_ROLE=api` |

## Canadian data residency (enforced)
- **Where media may live:** outside development, only in AWS S3 in a Canadian region: `ca-central-1` (Montréal) or `ca-west-1` (Calgary). `S3_ENDPOINT` must be empty, and `S3_SSE` must be set.
- **Startup checks:** the media service refuses to start otherwise. It also verifies the bucket's real location with `GetBucketLocation`, so the IAM user needs `s3:GetBucketLocation`.
- **Staging exception:** staging may set `DATA_RESIDENCY_CHECK=off` to use an S3-compatible test store; the bucket is then created at startup. The server preview (`infra/preview`) uses this with SeaweedFS on the server, for **test data only**. Production is always enforced.
- **Backups:** `backup.sh` checks the backup bucket's region before every upload, and refuses a custom endpoint in production.

## Data minimisation
- **Photographs:** the stored original is re-written **without EXIF/GPS metadata**; the resized versions never had it. HEIC/HEIF originals are stored as metadata-free JPEG.
- **Retention:** an hourly job (`retention.ts`) deletes, from the database and from S3:
  - uploads never completed, after 24 hours;
  - files rejected by content or security checks, after 24 hours;
  - files whose processing failed, after 7 days.
