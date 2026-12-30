import { defineConfig } from 'vitest/config';

// Tests must never load the real backend/.env: it can carry live SMTP
// credentials and a live MongoDB URI. Every value the backend needs is
// forced to a local/test value here (and again in tests/setup.ts), so a
// test run cannot send real mail or touch a real database by accident.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'fatal',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/techsolutionor_partnership_test',
      // Integration intake is gated on this exact DB name; the URI above
      // is forced to 127.0.0.1, so it can only ever be a local database.
      PARTNERSHIP_DB_NAME: 'techsolutionor_partnership_dev',
      PARTNERSHIP_ADMIN_SESSION_SECRET: 'test-session-secret-0123456789abcdef0123456789abcdef',
      PARTNERSHIP_CSRF_SECRET: 'test-csrf-secret-0123456789abcdef0123456789abcdef',
      PARTNERSHIP_CRM_INTEGRATION_SECRET: 'a'.repeat(64),
      PARTNERSHIP_CRM_INTEGRATION_ENABLED: 'true',
      SWAGGER_ENABLED: 'false',
      CRM_FRONTEND_ORIGIN: 'http://localhost:3010',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '2526',
      SMTP_SECURE: 'false',
      SMTP_USER: 'local@example.test',
      SMTP_PASS: 'test-local-mail-password',
      SMTP_FROM: 'Tech Solutionor Partnership CRM <local@example.test>',
    },
  },
});
