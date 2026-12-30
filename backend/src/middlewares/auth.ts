import type { NextFunction, Request, Response } from 'express';
import { ObjectId, type Db } from 'mongodb';
import { getDb } from '../config/database.js';
import { hashToken } from '../utils/tokens.js';
import { HttpError } from '../utils/http.js';
import { ADMIN_COOKIE, PARTNER_COOKIE } from '../services/session-service.js';

export type AuthUser =
  | { kind: 'super_admin'; id: string; name: string; email: string; role: 'super_admin'; sessionId: string }
  | { kind: 'partner'; id: string; name: string; email: string; role: 'agent' | 'sub_agent'; accountId: string; sessionId: string };

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { user?: AuthUser; authKind?: 'super_admin' | 'partner'; }
  }
}

function readCookie(req: Request, name: string): string {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) return trimmed.slice(name.length + 1);
  }
  return '';
}

async function resolveSuperAdmin(db: Db, raw: string): Promise<AuthUser | null> {
  if (!/^[a-f0-9]{64}$/.test(raw)) return null;
  const session = await db.collection('partnership_admin_sessions').findOne({ tokenHash: hashToken(raw), expiresAt: { $gt: new Date() }, revokedAt: { $exists: false } });
  if (!session) return null;
  const adminUserId = session.adminUserId?.toString();
  if (!adminUserId) return null;
  const adminObjectId = /^[a-f\d]{24}$/i.test(adminUserId) ? new ObjectId(adminUserId) : null;
  if (!adminObjectId) return null;
  const user = await db.collection('partnership_admin_users').findOne({ _id: adminObjectId, status: 'active' });
  if (!user) return null;
  await db.collection('partnership_admin_sessions').updateOne({ _id: session._id }, { $set: { lastUsedAt: new Date() } });
  return { kind: 'super_admin', id: adminUserId, name: user.name || '', email: user.email || '', role: 'super_admin', sessionId: session._id.toString() };
}

async function resolvePartner(db: Db, raw: string): Promise<AuthUser | null> {
  if (!/^[a-f0-9]{64}$/.test(raw)) return null;
  const session = await db.collection('partner_sessions').findOne({ tokenHash: hashToken(raw), expiresAt: { $gt: new Date() }, revokedAt: { $exists: false } });
  if (!session) return null;
  const accountId = session.accountId?.toString();
  if (!accountId) return null;
  const accountObjectId = /^[a-f\d]{24}$/i.test(accountId) ? new ObjectId(accountId) : null;
  if (!accountObjectId) return null;
  const account = await db.collection('partner_accounts').findOne({ _id: accountObjectId });
  if (!account || account.status !== 'active') return null;
  await db.collection('partner_sessions').updateOne({ _id: session._id }, { $set: { lastUsedAt: new Date() } });
  return { kind: 'partner', id: accountId, name: account.name || '', email: account.email || '', role: account.role === 'sub_agent' ? 'sub_agent' : 'agent', accountId, sessionId: session._id.toString() };
}

function failure(status: number, code: string, message: string) {
  throw new HttpError(status, code, message);
}

export async function loadAuthUser(req: Request, prefer: 'super_admin' | 'partner' = 'super_admin'): Promise<void> {
  const db = await getDb();
  const adminRaw = readCookie(req, ADMIN_COOKIE);
  const partnerRaw = readCookie(req, PARTNER_COOKIE);
  // A browser can hold both cookies (Super Admin tested first, then agent
  // login in the same browser). Partner routes must resolve the partner
  // session first, otherwise the stale admin cookie shadows it and every
  // partner request fails with 403.
  const order = prefer === 'partner'
    ? [['partner', partnerRaw], ['super_admin', adminRaw]] as const
    : [['super_admin', adminRaw], ['partner', partnerRaw]] as const;
  for (const [kind, raw] of order) {
    if (!raw) continue;
    const user = kind === 'super_admin'
      ? await resolveSuperAdmin(db, raw)
      : await resolvePartner(db, raw);
    if (user) { req.user = user; req.authKind = kind; return; }
  }
}

export async function requireAuthenticated(req: Request, _res: Response, next: NextFunction) {
  try {
    await loadAuthUser(req);
    if (!req.user) return failure(401, 'UNAUTHENTICATED', 'Authentication required.');
    next();
  } catch (error) { next(error); }
}

export async function requireSuperAdmin(req: Request, _res: Response, next: NextFunction) {
  try {
    await loadAuthUser(req);
    if (!req.user) return failure(401, 'UNAUTHENTICATED', 'Authentication required.');
    if (req.user.kind !== 'super_admin') return failure(403, 'FORBIDDEN', 'Super Admin access required.');
    next();
  } catch (error) { next(error); }
}

export function requirePartnerRole(...roles: Array<'agent' | 'sub_agent'>) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      await loadAuthUser(req, 'partner');
      if (!req.user) return failure(401, 'UNAUTHENTICATED', 'Authentication required.');
      if (req.user.kind !== 'partner') return failure(403, 'FORBIDDEN', 'Partner access required.');
      if (!roles.includes(req.user.role)) return failure(403, 'FORBIDDEN', 'Insufficient partner role.');
      next();
    } catch (error) { next(error); }
  };
}

