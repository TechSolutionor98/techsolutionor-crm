import type { Request, Response } from 'express';
import { getDb } from '../config/database.js';
import { ok, fail, HttpError } from '../utils/http.js';
import { recordAudit } from '../services/audit-service.js';
import { getPartnerReferral } from '../services/referral-service.js';
import {
  getPartnerProfile,
  getPartnerOverview,
  listPartnerApplications,
  listOwnedSubAgents,
  getOwnedSubAgent,
  createOwnedSubAgent,
  updateOwnedSubAgent,
  updateOwnedSubAgentPermissions,
  initiateOwnedSubAgentInvitation,
  listPartnerActivity,
  getPartnerSettings,
  updatePartnerProfile,
  revokeOwnPartnerSession,
  getPartnerNetwork,
} from '../services/partner-service.js';
import {
  partnerSubAgentCreateSchema,
  partnerProfileUpdateSchema,
  partnerStatusUpdateSchema,
  partnerPermissionUpdateSchema,
  partnerInvitationCreateSchema,
  partnerSessionRevokeSchema,
} from '../validators/partner-validators.js';
import type { AuthUser } from '../middlewares/auth.js';

function actor(req: Request): AuthUser { return req.user as AuthUser; }
function params(req: Request) { return req.query as Record<string, string>; }
function pathId(req: Request) { return String(req.params.id || ''); }
function auditIp(req: Request) { return req.header('x-forwarded-for')?.split(',')[0]?.trim() || req.socket.remoteAddress || null; }

