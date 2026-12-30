import type { Request, Response } from 'express';
import { getDb } from '../config/database.js';
import { loadEnv } from '../config/env.js';
import { fail, ok, HttpError } from '../utils/http.js';
import { authenticateAdmin, publicAdmin } from '../services/admin-auth-service.js';
import { findPartnerAccount, publicPartner, verifyPartnerAccount } from '../services/account-service.js';
import { ADMIN_COOKIE, PARTNER_COOKIE, SESSION_TTL_MS, createAdminSession, createPartnerSession, revokeAdminSession, revokePartnerSession, revokeAllAdminSessions, revokeAllPartnerSessions, type SessionContext } from '../services/session-service.js';
import { consumeActivationToken, createPasswordResetToken, consumePasswordResetToken } from '../services/token-service.js';
import { sendMockEmail } from '../services/mail-service.js';
import { hashToken } from '../utils/tokens.js';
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
  return { httpOnly: true, secure: production, sameSite: 'lax' as const, path: '/', maxAge: SESSION_TTL_MS, ...(production && env.CRM_FRONTEND_ORIGIN.startsWith('https://') ? { sameSite: 'none' as const } : {}) };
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
  const idField = user.kind === 'super_admin' ? '_id' : '_id';
  const doc = await db.collection(collection).findOne({ _id: user.id } as Record<string, unknown>);
  if (!doc || !doc.passwordHash) return fail(req, res, 404, 'NOT_FOUND', 'Account not found.');
  const valid = await verifyPassword(parsed.data.currentPassword, doc.passwordHash);
  if (!valid) return fail(req, res, 401, 'INVALID_CREDENTIALS', 'Current password is incorrect.');
  const { hashPassword } = await import('../utils/password.js');
  const passwordHash = await hashPassword(parsed.data.newPassword);
  const now = new Date();
  await db.collection(collection).updateOne({ _id: doc._id }, { $set: { passwordHash, updatedAt: now, passwordChangedAt: now } });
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
  const adminClaim = await consumePasswordResetToken(db, 'partnership_password_resets', parsed.data.token);
  const partnerClaim = adminClaim ? null : await consumePasswordResetToken(db, 'partner_password_resets', parsed.data.token);
  const claim = adminClaim || partnerClaim;
  if (!claim) return fail(req, res, 400, 'INVALID_TOKEN', 'Reset token is invalid, expired, or already used.');
  const collection = adminClaim ? 'partnership_admin_users' : 'partner_accounts';
  const doc = await db.collection(collection).findOne({ _id: claim.subjectId } as never);
  if (!doc) return fail(req, res, 404, 'NOT_FOUND', 'Account not found.');
  const { hashPassword } = await import('../utils/password.js');
  const passwordHash = await hashPassword(parsed.data.password);
  const now = new Date();
  await db.collection(collection).updateOne({ _id: doc._id }, { $set: { passwordHash, updatedAt: now, passwordChangedAt: now } });
  if (adminClaim) await revokeAllAdminSessions(db, claim.subjectId, 'password_reset');
  else await revokeAllPartnerSessions(db, claim.subjectId, 'password_reset');
  await recordAudit({ action: adminClaim ? 'admin_password_reset_completed' : 'partner_password_reset_completed', actorId: claim.subjectId, target: `${adminClaim ? 'admin' : 'account'}:${claim.subjectId}`, ipAddress: sessionContext(req).ipAddress, requestId: req.requestId });
  return ok(req, res, { reset: true, message: 'Password reset. Sign in with the new password.' });
}
