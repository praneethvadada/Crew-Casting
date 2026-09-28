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
  }),
);
