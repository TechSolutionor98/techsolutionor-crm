import { Router } from 'express';
import { requireAuthenticated } from '../middlewares/auth.js';
import { partnerDataScope } from '../middlewares/ownership.js';
import { csrfProtection } from '../middlewares/csrf.js';
import { requirePermission } from '../middlewares/permissions.js';
import * as crm from '../controllers/crm-controller.js';

export const crmRouter = Router();

crmRouter.use(requireAuthenticated);

crmRouter.get('/overview', requirePermission('dashboard', 'view'), crm.getOverview);
crmRouter.get('/assignees', requirePermission('leads', 'view'), partnerDataScope, crm.getAssignees);

// Leads (Phase 09)
crmRouter.get('/leads', requirePermission('leads', 'view'), partnerDataScope, crm.getLeads);
crmRouter.post('/leads', requirePermission('leads', 'create'), partnerDataScope, csrfProtection, crm.postLead);
crmRouter.get('/leads/:id', requirePermission('leads', 'view'), partnerDataScope, crm.getLeadById);
crmRouter.patch('/leads/:id', requirePermission('leads', 'edit'), partnerDataScope, csrfProtection, crm.patchLead);
crmRouter.post('/leads/:id/assign', requirePermission('leads', 'edit'), partnerDataScope, csrfProtection, crm.postLeadAssign);
crmRouter.post('/leads/:id/stage', requirePermission('leads', 'edit'), partnerDataScope, csrfProtection, crm.postLeadStage);
crmRouter.post('/leads/:id/follow-up', requirePermission('leads', 'edit'), partnerDataScope, csrfProtection, crm.postLeadFollowUp);
crmRouter.post('/leads/:id/convert', requirePermission('leads', 'edit'), partnerDataScope, csrfProtection, crm.postLeadConvert);
crmRouter.delete('/leads/:id', requirePermission('leads', 'delete'), partnerDataScope, csrfProtection, crm.deleteLeadById);

// Clients (Phase 09)
crmRouter.get('/clients', requirePermission('clients', 'view'), partnerDataScope, crm.getClients);
crmRouter.post('/clients', requirePermission('clients', 'create'), partnerDataScope, csrfProtection, crm.postClient);
crmRouter.get('/clients/:id', requirePermission('clients', 'view'), partnerDataScope, crm.getClientById);
crmRouter.get('/clients/:id/detail', requirePermission('clients', 'view'), partnerDataScope, crm.getClientDetailById);
crmRouter.patch('/clients/:id', requirePermission('clients', 'edit'), partnerDataScope, csrfProtection, crm.patchClient);
crmRouter.delete('/clients/:id', requirePermission('clients', 'delete'), partnerDataScope, csrfProtection, crm.deleteClientById);

// Service catalog (Phase 10, global)
crmRouter.get('/services', requirePermission('services', 'view'), crm.getServices);
crmRouter.post('/services', requirePermission('services', 'create'), csrfProtection, crm.postService);
crmRouter.get('/services/:id', requirePermission('services', 'view'), crm.getServiceById);
crmRouter.patch('/services/:id', requirePermission('services', 'edit'), csrfProtection, crm.patchService);
crmRouter.delete('/services/:id', requirePermission('services', 'delete'), csrfProtection, crm.deleteServiceById);

// Projects (Phase 10)
crmRouter.get('/projects', requirePermission('projects', 'view'), partnerDataScope, crm.getProjects);
crmRouter.post('/projects', requirePermission('projects', 'create'), partnerDataScope, csrfProtection, crm.postProject);
crmRouter.get('/projects/:id', requirePermission('projects', 'view'), partnerDataScope, crm.getProjectById);
crmRouter.patch('/projects/:id', requirePermission('projects', 'edit'), partnerDataScope, csrfProtection, crm.patchProject);
crmRouter.delete('/projects/:id', requirePermission('projects', 'delete'), partnerDataScope, csrfProtection, crm.deleteProjectById);
crmRouter.post('/projects/:id/notes', requirePermission('projects', 'edit'), partnerDataScope, csrfProtection, crm.postProjectNote);
crmRouter.get('/projects/:id/activity', requirePermission('projects', 'view'), partnerDataScope, crm.getProjectActivity);

// Tasks (Phase 10)
crmRouter.post('/tasks', requirePermission('projects', 'create'), partnerDataScope, csrfProtection, crm.postTask);
crmRouter.patch('/tasks/:id', requirePermission('projects', 'edit'), partnerDataScope, csrfProtection, crm.patchTask);

// Proposals & quotations (Phase 10)
crmRouter.get('/proposals', requirePermission('proposals', 'view'), partnerDataScope, crm.getProposals);
crmRouter.post('/proposals', requirePermission('proposals', 'create'), partnerDataScope, csrfProtection, crm.postProposal);
crmRouter.get('/proposals/:id', requirePermission('proposals', 'view'), partnerDataScope, crm.getProposalById);
crmRouter.patch('/proposals/:id', requirePermission('proposals', 'edit'), partnerDataScope, csrfProtection, crm.patchProposal);
crmRouter.delete('/proposals/:id', requirePermission('proposals', 'delete'), partnerDataScope, csrfProtection, crm.deleteProposalById);
