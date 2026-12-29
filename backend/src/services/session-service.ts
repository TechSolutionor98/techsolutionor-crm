import type { Db } from 'mongodb';
import { randomToken, hashToken } from '../utils/tokens.js';

export const ADMIN_COOKIE = 'partnership_admin_session';
export const PARTNER_COOKIE = 'partnership_agent_session';
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export type SessionContext = { ipAddress: string | null; userAgent: string | null };

export async function createAdminSession(db: Db, userId: string, ctx: SessionContext): Promise<string> {
  const raw = randomToken();
  const now = new Date();
  await db.collection('partnership_admin_sessions').insertOne({ tokenHash: hashToken(raw), adminUserId: userId, createdAt: now, expiresAt: new Date(now.getTime() + SESSION_TTL_MS), ipAddress: ctx.ipAddress, userAgent: ctx.userAgent });
  return raw;
}

export async function createPartnerSession(db: Db, accountId: string, ctx: SessionContext): Promise<string> {
  const raw = randomToken();
  const now = new Date();
  await db.collection('partner_sessions').insertOne({ tokenHash: hashToken(raw), accountId, createdAt: now, expiresAt: new Date(now.getTime() + SESSION_TTL_MS), lastUsedAt: now, ipAddress: ctx.ipAddress, userAgent: ctx.userAgent });
  return raw;
}

export async function revokeAdminSession(db: Db, rawToken: string, reason: string): Promise<void> {
  await db.collection('partnership_admin_sessions').updateOne({ tokenHash: hashToken(rawToken), revokedAt: { $exists: false } }, { $set: { revokedAt: new Date(), revokedReason: reason } });
}

export async function revokePartnerSession(db: Db, rawToken: string, reason: string): Promise<void> {
  await db.collection('partner_sessions').updateOne({ tokenHash: hashToken(rawToken), revokedAt: { $exists: false } }, { $set: { revokedAt: new Date(), revokedReason: reason } });
}

export async function revokeAllPartnerSessions(db: Db, accountId: string, reason: string): Promise<void> {
  await db.collection('partner_sessions').updateMany({ accountId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date(), revokedReason: reason } });
}

export async function revokeAllAdminSessions(db: Db, userId: string, reason: string): Promise<void> {
  await db.collection('partnership_admin_sessions').updateMany({ adminUserId: userId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date(), revokedReason: reason } });
}
