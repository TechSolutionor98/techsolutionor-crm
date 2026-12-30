import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Website application intake is owned by the Express backend
// (POST /api/integrations/partnership/applications on CRM_EXPRESS_URL),
// which performs the same signed/encrypted-payload verification, dev-only
// gate, rate limiting, nonce replay check and database write this route
// used to duplicate with direct frontend database access. The website
// posts to the backend directly; this route remains only as a byte-exact
// proxy so any caller still using the frontend URL keeps the identical
// contract (raw application/octet-stream body, x-partnership-* headers,
// same status and JSON body) without the frontend holding DB credentials
// or the integration secret.
const BACKEND_URL = process.env.CRM_EXPRESS_URL || 'http://127.0.0.1:5000';
const FORWARDED_HEADERS = ['content-type', 'x-partnership-timestamp', 'x-partnership-nonce', 'x-partnership-signature'];

function reply(status: number, result: Record<string, unknown>) {
  return NextResponse.json(result, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

export async function POST(request: NextRequest) {
  const headers = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const body = await request.arrayBuffer();
  let upstream: Response;
  try {
    upstream = await fetch(`${BACKEND_URL}/api/integrations/partnership/applications`, {
      method: 'POST',
      headers,
      body: body.byteLength > 0 ? body : undefined,
      redirect: 'manual',
    });
  } catch {
    return reply(503, { error: 'Application intake is temporarily unavailable.' });
  }
  const text = await upstream.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    return reply(503, { error: 'Application intake is temporarily unavailable.' });
  }
  return reply(upstream.status, parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {});
}
