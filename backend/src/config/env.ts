import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

// The backend .env lives in the backend folder, but dotenv only looks in
// the folder the process was started from. Resolve it relative to this
// file as well (src/config in dev, dist/backend/src/config when built),
// so starting from the CRM root or the backend folder both work.
const configDir = dirname(fileURLToPath(import.meta.url));
const envDirs = [
  process.cwd(),
  join(process.cwd(), 'backend'),
  resolve(configDir, '..', '..'),
  resolve(configDir, '..', '..', '..', '..'),
];

let envFileLoaded: string | null = null;
let envTxtFound: string | null = null;

function loadEnvFile(): void {
  for (const dir of envDirs) {
    const candidate = join(dir, '.env');
    if (existsSync(candidate)) {
      dotenv.config({ path: candidate, quiet: true });
      envFileLoaded = candidate;
      return;
    }
    const txtCandidate = join(dir, '.env.txt');
    if (!envTxtFound && existsSync(txtCandidate)) envTxtFound = txtCandidate;
  }
}

loadEnvFile();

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
    // Say exactly why, without ever printing a value: which .env file was
    // loaded (or that none was found), or that it is named .env.txt.
    const diagnosis = envFileLoaded
      ? `Loaded .env from ${envFileLoaded} — the lines named above are missing or empty in that file.`
      : envTxtFound
        ? `No .env file was loaded, but ${envTxtFound} exists — rename it to .env (remove the .txt) in the backend folder.`
        : 'No .env file was found in the backend folder — create backend/.env (see backend/.env.example) with the lines named above.';
    throw new Error(`Invalid backend environment: ${issues}. ${diagnosis}`);
  }
  cached = parsed.data;
  return cached;
}

export function isProduction(env: Env = loadEnv()) { return env.NODE_ENV === 'production'; }
