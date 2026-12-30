import { Router } from 'express';
import { requireSuperAdmin } from '../middlewares/auth.js';
import { partnerDataScope } from '../middlewares/ownership.js';
import { csrfProtection } from '../middlewares/csrf.js';
import { requirePermission } from '../middlewares/permissions.js';
import * as admin from '../controllers/admin-controller.js';

export const adminRouter = Router();

// Super Admin only: agent/sub-agent pages use the partner/CRM APIs, never /api/admin/*.
adminRouter.use(requireSuperAdmin);

adminRouter.get('/overview', requirePermission('dashboard', 'view'), admin.getOverview);
adminRouter.get('/applications', requirePermission('applications', 'view'), admin.getApplications);
adminRouter.get('/applications/:id', requirePermission('applications', 'view'), admin.getApplication);
adminRouter.patch('/applications/:id', requirePermission('applications', 'edit'), csrfProtection, admin.patchApplication);
adminRouter.get('/accounts', requirePermission('accounts', 'view'), partnerDataScope, admin.getAccounts);
adminRouter.post('/accounts', requirePermission('accounts', 'create'), csrfProtection, admin.postAccount);
adminRouter.get('/accounts/:id', requirePermission('accounts', 'view'), admin.getAccount);
adminRouter.patch('/accounts/:id', requirePermission('accounts', 'edit'), csrfProtection, admin.patchAccount);
adminRouter.get('/invitations', requirePermission('invitations', 'view'), admin.getInvitations);
adminRouter.post('/invitations', requirePermission('invitations', 'create'), csrfProtection, admin.postInvitation);
adminRouter.patch('/invitations/:id', requirePermission('invitations', 'edit'), csrfProtection, admin.patchInvitation);
adminRouter.get('/network', requirePermission('network', 'view'), admin.getNetwork);
adminRouter.get('/activity', requirePermission('activity', 'view'), admin.getActivity);
adminRouter.post('/notes', requirePermission('applications', 'edit'), csrfProtection, admin.postNote);
adminRouter.get('/settings', requirePermission('settings', 'view'), admin.getSettings);
adminRouter.patch('/settings', requirePermission('settings', 'edit'), csrfProtection, admin.patchSettings);
adminRouter.post('/settings/password', requirePermission('settings', 'edit'), csrfProtection, admin.postSettingsPassword);
adminRouter.delete('/sessions/:id', requirePermission('settings', 'manage'), csrfProtection, admin.deleteSession);
