import { z } from 'zod';

/**
 * Environment-driven configuration. Every infrastructure setting comes from env
 * vars so the same image runs on the Hostinger VPS, EC2 or Kubernetes.
 */
export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  APP_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive(),
  DATABASE_URL: z.string().url().optional(),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  INTERNAL_API_KEY: z.string().min(24, 'INTERNAL_API_KEY must be at least 24 chars'),
  PUBLIC_WEB_URL: z.string().url().default('http://localhost:5173'),
});

export type BaseEnv = z.infer<typeof baseEnvSchema>;

export function loadConfig<S extends z.ZodObject<z.ZodRawShape>>(schema: S): z.infer<S> {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    // eslint-disable-next-line no-console
    console.error(`Invalid configuration:\n${issues}`);
    process.exit(1);
  }
  return parsed.data;
}

/** Service URLs used for internal service-to-service calls. */
export const serviceUrlSchema = z.object({
  AUTH_SERVICE_URL: z.string().url().default('http://localhost:4001'),
  ACCOUNT_SERVICE_URL: z.string().url().default('http://localhost:4002'),
  HIRING_SERVICE_URL: z.string().url().default('http://localhost:4003'),
  PAYMENT_SERVICE_URL: z.string().url().default('http://localhost:4004'),
  MEDIA_SERVICE_URL: z.string().url().default('http://localhost:4005'),
});
