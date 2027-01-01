import { Router } from 'express';
import { requirePartnerRole } from '../middlewares/auth.js';
import { requirePermission } from '../middlewares/permissions.js';
import { csrfProtection } from '../middlewares/csrf.js';
import * as partner from '../controllers/partner-controller.js';

export const partnerRouter = Router();

partnerRouter.use(requirePartnerRole('agent', 'sub_agent'));

partnerRouter.get('/me', partner.getMe);
partnerRouter.get('/referral', partner.getReferral);
partnerRouter.get('/overview', requirePermission('dashboard', 'view'), partner.getOverview);
partnerRouter.get('/applications', requirePermission('applications', 'view'), partner.getApplications);
partnerRouter.get('/sub-agents', requirePartnerRole('agent'), requirePermission('sub_agents', 'view'), partner.getSubAgents);
partnerRouter.post('/sub-agents', requirePartnerRole('agent'), requirePermission('sub_agents', 'create'), csrfProtection, partner.postSubAgents);
partnerRouter.get('/sub-agents/:id', requirePartnerRole('agent'), requirePermission('sub_agents', 'view'), partner.getSubAgent);
partnerRouter.patch('/sub-agents/:id', requirePartnerRole('agent'), requirePermission('sub_agents', 'edit'), csrfProtection, partner.patchSubAgent);
partnerRouter.post('/sub-agents/:id/permissions', requirePartnerRole('agent'), requirePermission('sub_agents', 'manage'), csrfProtection, partner.postSubAgentPermissions);
partnerRouter.post('/invitations', requirePartnerRole('agent'), requirePermission('invitations', 'create'), csrfProtection, partner.postInvitation);
partnerRouter.get('/activity', requirePermission('activity', 'view'), partner.getActivity);
partnerRouter.get('/settings', requirePermission('settings', 'view'), partner.getSettings);
partnerRouter.patch('/settings', requirePermission('settings', 'edit'), csrfProtection, partner.patchSettings);
partnerRouter.delete('/sessions/:id', requirePermission('settings', 'manage'), csrfProtection, partner.deleteSession);
partnerRouter.get('/network', requirePermission('network', 'view'), partner.getNetwork);
