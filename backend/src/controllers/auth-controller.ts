import type { Request, Response } from 'express';
import { ObjectId } from 'mongodb';
import { getDb } from '../config/database.js';
import { loadEnv } from '../config/env.js';
import { fail, ok, HttpError } from '../utils/http.js';
import { authenticateAdmin, publicAdmin } from '../services/admin-auth-service.js';
import { findPartnerAccount, publicPartner, verifyPartnerAccount } from '../services/account-service.js';
import { ADMIN_COOKIE, PARTNER_COOKIE, SESSION_TTL_MS, createAdminSession, createPartnerSession, revokeAdminSession, revokePartnerSession, revokeAllAdminSessions, revokeAllPartnerSessions, type SessionContext } from '../services/session-service.js';
import { consumeActivationToken, createPasswordResetToken, consumePasswordResetToken } from '../services/token-service.js';
import { sendMockEmail } from '../services/mail-service.js';
import { hashResetToken } from '../utils/tokens.js';
import { verifyPassword } from '../utils/password.js';
import { recordAudit } from '../services/audit-service.js';
import { loginSchema, passwordChangeSchema, activateAccountSchema, forgotPasswordSchema, resetPasswordSchema } from '../validators/auth-validators.js';

function sessionContext(req: Request): SessionContext {
  return {
    ipAddress: req.header('x-forwarded-for')?.split(',')[0]?.trim() || req.socket.remoteAddress || null,
    userAgent: req.header('user-agent')?.slice(0, 300) || null,
  };
}

