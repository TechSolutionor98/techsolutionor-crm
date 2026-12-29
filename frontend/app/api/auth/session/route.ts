import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Express-backed session check with the legacy frontend response shape.
export async function GET(request: NextRequest) {
  const incoming = new URL(request.url);
  const base = process.env.CRM_EXPRESS_URL || 'http://127.0.0.1:5000';
  const headers = new Headers();
  const cookie = request.headers.get('cookie');
  if (cookie) headers.set('cookie', cookie);
  headers.set('x-forwarded-host', incoming.host);

  let upstream: Response;
  try {
    upstream = await fetch(`${base}/api/auth/session`, { method: 'GET', headers, redirect: 'manual' });
  } catch {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401, headers: { 'cache-control': 'no-store' } });
  }

  const text = await upstream.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = {};
  }
  const record = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  const data = record.data && typeof record.data === 'object' ? (record.data as Record<string, unknown>) : {};
  const responseHeaders = new Headers({ 'cache-control': 'no-store' });
  const setCookie = upstream.headers.get('set-cookie');
  if (setCookie) responseHeaders.append('set-cookie', setCookie);
  return NextResponse.json(
    upstream.ok
      ? { authenticated: Boolean(data.authenticated), user: data.user ?? null }
      : { authenticated: false, user: null },
    { status: upstream.ok ? 200 : 401, headers: responseHeaders },
  );
}