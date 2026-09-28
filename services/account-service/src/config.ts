import { baseEnvSchema, loadConfig, serviceUrlSchema } from '@ccs/shared';
import { z } from 'zod';

export const config = loadConfig(
  baseEnvSchema.merge(serviceUrlSchema).extend({
    PORT: z.coerce.number().default(4002),
    DATABASE_URL: z.string().url(),
    SMTP_HOST: z.string().default('localhost'),
    SMTP_PORT: z.coerce.number().default(1025),
    SMTP_SECURE: z.string().default('false').transform((v) => v === 'true'),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    MAIL_FROM: z.string().default('Canada Casting Studio <no-reply@canadacastingstudio.com>'),
  }),
);