function cookieOptions(req: Request) {
  const env = loadEnv();
  const production = env.NODE_ENV === 'production';
  const forwardedProto = req.header('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  const https = env.CRM_FRONTEND_ORIGIN.startsWith('https://') || req.secure || forwardedProto === 'https';
  // Fail secure: cookies are Secure in production and on any https request.
  // Only an explicit development/test http setup gets a non-Secure cookie,
  // so local http://localhost login keeps working.
  const secure = production || https;
  return { httpOnly: true, secure, sameSite: 'lax' as const, path: '/', maxAge: SESSION_TTL_MS, ...(secure && env.CRM_FRONTEND_ORIGIN.startsWith('https://') ? { sameSite: 'none' as const } : {}) };
}

function toObjectId(id: unknown): ObjectId | null {
  return typeof id === 'string' && /^[a-f\d]{24}$/i.test(id) ? new ObjectId(id) : null;
}

export async function postLogin(req: Request, res: Response) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return fail(req, res, 400, 'VALIDATION_ERROR', 'Enter a valid email and password.');
  const { email, password } = parsed.data;
  const db = await getDb();
  const admin = await authenticateAdmin(db, email, password);
  if (admin) {
    const raw = await createAdminSession(db, admin.userId, sessionContext(req));
    res.cookie(ADMIN_COOKIE, raw, cookieOptions(req));
    await recordAudit({ action: 'admin_login', actorId: admin.user.id, target: `admin:${admin.user.id}`, details: { email }, ipAddress: sessionContext(req).ipAddress, requestId: req.requestId });
    return ok(req, res, { user: admin.user });
  }
  const account = await findPartnerAccount(db, email);
  const check = await verifyPartnerAccount(account, password);
  if (check.ok && account) {
    const raw = await createPartnerSession(db, account._id.toString(), sessionContext(req));
    res.cookie(PARTNER_COOKIE, raw, cookieOptions(req));
    await recordAudit({ action: 'partner_login', actorId: account._id.toString(), target: `account:${account._id}`, details: { email, role: account.role }, ipAddress: sessionContext(req).ipAddress, requestId: req.requestId });
    return ok(req, res, { user: publicPartner(account) });
  }
  await recordAudit({ action: 'admin_login_failed', actorId: null, target: `login:${email}`, details: { email, reason: check.reason || 'INVALID_CREDENTIALS' }, ipAddress: sessionContext(req).ipAddress, requestId: req.requestId });
  return fail(req, res, 401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
}

export async function postLogout(req: Request, res: Response) {
  const db = await getDb();
  const user = req.user;
  // Logout is idempotent: expired, revoked, or otherwise invalid sessions still clear their
  // cookies and return 200 so the browser never gets stuck on an authentication error screen.
  const adminRaw = req.cookies?.[ADMIN_COOKIE] || '';
  const partnerRaw = req.cookies?.[PARTNER_COOKIE] || '';
  if (adminRaw) await revokeAdminSession(db, adminRaw, 'logout');
  if (partnerRaw) await revokePartnerSession(db, partnerRaw, 'logout');
  if (user?.kind === 'super_admin') {
    await recordAudit({ action: 'admin_logout', actorId: user.id, target: `admin:${user.id}`, ipAddress: sessionContext(req).ipAddress, requestId: req.requestId });
  } else if (user?.kind === 'partner') {
    await recordAudit({ action: 'partner_logout', actorId: user.id, target: `account:${user.id}`, ipAddress: sessionContext(req).ipAddress, requestId: req.requestId });
  }
  res.clearCookie(ADMIN_COOKIE, cookieOptions(req));
  res.clearCookie(PARTNER_COOKIE, cookieOptions(req));
  return ok(req, res, { loggedOut: true });
}

export async function getSession(req: Request, res: Response) {
  if (req.user?.kind === 'super_admin') return ok(req, res, { authenticated: true, user: { id: req.user.id, name: req.user.name, email: req.user.email, role: 'super_admin' } });
  if (req.user?.kind === 'partner') return ok(req, res, { authenticated: true, user: { id: req.user.id, name: req.user.name, email: req.user.email, role: req.user.role, status: 'active' } });
  return fail(req, res, 401, 'UNAUTHENTICATED', 'Not authenticated.');
}

export async function postChangePassword(req: Request, res: Response) {
  const parsed = passwordChangeSchema.safeParse(req.body);
  if (!parsed.success) return fail(req, res, 400, 'VALIDATION_ERROR', 'Password must be at least 12 characters with uppercase, lowercase, and a number.');
  const db = await getDb();
  const user = req.user;
  if (!user) return fail(req, res, 401, 'UNAUTHENTICATED', 'Authentication required.');
  const collection = user.kind === 'super_admin' ? 'partnership_admin_users' : 'partner_accounts';
  const objectId = toObjectId(user.id);
  if (!objectId) return fail(req, res, 404, 'NOT_FOUND', 'Account not found.');
  const doc = await db.collection(collection).findOne({ _id: objectId } as never);
  if (!doc || !doc.passwordHash) return fail(req, res, 404, 'NOT_FOUND', 'Account not found.');
  const valid = await verifyPassword(parsed.data.currentPassword, doc.passwordHash);
  if (!valid) return fail(req, res, 401, 'INVALID_CREDENTIALS', 'Current password is incorrect.');
  const { hashPassword } = await import('../utils/password.js');
  const passwordHash = await hashPassword(parsed.data.newPassword);
  const now = new Date();
  const updated = await db.collection(collection).updateOne({ _id: doc._id }, { $set: { passwordHash, updatedAt: now, passwordChangedAt: now } });
  if (!updated.matchedCount) return fail(req, res, 404, 'NOT_FOUND', 'Account not found.');
  if (user.kind === 'super_admin') await revokeAllAdminSessions(db, user.id, 'password_changed');
  else await revokeAllPartnerSessions(db, user.id, 'password_changed');
  await recordAudit({ action: user.kind === 'super_admin' ? 'admin_password_changed' : 'partner_password_changed', actorId: user.id, target: `${user.kind}:${user.id}`, ipAddress: sessionContext(req).ipAddress, requestId: req.requestId });
  res.clearCookie(user.kind === 'super_admin' ? ADMIN_COOKIE : PARTNER_COOKIE, cookieOptions(req));
  return ok(req, res, { changed: true, message: 'Password updated. Sign in again with the new password.' });
}

export async function postActivate(req: Request, res: Response) {
  const parsed = activateAccountSchema.safeParse(req.body);
  if (!parsed.success) return fail(req, res, 400, 'VALIDATION_ERROR', 'A valid activation token and password are required.');
  const db = await getDb();
  const claim = await consumeActivationToken(db, parsed.data.token);
  if (!claim) return fail(req, res, 400, 'INVALID_TOKEN', 'Activation token is invalid, expired, or already used.');
  const account = await db.collection('partner_accounts').findOne({ _id: claim.accountId } as never);
  if (!account) { await claim.rollbackTokenClaim().catch(() => {}); return fail(req, res, 404, 'NOT_FOUND', 'Partner account not found.'); }
  if (account.status !== 'pending_activation') { await claim.rollbackTokenClaim().catch(() => {}); return fail(req, res, 403, 'ACCOUNT_RESTRICTED', 'This account cannot be activated.'); }
  const { hashPassword } = await import('../utils/password.js');
  let passwordHash: string;
  try {
    passwordHash = await hashPassword(parsed.data.password);
  } catch {
    await claim.rollbackTokenClaim().catch(() => {});
    return fail(req, res, 400, 'VALIDATION_ERROR', 'Password must be at least 12 characters with uppercase, lowercase, and a number.');
  }
  const now = new Date();
  const activated = await db.collection('partner_accounts').updateOne(
    { _id: account._id, status: 'pending_activation' } as never,
    { $set: { passwordHash, status: 'active', activatedAt: now, updatedAt: now } } as never
  );
  if (!activated.matchedCount || !activated.modifiedCount) {
    await claim.rollbackTokenClaim().catch(() => {});
    return fail(req, res, 409, 'CONCURRENT_UPDATE', 'Account could not be activated. Please try again.');
  }
  await recordAudit({ action: 'partner_account_activated', actorId: account._id.toString(), target: `account:${account._id}`, details: { email: account.email }, ipAddress: sessionContext(req).ipAddress, requestId: req.requestId });
  return ok(req, res, { activated: true, email: account.email });
}

export async function postForgotPassword(req: Request, res: Response) {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) return fail(req, res, 400, 'VALIDATION_ERROR', 'Enter a valid email address.');
  const email = parsed.data.email.trim().toLowerCase();
  const db = await getDb();
  const admin = await db.collection('partnership_admin_users').findOne({ normalizedEmail: email, status: 'active' });
  const partner = admin ? null : await db.collection('partner_accounts').findOne({ normalizedEmail: email, status: 'active' });
  const subject = admin || partner;
  if (subject) {
    const reset = await createPasswordResetToken(db, admin ? 'partnership_password_resets' : 'partner_password_resets', subject._id.toString(), email);
    if (reset) {
      sendMockEmail(email, 'Reset your Partnership CRM password', `Use this token to reset your password: ${reset.raw}\nThis token expires in 30 minutes.`);
      await recordAudit({ action: admin ? 'admin_password_reset_requested' : 'partner_password_reset_requested', actorId: subject._id.toString(), target: `${admin ? 'admin' : 'account'}:${subject._id}`, details: { email, deliveryStatus: 'mock' }, ipAddress: sessionContext(req).ipAddress, requestId: req.requestId });
    }
  }
  return ok(req, res, { message: 'If an account exists for that email, reset instructions have been issued.' });
}

