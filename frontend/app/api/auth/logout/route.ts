import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Express-backed logout with the legacy frontend response shape.
export async function POST(request: NextRequest) {
  const incoming = new URL(request.url);
  const base = process.env.CRM_EXPRESS_URL || 'http://127.0.0.1:5000';
  const headers = new Headers();
  request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (!['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'te', 'trailer', 'host', 'content-length'].includes(lower)) {
      headers.set(key, value);
    }
  });
  const origin = request.headers.get('origin');
  if (origin) headers.set('origin', origin);
  headers.set('x-forwarded-host', incoming.host);

  let upstream: Response;
  try {
    upstream = await fetch(`${base}/api/auth/logout`, { method: 'POST', headers, redirect: 'manual' });
  } catch {
    return NextResponse.json({ error: 'Authentication service is unavailable.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }

  const text = await upstream.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = {};
  }
  const record = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  const error = record.error && typeof record.error === 'object' ? (record.error as Record<string, unknown>) : null;
  const responseHeaders = new Headers({ 'cache-control': 'no-store' });
  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (!['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'te', 'trailer', 'content-length'].includes(lower)) {
      responseHeaders.append(key, value);
    }
  });
  return NextResponse.json(
    upstream.ok ? { ok: true } : { error: String(error?.message || 'Sign-out failed.') },
    { status: upstream.status, statusText: upstream.statusText, headers: responseHeaders },
  );
}