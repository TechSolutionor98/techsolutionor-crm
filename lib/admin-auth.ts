import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { ObjectId } from 'mongodb';
import type { NextRequest, NextResponse } from 'next/server';
import { getDb } from './db';
import { getEnv } from './env';
import { hashToken, normalizeEmail, randomToken, verifyPassword } from './security';

export const ADMIN_COOKIE = 'partnership_admin_session';
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export type AdminUser = { id: string; name: string; email: string; role: 'super_admin'; };

function toObjectId(value: unknown): ObjectId | null {
  if (value instanceof ObjectId) return value;
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) return null;
  return new ObjectId(value);
}

export function publicAdmin(user: { _id: unknown; name?: string; email?: string; role?: string }): AdminUser { return { id: String(user._id), name: user.name || '', email: user.email || '', role: 'super_admin' }; }

export async function createSession(userId: import('mongodb').ObjectId, request: Request) {
  const db = await getDb(); const raw = randomToken(); const now = new Date();
  await db.collection('partnership_admin_sessions').insertOne({ tokenHash: hashToken(raw), adminUserId: userId, createdAt: now, expiresAt: new Date(now.getTime() + SESSION_TTL_MS), ipAddress: request.headers.get('x-forwarded-for') || null, userAgent: request.headers.get('user-agent')?.slice(0, 300) || null });
  return raw;
}

export function setSessionCookie(response: NextResponse, rawToken: string) {
  response.cookies.set(ADMIN_COOKIE, rawToken, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: Math.floor(SESSION_TTL_MS / 1000) });
}
export function clearSessionCookie(response: NextResponse) { response.cookies.set(ADMIN_COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 0 }); }

export async function getAdminFromRequest(request: NextRequest | Request) {
  const raw = request.headers.get('cookie')?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${ADMIN_COOKIE}=`))?.slice(ADMIN_COOKIE.length + 1) || '';
  if (!raw || !/^[a-f0-9]{64}$/.test(raw)) return null;
  const db = await getDb();
  const session = await db.collection('partnership_admin_sessions').findOne({ tokenHash: hashToken(raw), expiresAt: { $gt: new Date() }, revokedAt: { $exists: false } });
  if (!session) return null;
  const adminId = toObjectId(session.adminUserId);
  if (!adminId) {
    await db.collection('partnership_admin_sessions').updateOne({ _id: session._id }, { $set: { revokedAt: new Date() } });
    return null;
  }
  const user = await db.collection('partnership_admin_users').findOne({ _id: adminId, status: 'active' });
  if (!user) { await db.collection('partnership_admin_sessions').updateOne({ _id: session._id }, { $set: { revokedAt: new Date() } }); return null; }
  await db.collection('partnership_admin_sessions').updateOne({ _id: session._id }, { $set: { lastUsedAt: new Date() } });
  return { ...publicAdmin(user as unknown as { _id: unknown; name?: string; email?: string; role?: string }), sessionId: String(session._id) };
}

export async function getAdminFromCookies() {
  const store = await cookies(); const raw = store.get(ADMIN_COOKIE)?.value || '';
  if (!raw || !/^[a-f0-9]{64}$/.test(raw)) return null;
  const request = new Request(getEnv().appUrl, { headers: { cookie: `${ADMIN_COOKIE}=${raw}` } });
  return getAdminFromRequest(request);
}

export async function revokeSession(request: NextRequest | Request) {
  const raw = request.headers.get('cookie')?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${ADMIN_COOKIE}=`))?.slice(ADMIN_COOKIE.length + 1) || '';
  if (!raw) return;
  const db = await getDb(); await db.collection('partnership_admin_sessions').updateOne({ tokenHash: hashToken(raw) }, { $set: { revokedAt: new Date() } });
}

export async function loginAdmin(email: string, password: string, request: Request) {
  const db = await getDb(); const user = await db.collection('partnership_admin_users').findOne({ normalizedEmail: normalizeEmail(email), status: 'active' });
  if (!user || !(await verifyPassword(password, user.passwordHash))) return null;
  const userId = toObjectId(user._id);
  if (!userId) return null;
  return { user: publicAdmin(user as unknown as { _id: unknown; name?: string; email?: string; role?: string }), token: await createSession(userId, request) };
}

