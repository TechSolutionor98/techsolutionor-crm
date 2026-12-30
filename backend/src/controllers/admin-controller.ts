import type { Request, Response } from 'express';
import { ObjectId } from 'mongodb';
import { getDb } from '../config/database.js';
import { ok, fail, HttpError } from '../utils/http.js';
import { recordAudit } from '../services/audit-service.js';
import { listApplications, getApplicationDetail, transitionApplication } from '../services/application-service.js';
import { listPartnerAccounts, getAccountDetail, createPartnerAccount, updatePartnerAccount, stripSensitiveFields } from '../services/account-management-service.js';
import { listInvitations, initiateInvitation, revokeInvitation, searchNetworkAgents } from '../services/invitation-service.js';
import { getDashboardOverview, listActivityEvents, addAdministrativeNote, getAdminSettings, updateAdminProfile, revokeAdminSessionById } from '../services/admin-dashboard-service.js';
import { verifyPassword, hashPassword } from '../utils/password.js';
import { readDataScope } from '../middlewares/ownership.js';
function requestingUser(req: Request) { return req.user as { id: string; role: 'agent' | 'sub_agent' } | undefined; }
function storedPermissions(req: Request): Record<string, string[]> | null { return (req as Request & { permissions?: Record<string, string[]> }).permissions || null; }
function hasStoredPermission(matrix: Record<string, string[]> | null, resource: string, action: string): boolean { return Boolean(matrix?.[resource]?.includes(action)); }

function pathId(req: Request) { return String(req.params.id || ''); }

function params(req: Request) { return req.query as Record<string, string>; }
function actor(req: Request) { const user = req.user!; return { id: user.id, name: user.name, email: user.email, role: user.role }; }

function auditTarget(req: Request) { return req.header('x-forwarded-for')?.split(',')[0]?.trim() || req.socket.remoteAddress || null; }

export async function getOverview(req: Request, res: Response) {
  try { return ok(req, res, stripSensitiveFields(await getDashboardOverview(await getDb()))); }
  catch { return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Dashboard data is temporarily unavailable.'); }
}

export async function getApplications(req: Request, res: Response) {
  try { return ok(req, res, stripSensitiveFields(await listApplications(await getDb(), params(req)))); }
  catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Applications could not be loaded.'); }
}

export async function getApplication(req: Request, res: Response) {
  try {
    const detail = await getApplicationDetail(await getDb(), pathId(req));
    if (!detail) return fail(req, res, 404, 'NOT_FOUND', 'Record not found.');
    return ok(req, res, stripSensitiveFields(detail));
  } catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 400, 'INVALID_REQUEST', 'Invalid application reference.'); }
}

export async function patchApplication(req: Request, res: Response) {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const admin = actor(req);
    const result = await transitionApplication(await getDb(), pathId(req), { status: String(body.status || ''), rejectionReason: typeof body.rejectionReason === 'string' ? body.rejectionReason : '', actorId: admin.id });
    await recordAudit({ action: result.auditAction, actorId: admin.id, target: `application:${pathId(req)}`, details: { from: result.from, to: result.to, reason: result.reason }, ipAddress: auditTarget(req), requestId: req.requestId });
    return ok(req, res, stripSensitiveFields({ item: result.item, accountCreated: result.accountCreated, invitationCreated: result.invitationCreated }));
  } catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 400, 'INVALID_REQUEST', 'Invalid application reference.'); }
}

