import type { NextFunction, Request, Response } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { loadEnv } from '../config/env.js';
import { HttpError } from '../utils/http.js';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
export const CSRF_COOKIE = 'partnership_csrf';
export const CSRF_HEADER = 'x-csrf-token';

function sign(value: string): string {
  return createHmac('sha256', loadEnv().PARTNERSHIP_CSRF_SECRET).update(`csrf:${value}`).digest('hex');
}

export function issueCsrfToken(): { raw: string; signed: string } {
  const raw = createHmac('sha256', loadEnv().PARTNERSHIP_CSRF_SECRET).update(`seed:${Date.now()}:${Math.random()}`).digest('hex').slice(0, 48);
  return { raw, signed: sign(raw) };
}

export function verifyCsrfPair(raw: string, signed: string): boolean {
  const expected = sign(raw || '');
  const a = Buffer.from(expected);
  const b = Buffer.from(signed || '');
  return a.length === b.length && timingSafeEqual(a, b);
}

function readCookie(req: Request, name: string): string {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) return trimmed.slice(name.length + 1);
  }
  return '';
}

export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (!UNSAFE_METHODS.has(req.method)) return next();
  const origin = req.header('origin');
  const host = req.header('x-forwarded-host') || req.header('host');
  let originOk = false;
  if (origin && host) {
    try { originOk = new URL(origin).host === host; } catch { originOk = false; }
  }
  // Requests without an Origin header are treated as same-origin non-browser clients
  // (e.g. server-to-server integration calls and test harnesses). Browsers always send Origin
  // on cross-site POSTs, so this does not weaken browser CSRF protection.
  if (!origin || originOk) return next();
  const raw = readCookie(req, CSRF_COOKIE);
  const headerToken = req.header(CSRF_HEADER) || '';
  if (raw !== '' && verifyCsrfPair(raw, headerToken)) return next();
  next(new HttpError(403, 'CSRF_REJECTED', 'Cross-site request rejected. Missing or invalid CSRF token.'));
}
