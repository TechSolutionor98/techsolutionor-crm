import type { NextFunction, Request, Response } from 'express';
import { loadEnv } from '../config/env.js';
import { HttpError } from '../utils/http.js';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// CSRF protection here is an Origin check, not a token: there is no CSRF
// cookie/header pair to issue or verify. For unsafe methods a browser
// always sends Origin, and a cross-site page cannot forge it (or
// x-forwarded-host). The request passes when the Origin is the configured
// frontend origin, or its host matches the host the request was addressed
// to (the Next.js proxy forwards the browser Origin and sets
// x-forwarded-host to the frontend host, so same-origin browser calls pass).
// Requests without an Origin header are non-browser clients
// (server-to-server integration calls and test harnesses); they still need
// a valid session cookie or integration signature to do anything.
export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (!UNSAFE_METHODS.has(req.method)) return next();
  const origin = req.header('origin');
  if (!origin) return next();
  if (origin === loadEnv().CRM_FRONTEND_ORIGIN) return next();
  const host = req.header('x-forwarded-host') || req.header('host');
  let originOk = false;
  if (host) {
    try { originOk = new URL(origin).host === host; } catch { originOk = false; }
  }
  if (originOk) return next();
  next(new HttpError(403, 'CSRF_REJECTED', 'Cross-site request rejected. Origin not allowed.'));
}
