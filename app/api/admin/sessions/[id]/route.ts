import { NextRequest, NextResponse } from 'next/server';
import { authorizeAdmin, parseObjectId } from '@/lib/admin-api';
import { getDb } from '@/lib/db';
import { audit } from '@/lib/audit';

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { admin, response } = await authorizeAdmin(request, true);
  if (response || !admin) return response!;
  const { id } = await context.params;
  const sessionId = parseObjectId(id); const adminId = parseObjectId(admin.id);
  if (!sessionId || !adminId) return NextResponse.json({ error: 'Session not found.' }, { status: 404 });
  const result = await (await getDb()).collection('partnership_admin_sessions').updateOne({ _id: sessionId, adminUserId: adminId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date(), revokedReason: 'admin_revoked' } });
  if (!result.modifiedCount) return NextResponse.json({ error: 'Session not found or already revoked.' }, { status: 404 });
  await audit(request, 'admin_session_revoked', admin.id, `admin-session:${id}`);
  return NextResponse.json({ ok: true });
}
