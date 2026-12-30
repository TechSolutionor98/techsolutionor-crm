import { z } from 'zod';

const envSchema = z.object({
  // Fail secure: an unset NODE_ENV is treated as production. Local
  // development must set NODE_ENV=development explicitly.
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  CRM_FRONTEND_ORIGIN: z.string().url().default('http://localhost:3010'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  PARTNERSHIP_DB_NAME: z.string().min(1).default('techsolutionor_partnership_dev'),
  PARTNERSHIP_ADMIN_SESSION_SECRET: z.string().min(32),
  PARTNERSHIP_CSRF_SECRET: z.string().min(32),
  PARTNERSHIP_CRM_INTEGRATION_SECRET: z.string().regex(/^[a-f\d]{64}$/i).or(z.literal('')).default(''),
  PARTNERSHIP_CRM_INTEGRATION_ENABLED: z.enum(['true', 'false']).default('false'),
  // API docs are off unless explicitly enabled (and never in production).
  SWAGGER_ENABLED: z.enum(['true', 'false']).default('false'),
  SMTP_HOST: z.string().min(1).default('127.0.0.1'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(2526),
  SMTP_SECURE: z.enum(['true', 'false']).default('false'),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  SMTP_FROM: z.string().default('Tech Solutionor Partnership CRM <local@example.test>'),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

export function loadEnv(): Env {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`).join('; ');
    throw new Error(`Invalid backend environment: ${issues}`);
  }
  cached = parsed.data;
  return cached;
}

export function isProduction(env: Env = loadEnv()) { return env.NODE_ENV === 'production'; }
