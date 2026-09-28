import { baseEnvSchema, loadConfig } from '@ccs/shared';
import { z } from 'zod';

export const config = loadConfig(
  baseEnvSchema.extend({
    PORT: z.coerce.number().default(4005),
    DATABASE_URL: z.string().url(),
    MEDIA_ROLE: z.enum(['all', 'api', 'worker']).default('all'),
    S3_REGION: z.string().default('ca-central-1'),
    S3_BUCKET: z.string().min(1),
    S3_ENDPOINT: z.string().optional().transform((v) => v || undefined),
    S3_PUBLIC_ENDPOINT: z.string().optional().transform((v) => v || undefined),
    S3_FORCE_PATH_STYLE: z.string().default('false').transform((v) => v === 'true'),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    S3_SSE: z.enum(['', 'AES256', 'aws:kms']).default(''),
    MEDIA_AUTO_APPROVE: z.string().default('true').transform((v) => v === 'true'),
    MALWARE_SCANNER: z.enum(['none', 'clamav']).default('none'),
    CLAMAV_HOST: z.string().default('clamav'),
    CLAMAV_PORT: z.coerce.number().default(3310),
    FFMPEG_PATH: z.string().default('ffmpeg'),
    FFPROBE_PATH: z.string().default('ffprobe'),
    SIGNED_URL_TTL_SECONDS: z.coerce.number().default(600),
    /** Staging only: `off` allows an S3-compatible test store. Always enforced in production. */
    DATA_RESIDENCY_CHECK: z.enum(['on', 'off']).default('on'),
  }),
);

/** AWS regions physically located in Canada (Montréal, Calgary). */
export const CANADIAN_REGIONS = ['ca-central-1', 'ca-west-1'];

/**
 * Data residency: outside development, media may only be stored in AWS S3 in
 * a Canadian region, encrypted at rest. The service refuses to start otherwise
 * (and storage.ts verifies the bucket's real location at startup).
 */
export const enforceCanada = config.APP_ENV === 'production' || (config.APP_ENV === 'staging' && config.DATA_RESIDENCY_CHECK === 'on');
if (enforceCanada) {
  const problems: string[] = [];
  if (!CANADIAN_REGIONS.includes(config.S3_REGION)) problems.push(`S3_REGION must be a Canadian region (${CANADIAN_REGIONS.join(' or ')}), got "${config.S3_REGION}"`);
  if (config.S3_ENDPOINT) problems.push('S3_ENDPOINT must be empty (AWS S3 only) so the storage location can be verified');
  if (!config.S3_SSE) problems.push('S3_SSE must be set (AES256 or aws:kms) — media must be encrypted at rest');
  if (problems.length) {
    // eslint-disable-next-line no-console
    console.error(`Media storage does not meet the Canadian data-residency policy:\n  - ${problems.join('\n  - ')}`);
    process.exit(1);
  }
}
