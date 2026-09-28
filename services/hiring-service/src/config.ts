import { baseEnvSchema, loadConfig, serviceUrlSchema } from '@ccs/shared';
import { z } from 'zod';

export const config = loadConfig(
  baseEnvSchema.merge(serviceUrlSchema).extend({
    PORT: z.coerce.number().default(4003),
    DATABASE_URL: z.string().url(),
    DEFAULT_CURRENCY: z.string().default('CAD'),
  }),
);
