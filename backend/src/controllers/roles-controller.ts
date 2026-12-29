import type { Request, Response } from 'express';
import type { Role } from '../../../shared/index.js';
import { PERMISSION_ACTIONS, PERMISSION_RESOURCES } from '../../../shared/index.js';
import { getDb } from '../config/database.js';
import { fail, HttpError, ok } from '../utils/http.js';
import { recordAudit } from '../services/audit-service.js';
import { listRolePermissions, updateRolePermissions } from '../services/permission-service.js';

const ROLES: Role[] = ['super_admin', 'agent', 'sub_agent'];
const ROLE_SET = new Set<string>(ROLES);

function actor(req: Request) { return req.user!; }

export async function getRoles(req: Request, res: Response) {
  try { return ok(req, res, { actions: PERMISSION_ACTIONS, resources: PERMISSION_RESOURCES, roles: await listRolePermissions(await getDb()) }); }
  catch { return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Role permissions could not be loaded.'); }
}

export async function patchRole(req: Request, res: Response) {
  try {
    const role = String(req.params.role || '');
    if (!ROLE_SET.has(role)) return fail(req, res, 404, 'NOT_FOUND', 'Role not found.');
    if (role === 'super_admin') return fail(req, res, 400, 'ROLE_IMMUTABLE', 'Super Admin permissions cannot be changed.');
    const body = (req.body || {}) as Record<string, unknown>;
    if (!body.overrides || typeof body.overrides !== 'object') return fail(req, res, 400, 'VALIDATION_ERROR', 'Provide a permission overrides object.');
    const admin = actor(req);
    const permissions = await updateRolePermissions(await getDb(), role as Role, body.overrides as Record<string, Record<string, boolean>>, admin.id);
    await recordAudit({ action: 'role_permissions_updated', actorId: admin.id, target: `role:${role}`, details: { role }, ipAddress: req.header('x-forwarded-for')?.split(',')[0]?.trim() || null, requestId: req.requestId });
    return ok(req, res, { role, permissions });
  } catch (error) {
    if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message);
    return fail(req, res, 503, 'SERVICE_UNAVAILABLE', 'Role permissions could not be updated.');
  }
}