export async function getMe(req: Request, res: Response) {
  try { return ok(req, res, await getPartnerProfile(await getDb(), actor(req))); }
  catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Profile could not be loaded.'); }
}
export async function getReferral(req: Request, res: Response) {
  try { return ok(req, res, await getPartnerReferral(await getDb(), actor(req))); }
  catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Referral details could not be loaded.'); }
}
export async function getOverview(req: Request, res: Response) {
  try { return ok(req, res, await getPartnerOverview(await getDb(), actor(req))); }
  catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Dashboard data is temporarily unavailable.'); }
}
export async function getApplications(req: Request, res: Response) {
  try { return ok(req, res, await listPartnerApplications(await getDb(), actor(req), params(req))); }
  catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Applications could not be loaded.'); }
}
export async function getSubAgents(req: Request, res: Response) {
  try { return ok(req, res, await listOwnedSubAgents(await getDb(), actor(req), params(req))); }
  catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Sub-Agents could not be loaded.'); }
}
export async function postSubAgents(req: Request, res: Response) {
  try {
    const parsed = partnerSubAgentCreateSchema.safeParse(req.body);
    if (!parsed.success) return fail(req, res, 400, 'VALIDATION_ERROR', 'Enter a valid name, email, applicant type, and partnership category.');
    const agent = actor(req);
    const result = await createOwnedSubAgent(await getDb(), agent, parsed.data);
    await recordAudit({ action: result.auditAction, actorId: agent.id, target: result.auditTarget, details: result.auditDetails, ipAddress: auditIp(req), requestId: req.requestId });
    return ok(req, res, { item: result.item, invitationCreated: false }, 201);
  } catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Sub-Agent could not be created.'); }
}
export async function getSubAgent(req: Request, res: Response) {
  try { return ok(req, res, await getOwnedSubAgent(await getDb(), actor(req), pathId(req))); }
  catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 404, 'NOT_FOUND', 'Sub-Agent not found.'); }
}
export async function patchSubAgent(req: Request, res: Response) {
  try {
    const statusParsed = partnerStatusUpdateSchema.safeParse(req.body);
    const body = statusParsed.success ? statusParsed.data : partnerProfileUpdateSchema.safeParse(req.body).success ? partnerProfileUpdateSchema.parse(req.body) : (req.body || {}) as Record<string, never>;
    const agent = actor(req);
    const result = await updateOwnedSubAgent(await getDb(), agent, pathId(req), body as { name?: string; status?: string; reason?: string });
    await recordAudit({ action: 'partner_sub_agent_updated', actorId: agent.id, target: `account:${pathId(req)}`, details: body as Record<string, unknown>, ipAddress: auditIp(req), requestId: req.requestId });
    return ok(req, res, result);
  } catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 400, 'VALIDATION_ERROR', 'Invalid Sub-Agent update.'); }
}
export async function postSubAgentPermissions(req: Request, res: Response) {
  try {
    const parsed = partnerPermissionUpdateSchema.safeParse(req.body);
    if (!parsed.success) return fail(req, res, 400, 'VALIDATION_ERROR', 'Provide a valid permission matrix.');
    const agent = actor(req);
    const result = await updateOwnedSubAgentPermissions(await getDb(), agent, pathId(req), parsed.data.permissions);
    await recordAudit({ action: 'partner_sub_agent_permissions_updated', actorId: agent.id, target: `account:${pathId(req)}`, details: { resources: Object.keys(parsed.data.permissions) }, ipAddress: auditIp(req), requestId: req.requestId });
    return ok(req, res, result);
  } catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 400, 'VALIDATION_ERROR', 'Invalid permission update.'); }
}
export async function postInvitation(req: Request, res: Response) {
  try {
    const parsed = partnerInvitationCreateSchema.safeParse(req.body);
    if (!parsed.success) return fail(req, res, 400, 'VALIDATION_ERROR', 'Choose a valid Sub-Agent account.');
    const agent = actor(req);
    const result = await initiateOwnedSubAgentInvitation(await getDb(), agent, parsed.data.accountId);
    await recordAudit({ action: result.auditAction, actorId: agent.id, target: result.auditTarget, details: result.auditDetails, ipAddress: auditIp(req), requestId: req.requestId });
    return ok(req, res, { item: result.item, notice: result.notice }, 201);
  } catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Invitation could not be recorded.'); }
}
export async function getActivity(req: Request, res: Response) {
  try { return ok(req, res, await listPartnerActivity(await getDb(), actor(req), params(req))); }
  catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Activity could not be loaded.'); }
}
export async function getSettings(req: Request, res: Response) {
  try { return ok(req, res, await getPartnerSettings(await getDb(), actor(req))); }
  catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Settings could not be loaded.'); }
}
export async function patchSettings(req: Request, res: Response) {
  try {
    const parsed = partnerProfileUpdateSchema.safeParse(req.body);
    if (!parsed.success) return fail(req, res, 400, 'VALIDATION_ERROR', 'Enter a display name.');
    const user = actor(req);
    const accountId = user.kind === 'partner' ? user.accountId : user.id;
    const result = await updatePartnerProfile(await getDb(), accountId, parsed.data.name);
    await recordAudit({ action: 'partner_profile_updated', actorId: user.id, target: `account:${accountId}`, details: { name: parsed.data.name }, ipAddress: auditIp(req), requestId: req.requestId });
    return ok(req, res, { profile: result });
  } catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Profile update failed.'); }
}
export async function deleteSession(req: Request, res: Response) {
  try {
    const parsed = partnerSessionRevokeSchema.safeParse({ sessionId: pathId(req) });
    if (!parsed.success) return fail(req, res, 404, 'NOT_FOUND', 'Session not found.');
    const user = actor(req);
    const accountId = user.kind === 'partner' ? user.accountId : user.id;
    const result = await revokeOwnPartnerSession(await getDb(), accountId, parsed.data.sessionId);
    await recordAudit({ action: 'partner_session_revoked', actorId: user.id, target: `session:${parsed.data.sessionId}`, ipAddress: auditIp(req), requestId: req.requestId });
    return ok(req, res, result);
  } catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 404, 'NOT_FOUND', 'Session not found.'); }
}
export async function getNetwork(req: Request, res: Response) {
  try { return ok(req, res, await getPartnerNetwork(await getDb(), actor(req))); }
  catch (error) { if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message); return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Network could not be loaded.'); }
}