export async function postResetPassword(req: Request, res: Response) {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) return fail(req, res, 400, 'VALIDATION_ERROR', 'A valid token and new password are required.');
  const db = await getDb();
  // Peek at the token WITHOUT consuming it first: a missing account or an
  // unhashable password must not burn the single-use token. The atomic claim
  // still happens (in consumePasswordResetToken) before the password write,
  // so concurrent replays cannot both succeed; if the write then fails, the
  // claim is rolled back to pending.
  const tokenHash = hashResetToken(parsed.data.token);
  const candidates = [
    { resetCollection: 'partnership_password_resets', collection: 'partnership_admin_users', isAdmin: true },
    { resetCollection: 'partner_password_resets', collection: 'partner_accounts', isAdmin: false },
  ] as const;
  let subject: { resetCollection: string; collection: string; isAdmin: boolean; subjectId: string; doc: { _id: unknown } } | null = null;
  for (const candidate of candidates) {
    const reset = await db.collection(candidate.resetCollection).findOne({ tokenHash } as never);
    if (!reset) continue;
    if (reset.status !== 'pending' || new Date(reset.expiresAt).getTime() <= Date.now()) {
      return fail(req, res, 400, 'INVALID_TOKEN', 'Reset token is invalid, expired, or already used.');
    }
    const subjectId = String(reset.subjectId || '');
    const objectId = toObjectId(subjectId);
    if (!objectId) return fail(req, res, 404, 'NOT_FOUND', 'Account not found.');
    const doc = await db.collection(candidate.collection).findOne({ _id: objectId } as never);
    if (!doc) return fail(req, res, 404, 'NOT_FOUND', 'Account not found.');
    subject = { ...candidate, subjectId, doc };
    break;
  }
  if (!subject) return fail(req, res, 400, 'INVALID_TOKEN', 'Reset token is invalid, expired, or already used.');
  const { hashPassword } = await import('../utils/password.js');
  let passwordHash: string;
  try {
    passwordHash = await hashPassword(parsed.data.password);
  } catch {
    return fail(req, res, 400, 'VALIDATION_ERROR', 'Password must be at least 12 characters with uppercase, lowercase, and a number.');
  }
  const claim = await consumePasswordResetToken(db, subject.resetCollection, parsed.data.token);
  if (!claim || String(claim.subjectId) !== subject.subjectId) {
    return fail(req, res, 400, 'INVALID_TOKEN', 'Reset token is invalid, expired, or already used.');
  }
  const now = new Date();
  try {
    const updated = await db.collection(subject.collection).updateOne({ _id: subject.doc._id } as never, { $set: { passwordHash, updatedAt: now, passwordChangedAt: now } } as never);
    if (!updated.matchedCount) throw new Error('account vanished during reset');
  } catch {
    // Password was not changed: restore the token so the user can retry.
    await db.collection(subject.resetCollection).updateOne(
      { tokenHash, status: 'used' } as never,
      { $set: { status: 'pending', updatedAt: new Date() }, $unset: { usedAt: '' } } as never,
    ).catch(() => {});
    return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Password reset failed. Please try again.');
  }
  if (subject.isAdmin) await revokeAllAdminSessions(db, subject.subjectId, 'password_reset');
  else await revokeAllPartnerSessions(db, subject.subjectId, 'password_reset');
  await recordAudit({ action: subject.isAdmin ? 'admin_password_reset_completed' : 'partner_password_reset_completed', actorId: subject.subjectId, target: `${subject.isAdmin ? 'admin' : 'account'}:${subject.subjectId}`, ipAddress: sessionContext(req).ipAddress, requestId: req.requestId });
  return ok(req, res, { reset: true, message: 'Password reset. Sign in with the new password.' });
}
