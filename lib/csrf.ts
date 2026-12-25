import crypto from 'node:crypto';
import { NextRequest } from 'next/server';

export function requireSameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  return origin === new URL(request.url).origin;
}

export function csrfToken() { return crypto.randomBytes(24).toString('hex'); }
