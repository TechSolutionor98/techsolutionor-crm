import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BACKEND_URL = process.env.CRM_EXPRESS_URL || 'http://127.0.0.1:5000';

function target(search: string): string {
  return `${BACKEND_URL}/api/admin/settings/password${search}`;
}

function forwardHeaders(request: NextRequest, incoming: URL): Headers {
  const headers = new Headers();
  request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (!['connection','keep-alive','transfer-encoding','upgrade','proxy-authenticate','proxy-authorization','te','trailer','host','content-length'].includes(lower)) {
      headers.set(key, value);
    }
  });
  const origin = request.headers.get('origin');
  if (origin) headers.set('origin', origin);
  headers.set('x-forwarded-host', incoming.host);
  return headers;
}

async function forward(request: NextRequest) {
  const incoming = new URL(request.url);
  const headers = forwardHeaders(request, incoming);
  const init: RequestInit = { method: request.method, headers, redirect: 'manual' };
  if (!['GET', 'HEAD'].includes(request.method)) {
    const body = await request.arrayBuffer();
    if (body.byteLength > 0) init.body = body;
  }

  let upstream: Response;
  try {
    upstream = await fetch(target(incoming.search), init);
  } catch {
    return NextResponse.json(
      { ok: false, error: { code: 'BACKEND_UNAVAILABLE', message: 'CRM service is unavailable.' } },
      { status: 503 },
    );
  }

  const responseHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (!['connection','keep-alive','transfer-encoding','upgrade','proxy-authenticate','proxy-authorization','te','trailer','content-length'].includes(lower)) {
      responseHeaders.append(key, value);
    }
  });
  responseHeaders.set('cache-control', 'private, no-store');
  const body = await upstream.arrayBuffer();
  return new NextResponse(body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}

export async function GET(request: NextRequest) {
  return forward(request);
}

export async function POST(request: NextRequest) {
  return forward(request);
}

export async function PATCH(request: NextRequest) {
  return forward(request);
}

export async function DELETE(request: NextRequest) {
  return forward(request);
}