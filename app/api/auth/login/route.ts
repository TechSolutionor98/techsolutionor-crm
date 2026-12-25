import { NextRequest, NextResponse } from 'next/server';
import { audit } from '@/lib/audit';
import { loginAdmin, setSessionCookie } from '@/lib/admin-auth';
import { requireSameOrigin } from '@/lib/csrf';
import { getClientAddress } from '@/lib/request';
import { checkRateLimit } from '@/lib/rate-limit';

export async function POST(request: NextRequest) {
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Cross-origin request rejected.' }, { status: 403 });
  const body = await request.json().catch(() => ({})); const email = typeof body.email === 'string' ? body.email.trim() : ''; const password = typeof body.password === 'string' ? body.password : '';
  const rate = checkRateLimit(`crm-login:${getClientAddress(request)}:${email.toLowerCase()}`, 8);
  if (!rate.allowed) return NextResponse.json({ error: 'Too many sign-in attempts. Try again later.' }, { status: 429 });
  if (!email || !password) return NextResponse.json({ error: 'Enter your email and password.' }, { status: 400 });
  try {
    const result = await loginAdmin(email, password, request);
    if (!result) { try { await audit(request, 'admin_login_failed', null, email.toLowerCase()); } catch {} return NextResponse.json({ error: 'Email or password is incorrect.' }, { status: 401 }); }
    const response = NextResponse.json({ ok: true, user: result.user }, { headers: { 'Cache-Control': 'no-store' } }); setSessionCookie(response, result.token); await audit(request, 'admin_login', result.user.id, result.user.id); return response;
  } catch (error) { console.error('CRM login failed:', error instanceof Error ? error.name : 'unknown'); return NextResponse.json({ error: 'Sign-in is temporarily unavailable.' }, { status: 503 }); }
}
