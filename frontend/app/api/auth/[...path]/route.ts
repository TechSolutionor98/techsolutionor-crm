import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BACKEND_URL = process.env.CRM_EXPRESS_URL || 'http://127.0.0.1:5000';
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'upgrade',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
]);

type Compatibility = 'login' | 'session' | 'logout' | 'raw';

function backendTarget(path: string[], search: string): string {
  return `${BACKEND_URL}/api/auth/${path.map(encodeURIComponent).join('/')}${search}`;
}

function forwardHeaders(request: NextRequest, incoming: URL): Headers {
  const headers = new Headers();
  request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (!HOP_BY_HOP.has(lower) && lower !== 'host' && lower !== 'content-length') {
      headers.set(key, value);
    }
  });
  // Preserve the browser Origin and expose the frontend host to Express so
  // same-origin browser requests pass the backend CSRF check without weakening
  // cross-origin protection.
  const origin = request.headers.get('origin');
  if (origin) headers.set('origin', origin);
  headers.set('x-forwarded-host', incoming.host);
  return headers;
}

function copyResponseHeaders(upstream: Response): Headers {
  const responseHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (!HOP_BY_HOP.has(lower) && lower !== 'content-length') {
      responseHeaders.append(key, value);
    }
  });
  return responseHeaders;
}

function compatibilityBody(compatibility: Compatibility, status: number, body: unknown): unknown {
  if (compatibility === 'raw') return body;
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const error = record.error && typeof record.error === 'object' ? (record.error as Record<string, unknown>) : null;

  if (compatibility === 'login') {
    if (status >= 400) return { error: String(error?.message || 'Sign-in failed.') };
    const data = record.data && typeof record.data === 'object' ? (record.data as Record<string, unknown>) : {};
    return { ok: true, user: data.user ?? null };
  }

  if (compatibility === 'session') {
    if (status === 401) return { authenticated: false, user: null };
    const data = record.data && typeof record.data === 'object' ? (record.data as Record<string, unknown>) : {};
    return { authenticated: Boolean(data.authenticated), user: data.user ?? null };
  }

  // logout: legacy UI expects { ok: true } and does not need the Express envelope.
  if (status >= 400) return { error: String(error?.message || 'Sign-out failed.') };
  return { ok: true };
}

async function forward(request: NextRequest, path: string[], compatibility: Compatibility = 'raw') {
  const incoming = new URL(request.url);
  const headers = forwardHeaders(request, incoming);
  const init: RequestInit = { method: request.method, headers, redirect: 'manual' };
  if (!['GET', 'HEAD'].includes(request.method)) {
    const body = await request.arrayBuffer();
    if (body.byteLength > 0) init.body = body;
  }

  let upstream: Response;
  try {
    upstream = await fetch(backendTarget(path, incoming.search), init);
  } catch {
    const unavailable = { ok: false, error: { code: 'BACKEND_UNAVAILABLE', message: 'Authentication service is unavailable.' } };
    if (compatibility === 'raw') return NextResponse.json(unavailable, { status: 503 });
    return NextResponse.json(
      compatibility === 'session'
        ? { authenticated: false, user: null }
        : { error: 'Authentication service is unavailable.' },
      { status: 503 },
    );
  }

  const responseHeaders = copyResponseHeaders(upstream);
  if (compatibility !== 'raw') {
    responseHeaders.set('cache-control', 'no-store');
    const text = await upstream.text();
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      // Preserve a non-JSON upstream body rather than masking the real failure.
    }
    return NextResponse.json(compatibilityBody(compatibility, upstream.status, body), {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  }

  const body = await upstream.arrayBuffer();
  return new NextResponse(body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}

type Params = { params: Promise<{ path: string[] }> };

export async function GET(request: NextRequest, { params }: Params) {
  const { path } = await params;
  return forward(request, path);
}

export async function POST(request: NextRequest, { params }: Params) {
  const { path } = await params;
  return forward(request, path);
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const { path } = await params;
  return forward(request, path);
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const { path } = await params;
  return forward(request, path);
}