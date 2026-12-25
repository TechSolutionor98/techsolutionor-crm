import { NextRequest, NextResponse } from 'next/server';
import { authorizeAdmin, parseObjectId, readJson } from '@/lib/admin-api';
import { getDb } from '@/lib/db';
import { audit } from '@/lib/audit';
import { hashPassword, verifyPassword } from '@/lib/security';

export async function POST(request: NextRequest) {
  const { admin, response } = await authorizeAdmin(request, true);
  if (response || !admin) return response!;
  const body = await readJson(request);
  const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
  if (!currentPassword || !newPassword) return NextResponse.json({ error: 'Enter your current password and a new password.' }, { status: 400 });
  const adminId = parseObjectId(admin.id);
  if (!adminId) return NextResponse.json({ error: 'Administrator profile is unavailable.' }, { status: 404 });
  const db = await getDb();
  const user = await db.collection('partnership_admin_users').findOne({ _id: adminId, status: 'active' });
  if (!user || !await verifyPassword(currentPassword, user.passwordHash)) return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 401 });
  let passwordHash: string;
  try { passwordHash = await hashPassword(newPassword); }
  catch { return NextResponse.json({ error: 'Use at least 12 characters with uppercase, lowercase, and a number.' }, { status: 400 }); }
  await db.collection('partnership_admin_users').updateOne({ _id: adminId }, { $set: { passwordHash, updatedAt: new Date(), passwordChangedAt: new Date() } });
  await db.collection('partnership_admin_sessions').updateMany({ adminUserId: adminId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date(), revokedReason: 'password_changed' } });
  await audit(request, 'admin_password_changed', admin.id, `admin:${admin.id}`);
  return NextResponse.json({ ok: true, message: 'Password updated. Sign in again with the new password.' });
}
