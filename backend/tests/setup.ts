import { loadEnv } from '../src/config/env.js';

(process.env as Record<string, string | undefined>).NODE_ENV = 'test';
process.env.LOG_LEVEL = 'fatal';
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/techsolutionor_partnership_test';
process.env.PARTNERSHIP_ADMIN_SESSION_SECRET ||= 'test-session-secret-0123456789abcdef0123456789abcdef';
process.env.PARTNERSHIP_CSRF_SECRET ||= 'test-csrf-secret-0123456789abcdef0123456789abcdef';
process.env.PARTNERSHIP_CRM_INTEGRATION_SECRET ||= 'a'.repeat(64);
process.env.PARTNERSHIP_CRM_INTEGRATION_ENABLED = 'true';
process.env.PARTNERSHIP_DB_NAME = 'techsolutionor_partnership_dev';
loadEnv();


