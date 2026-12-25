import { NextRequest, NextResponse } from 'next/server';
import { authorizeAdmin, parseObjectId, readJson } from '@/lib/admin-api';
import { getDb } from '@/lib/db';
import { audit } from '@/lib/audit';
import { normalizeEmail } from '@/lib/security';
import { getEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { admin, response } = await authorizeAdmin(request);
  if (response || !admin) return response!;
  const adminId = parseObjectId(admin.id);
  if (!adminId) return NextResponse.json({ error: 'Administrator profile is unavailable.' }, { status: 404 });
  const db = await getDb();
  const [profile, sessions] = await Promise.all([
    db.collection('partnership_admin_users').findOne({ _id: adminId, status: 'active' }, { projection: { name: 1, email: 1, role: 1, createdAt: 1, updatedAt: 1 } }),
    db.collection('partnership_admin_sessions').find({ adminUserId: adminId, expiresAt: { $gt: new Date() }, revokedAt: { $exists: false } }, { projection: { createdAt: 1, lastUsedAt: 1, expiresAt: 1, userAgent: 1 } }).sort({ lastUsedAt: -1 }).limit(20).toArray(),
  ]);
  return NextResponse.json({ profile, sessions: sessions.map((session) => ({ id: session._id.toString(), current: session._id.toString() === admin.sessionId, createdAt: session.createdAt, lastUsedAt: session.lastUsedAt || session.createdAt, expiresAt: session.expiresAt, device: session.userAgent || 'Unknown browser' })), configuration: { database: getEnv().dbName, invitationMode: 'Development recording only — no email is sent', rolePermissions: 'Static Super Admin access; dynamic permissions are deferred to Phase 05.' } }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function PATCH(request: NextRequest) {
  const { admin, response } = await authorizeAdmin(request, true);
  if (response || !admin) return response!;
  const body = await readJson(request);
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
  const email = typeof body?.email === 'string' ? normalizeEmail(body.email) : '';
  if (!name) return NextResponse.json({ error: 'Enter a display name.' }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: 'Enter a valid administrator email.' }, { status: 400 });
  const adminId = parseObjectId(admin.id);
  if (!adminId) return NextResponse.json({ error: 'Administrator profile is unavailable.' }, { status: 404 });
  const db = await getDb();
  try {
    const result = await db.collection('partnership_admin_users').updateOne({ _id: adminId, status: 'active' }, { $set: { name, email, normalizedEmail: email, updatedAt: new Date() } });
    if (!result.matchedCount) return NextResponse.json({ error: 'Administrator profile is unavailable.' }, { status: 404 });
    await audit(request, 'admin_profile_updated', admin.id, `admin:${admin.id}`, { nameChanged: name !== admin.name, emailChanged: email !== admin.email });
    return NextResponse.json({ profile: { id: admin.id, name, email, role: admin.role } });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) return NextResponse.json({ error: 'That administrator email is already in use.' }, { status: 409 });
    return NextResponse.json({ error: 'Profile update failed.' }, { status: 503 });
  }
}
