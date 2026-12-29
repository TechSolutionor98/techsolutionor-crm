import { Router } from 'express';
import { requireSuperAdmin } from '../middlewares/auth.js';
import { requirePermission } from '../middlewares/permissions.js';
import { csrfProtection } from '../middlewares/csrf.js';
import { getRoles, patchRole } from '../controllers/roles-controller.js';

export const rolesRouter = Router();

rolesRouter.use(requireSuperAdmin);

rolesRouter.get('/', requirePermission('roles', 'view'), getRoles);
rolesRouter.patch('/:role', requirePermission('roles', 'edit'), csrfProtection, patchRole);