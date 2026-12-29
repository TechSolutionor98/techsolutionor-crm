import pino from 'pino';
import { loadEnv } from './env.js';

// Central list of sensitive header names that must never appear in logs.
export const SENSITIVE_HEADERS = [
  'cookie',
  'set-cookie',
  'authorization',
  'proxy-authorization',
  'x-csrf-token',
  'x-partnership-signature',
  'x-partnership-nonce',
  'x-activation-token',
  'x-reset-token',
];

const redactPaths = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers.proxy-authorization',
  'req.headers.x-csrf-token',
  'req.headers.x-partnership-signature',
  'req.headers.x-partnership-nonce',
  'req.headers.x-activation-token',
  'req.headers.x-reset-token',
  'res.headers["set-cookie"]',
  'res.headers.cookie',
  'res.headers.authorization',
  'res.headers["x-csrf-token"]',
  // Body fields that may carry credentials in failure paths.
  'password',
  'token',
  'newPassword',
  'currentPassword',
  'resetToken',
  'activationToken',
];

export function createLogger() {
  const env = loadEnv();
  return pino({
    level: env.LOG_LEVEL,
    redact: { paths: redactPaths, censor: '[REDACTED]' },
    base: { service: 'partnership-crm-backend', env: env.NODE_ENV },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}

export type Logger = ReturnType<typeof createLogger>;