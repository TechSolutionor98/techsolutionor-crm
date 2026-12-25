import { NextRequest, NextResponse } from 'next/server';
import { clearSessionCookie, getAdminFromRequest, revokeSession } from '@/lib/admin-auth';
import { audit } from '@/lib/audit';
import { requireSameOrigin } from '@/lib/csrf';

export async function POST(request: NextRequest) {
  if (!requireSameOrigin(request)) return NextResponse.json({ error: 'Cross-origin request rejected.' }, { status: 403 });
  const admin = await getAdminFromRequest(request); await revokeSession(request); if (admin) { try { await audit(request, 'admin_logout', admin.id, admin.id); } catch {} }
  const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } }); clearSessionCookie(response); return response;
}