export async function getAccounts(req: Request, res: Response) {
  try {
    const scope = readDataScope(req);
    const query = params(req);
    if (scope) {
      const user = requestingUser(req);
      if (user?.role !== 'agent') { return fail(req, res, 403, 'PERMISSION_DENIED', 'You do not have permission to perform this action.'); }

      const scopedIds = scope.agentIds.map((id) => id.toString());
      if (query.role === 'agent') return ok(req, res, { items: [], page: 1, limit: Math.max(1, Math.min(100, Number.parseInt(query.limit || '20', 10) || 20)), total: 0, pages: 1 });
      const rows = await listPartnerAccounts(await getDb(), { ...query, role: 'sub_agent', limit: '100' });
      const items = rows.items.filter((item: { parentAgentId?: unknown; id: string }) => scopedIds.includes(String(item.parentAgentId || '')));
      return ok(req, res, stripSensitiveFields({ items, page: rows.page, limit: rows.limit, total: items.length, pages: 1 }));
    }
    return ok(req, res, stripSensitiveFields(await listPartnerAccounts(await getDb(), query)));
  }
  catch { return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Partner accounts could not be loaded.'); }
}

export async function getAccount(req: Request, res: Response) {
  try {
    const detail = await getAccountDetail(await getDb(), pathId(req));
    if (!detail) return fail(req, res, 404, 'NOT_FOUND', 'Record not found.');
    return ok(req, res, stripSensitiveFields(detail));
  } catch { return fail(req, res, 404, 'NOT_FOUND', 'Record not found.'); }
}

export async function postAccount(req: Request, res: Response) {
  try {
    const admin = actor(req);
    const result = await createPartnerAccount(await getDb(), (req.body || {}) as Record<string, unknown>, admin.id);
    await recordAudit({ action: result.auditAction, actorId: admin.id, target: result.auditTarget, details: result.auditDetails, ipAddress: auditTarget(req), requestId: req.requestId });
    return ok(req, res, stripSensitiveFields({ item: result.item, invitationCreated: result.invitationCreated }), 201);
  } catch (error) {
    if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message);
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) return fail(req, res, 409, 'DUPLICATE', 'An account with this email, application, or reference already exists.');
    return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Account creation failed. Check the information and try again.');
  }
}

export async function patchAccount(req: Request, res: Response) {
  try {
    const admin = actor(req);
    const result = await updatePartnerAccount(await getDb(), pathId(req), (req.body || {}) as Record<string, unknown>, admin.id);
    await recordAudit({ action: result.auditAction, actorId: admin.id, target: result.auditTarget, details: result.auditDetails, ipAddress: auditTarget(req), requestId: req.requestId });
    return ok(req, res, stripSensitiveFields({ item: result.item }));
  } catch (error) {
    if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message);
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) return fail(req, res, 409, 'DUPLICATE', 'That email address is already assigned to an account.');
    return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Account update failed.');
  }
}

export async function getInvitations(req: Request, res: Response) {
  try { return ok(req, res, stripSensitiveFields(await listInvitations(await getDb(), params(req)))); }
  catch { return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Invitations could not be loaded.'); }
}

export async function postInvitation(req: Request, res: Response) {
  try {
    const admin = actor(req);
    const result = await initiateInvitation(await getDb(), (req.body || {}) as Record<string, unknown>, admin.id);
    await recordAudit({ action: result.auditAction, actorId: admin.id, target: result.auditTarget, details: result.auditDetails, ipAddress: auditTarget(req), requestId: req.requestId });
    return ok(req, res, stripSensitiveFields({ item: result.item, notice: result.notice }), 201);
  } catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Invitation could not be recorded.'); }
}

export async function patchInvitation(req: Request, res: Response) {
  try {
    const admin = actor(req);
    const result = await revokeInvitation(await getDb(), pathId(req), admin.id, (req.body || { action: null }).action);
    await recordAudit({ action: result.auditAction, actorId: admin.id, target: result.auditTarget, details: result.auditDetails, ipAddress: auditTarget(req), requestId: req.requestId });
    return ok(req, res, { ok: result.ok, status: result.status });
  } catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 400, 'INVALID_REQUEST', 'Invalid invitation reference.'); }
}

