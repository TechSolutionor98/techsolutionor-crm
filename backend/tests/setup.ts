import { loadEnv } from '../src/config/env.js';

// Force (never ||=) every environment value tests depend on. A real
// backend/.env or a developer shell export must not leak live SMTP
// credentials, a live MongoDB URI, or production settings into a test run:
// SMTP points at a local catcher only, so real mail can never be sent.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'fatal';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/techsolutionor_partnership_test';
process.env.PARTNERSHIP_ADMIN_SESSION_SECRET = 'test-session-secret-0123456789abcdef0123456789abcdef';
process.env.PARTNERSHIP_CSRF_SECRET = 'test-csrf-secret-0123456789abcdef0123456789abcdef';
process.env.PARTNERSHIP_CRM_INTEGRATION_SECRET = 'a'.repeat(64);
process.env.PARTNERSHIP_CRM_INTEGRATION_ENABLED = 'true';
process.env.PARTNERSHIP_DB_NAME = 'techsolutionor_partnership_dev'; // intake gate name; URI forced local above
process.env.SWAGGER_ENABLED = 'false';
process.env.SMTP_HOST = '127.0.0.1';
process.env.SMTP_PORT = '2526';
process.env.SMTP_SECURE = 'false';
process.env.SMTP_USER = 'local@example.test';
process.env.SMTP_PASS = 'test-local-mail-password';
process.env.SMTP_FROM = 'Tech Solutionor Partnership CRM <local@example.test>';
process.env.CRM_FRONTEND_ORIGIN = 'http://localhost:3010';
loadEnv();
