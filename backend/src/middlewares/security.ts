import helmet from 'helmet';
import cors from 'cors';
import { loadEnv } from '../config/env.js';
import { HttpError } from '../utils/http.js';

export function securityHeaders() {
  return helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'same-site' } });
}

export function restrictedCors() {
  const env = loadEnv();
  const allowed = new Set([env.CRM_FRONTEND_ORIGIN]);
  return cors({
    origin(origin, callback) {
      if (!origin || allowed.has(origin)) return callback(null, true);
      callback(new HttpError(403, 'ORIGIN_NOT_ALLOWED', 'Origin not allowed.'));
    },
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    credentials: true,
    maxAge: 600,
  });
}