export async function getNetwork(req: Request, res: Response) {
  try { return ok(req, res, stripSensitiveFields(await searchNetworkAgents(await getDb(), params(req)))); }
  catch { return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Agent network could not be loaded.'); }
}

export async function getActivity(req: Request, res: Response) {
  try { return ok(req, res, stripSensitiveFields(await listActivityEvents(await getDb(), params(req)))); }
  catch { return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Activity logs could not be loaded.'); }
}

export async function postNote(req: Request, res: Response) {
  try {
    const admin = actor(req);
    const result = await addAdministrativeNote(await getDb(), (req.body || {}) as Record<string, unknown>, admin.id, admin.name);
    await recordAudit({ action: result.auditAction, actorId: admin.id, target: result.auditTarget, details: result.auditDetails, ipAddress: auditTarget(req), requestId: req.requestId });
    return ok(req, res, stripSensitiveFields({ item: result.item }), 201);
  } catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 400, 'VALIDATION_ERROR', 'Invalid note request.'); }
}

export async function getSettings(req: Request, res: Response) {
  try { return ok(req, res, stripSensitiveFields(await getAdminSettings(await getDb(), actor(req).id, (req.user as { sessionId: string }).sessionId))); }
  catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Settings could not be loaded.'); }
}

export async function patchSettings(req: Request, res: Response) {
  try {
    const admin = actor(req);
    const result = await updateAdminProfile(await getDb(), admin, (req.body || {}) as Record<string, unknown>);
    await recordAudit({ action: result.auditAction, actorId: admin.id, target: result.auditTarget, details: result.auditDetails, ipAddress: auditTarget(req), requestId: req.requestId });
    return ok(req, res, stripSensitiveFields({ profile: result.profile }));
  } catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Profile update failed.'); }
}

export async function postSettingsPassword(req: Request, res: Response) {
  try {
    const admin = actor(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (!currentPassword || !newPassword) return fail(req, res, 400, 'VALIDATION_ERROR', 'Enter your current password and a new password.');
    const db = await getDb();
    const adminObjectId = /^[a-f\d]{24}$/i.test(admin.id) ? new ObjectId(admin.id) : null;
    if (!adminObjectId) return fail(req, res, 404, 'NOT_FOUND', 'Administrator profile is unavailable.');
    const user = await db.collection('partnership_admin_users').findOne({ _id: adminObjectId, status: 'active' } as never) as unknown as { passwordHash: string } | null;
    if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) return fail(req, res, 401, 'INVALID_CREDENTIALS', 'Current password is incorrect.');
    let passwordHash: string;
    try { passwordHash = await hashPassword(newPassword); }
    catch { return fail(req, res, 400, 'VALIDATION_ERROR', 'Use at least 12 characters with uppercase, lowercase, and a number.'); }
    const updated = await db.collection('partnership_admin_users').updateOne({ _id: adminObjectId } as never, { $set: { passwordHash, updatedAt: new Date(), passwordChangedAt: new Date() } } as never);
    if (!updated.matchedCount) return fail(req, res, 404, 'NOT_FOUND', 'Administrator profile is unavailable.');
    await db.collection('partnership_admin_sessions').updateMany({ adminUserId: admin.id, revokedAt: { $exists: false } } as never, { $set: { revokedAt: new Date(), revokedReason: 'password_changed' } } as never);
    await recordAudit({ action: 'admin_password_changed', actorId: admin.id, target: `admin:${admin.id}`, ipAddress: auditTarget(req), requestId: req.requestId });
    return ok(req, res, { ok: true, message: 'Password updated. Sign in again with the new password.' });
  } catch { return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Password update failed.'); }
}

export async function deleteSession(req: Request, res: Response) {
  try {
    const admin = actor(req);
    const result = await revokeAdminSessionById(await getDb(), pathId(req), admin.id);
    await recordAudit({ action: result.auditAction, actorId: admin.id, target: result.auditTarget, ipAddress: auditTarget(req), requestId: req.requestId });
    return ok(req, res, { ok: result.ok });
  } catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 404, 'NOT_FOUND', 'Session not found.'); }
}
