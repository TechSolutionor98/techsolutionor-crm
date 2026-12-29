export type CrmEnv = {
  mongodbUri: string;
  dbName: string;
  sessionSecret: string;
  csrfSecret: string;
  appUrl: string;
};

let cached: CrmEnv | null = null;

export function getEnv(): CrmEnv {
  if (cached) return cached;
  const required: Record<string, string | undefined> = {
    MONGODB_URI: process.env.MONGODB_URI,
    PARTNERSHIP_DB_NAME: process.env.PARTNERSHIP_DB_NAME,
    PARTNERSHIP_ADMIN_SESSION_SECRET: process.env.PARTNERSHIP_ADMIN_SESSION_SECRET,
    PARTNERSHIP_CSRF_SECRET: process.env.PARTNERSHIP_CSRF_SECRET,
  };
  const missing = Object.entries(required).filter(([, value]) => !value).map(([key]) => key);
  if (missing.length) throw new Error(`Missing CRM environment variables: ${missing.join(', ')}`);
  cached = {
    mongodbUri: required.MONGODB_URI!,
    dbName: required.PARTNERSHIP_DB_NAME!,
    sessionSecret: required.PARTNERSHIP_ADMIN_SESSION_SECRET!,
    csrfSecret: required.PARTNERSHIP_CSRF_SECRET!,
    appUrl: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3010',
  };
  return cached;
}
