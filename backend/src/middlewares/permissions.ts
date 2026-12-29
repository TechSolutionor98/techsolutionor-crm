import type { NextFunction, Request, Response } from 'express';
import { hasPermission, type PermissionAction, type PermissionMatrix, type PermissionResource } from '../../../shared/index.js';
import { getDb } from '../config/database.js';
import { getPartnerAccountPermissions } from '../services/permission-service.js';
import { HttpError } from '../utils/http.js';
import type { AuthUser } from './auth.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { permissions?: PermissionMatrix; }
  }
}

export function requirePermission(resource: PermissionResource, action: PermissionAction) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const user = req.user as AuthUser | undefined;
      if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Authentication required.');
      // Super Admin retains full authority without consulting the permission store.
      if (user.kind === 'super_admin') { next(); return; }
      const db = await getDb();
      const accountId = user.accountId;
      const permissions = await getPartnerAccountPermissions(db, accountId);
      if (!permissions) throw new HttpError(401, 'UNAUTHENTICATED', 'Authentication required.');
      req.permissions = permissions;
      if (!hasPermission(permissions, resource, action)) throw new HttpError(403, 'PERMISSION_DENIED', 'You do not have permission to perform this action.');
      next();
    } catch (error) { next(error); }
  };
}
