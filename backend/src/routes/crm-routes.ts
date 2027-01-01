import { Router } from 'express';
import { requireAuthenticated, requireSuperAdmin } from '../middlewares/auth.js';
import { partnerDataScope } from '../middlewares/ownership.js';
import { csrfProtection } from '../middlewares/csrf.js';
import { requirePermission } from '../middlewares/permissions.js';
import * as crm from '../controllers/crm-controller.js';

export const crmRouter = Router();

crmRouter.use(requireAuthenticated);

crmRouter.get('/overview', requirePermission('dashboard', 'view'), partnerDataScope, crm.getOverview);
crmRouter.get('/overview/analytics', requirePermission('dashboard', 'view'), partnerDataScope, crm.getOverviewAnalyticsData);
crmRouter.get('/today', requirePermission('dashboard', 'view'), partnerDataScope, crm.getToday);
crmRouter.get('/assignees', requirePermission('leads', 'view'), partnerDataScope, crm.getAssignees);

// Leads (Phase 09)
crmRouter.get('/leads', requirePermission('leads', 'view'), partnerDataScope, crm.getLeads);
crmRouter.post('/leads', requirePermission('leads', 'create'), partnerDataScope, csrfProtection, crm.postLead);
crmRouter.post('/leads/import', requirePermission('leads', 'create'), partnerDataScope, csrfProtection, crm.postLeadImport);
crmRouter.post('/leads/bulk', requirePermission('leads', 'edit'), partnerDataScope, csrfProtection, crm.postLeadsBulk);
crmRouter.get('/leads/:id', requirePermission('leads', 'view'), partnerDataScope, crm.getLeadById);
crmRouter.patch('/leads/:id', requirePermission('leads', 'edit'), partnerDataScope, csrfProtection, crm.patchLead);
crmRouter.post('/leads/:id/assign', requirePermission('leads', 'edit'), partnerDataScope, csrfProtection, crm.postLeadAssign);
crmRouter.post('/leads/:id/stage', requirePermission('leads', 'edit'), partnerDataScope, csrfProtection, crm.postLeadStage);
crmRouter.patch('/leads/:id/stage', requirePermission('leads', 'edit'), partnerDataScope, csrfProtection, crm.postLeadStage);
crmRouter.post('/leads/:id/follow-up', requirePermission('leads', 'edit'), partnerDataScope, csrfProtection, crm.postLeadFollowUp);
crmRouter.post('/leads/:id/convert', requirePermission('leads', 'edit'), partnerDataScope, csrfProtection, crm.postLeadConvert);
crmRouter.delete('/leads/:id', requirePermission('leads', 'delete'), partnerDataScope, csrfProtection, crm.deleteLeadById);

// Soft leads (Phase 1): lightweight captures, same scoping/permissions as leads.
crmRouter.get('/soft-leads', requirePermission('leads', 'view'), partnerDataScope, crm.getSoftLeads);
crmRouter.post('/soft-leads', requirePermission('leads', 'create'), partnerDataScope, csrfProtection, crm.postSoftLead);
crmRouter.post('/soft-leads/:id/convert', requirePermission('leads', 'edit'), partnerDataScope, csrfProtection, crm.postSoftLeadConvert);
crmRouter.delete('/soft-leads/:id', requirePermission('leads', 'delete'), partnerDataScope, csrfProtection, crm.deleteSoftLeadById);

// Clients (Phase 09)
crmRouter.get('/clients', requirePermission('clients', 'view'), partnerDataScope, crm.getClients);
crmRouter.post('/clients', requirePermission('clients', 'create'), partnerDataScope, csrfProtection, crm.postClient);
crmRouter.get('/clients/:id', requirePermission('clients', 'view'), partnerDataScope, crm.getClientById);
crmRouter.get('/clients/:id/detail', requirePermission('clients', 'view'), partnerDataScope, crm.getClientDetailById);
crmRouter.patch('/clients/:id', requirePermission('clients', 'edit'), partnerDataScope, csrfProtection, crm.patchClient);
crmRouter.delete('/clients/:id', requirePermission('clients', 'delete'), partnerDataScope, csrfProtection, crm.deleteClientById);

// Service catalog (Phase 10, global). Writes are Super Admin only: the catalog is
// global and default agent/sub-agent permissions are view-only (shared/rbac.ts),
// so a permission override must not let a partner modify it for everyone.
crmRouter.get('/services', requirePermission('services', 'view'), crm.getServices);
crmRouter.post('/services', requireSuperAdmin, requirePermission('services', 'create'), csrfProtection, crm.postService);
crmRouter.get('/services/:id', requirePermission('services', 'view'), crm.getServiceById);
crmRouter.patch('/services/:id', requireSuperAdmin, requirePermission('services', 'edit'), csrfProtection, crm.patchService);
crmRouter.delete('/services/:id', requireSuperAdmin, requirePermission('services', 'delete'), csrfProtection, crm.deleteServiceById);

// Projects (Phase 10)
crmRouter.get('/projects', requirePermission('projects', 'view'), partnerDataScope, crm.getProjects);
crmRouter.post('/projects', requirePermission('projects', 'create'), partnerDataScope, csrfProtection, crm.postProject);
crmRouter.get('/projects/:id', requirePermission('projects', 'view'), partnerDataScope, crm.getProjectById);
crmRouter.patch('/projects/:id', requirePermission('projects', 'edit'), partnerDataScope, csrfProtection, crm.patchProject);
crmRouter.delete('/projects/:id', requirePermission('projects', 'delete'), partnerDataScope, csrfProtection, crm.deleteProjectById);
crmRouter.post('/projects/:id/notes', requirePermission('projects', 'edit'), partnerDataScope, csrfProtection, crm.postProjectNote);
crmRouter.get('/projects/:id/activity', requirePermission('projects', 'view'), partnerDataScope, crm.getProjectActivity);

// Tasks (Phase 10 + Phase 2 list/lead-linked tasks). Creating a task is a
// project/lead edit, so it uses projects/edit, which Agent and Sub-Agent
// both hold by default (projects/create is not in either default matrix).
crmRouter.get('/tasks', requirePermission('projects', 'view'), partnerDataScope, crm.getTasks);
crmRouter.post('/tasks', requirePermission('projects', 'edit'), partnerDataScope, csrfProtection, crm.postTask);
crmRouter.patch('/tasks/:id', requirePermission('projects', 'edit'), partnerDataScope, csrfProtection, crm.patchTask);

// Proposals & quotations (Phase 10)
crmRouter.get('/proposals', requirePermission('proposals', 'view'), partnerDataScope, crm.getProposals);
crmRouter.post('/proposals', requirePermission('proposals', 'create'), partnerDataScope, csrfProtection, crm.postProposal);
crmRouter.get('/proposals/:id', requirePermission('proposals', 'view'), partnerDataScope, crm.getProposalById);
crmRouter.patch('/proposals/:id', requirePermission('proposals', 'edit'), partnerDataScope, csrfProtection, crm.patchProposal);
crmRouter.delete('/proposals/:id', requirePermission('proposals', 'delete'), partnerDataScope, csrfProtection, crm.deleteProposalById);

// Phase 2: invoices & revenue (clients/dashboard permissions), network,
// affiliates, team, salespeople. Deletes are soft and use edit, matching the
// default matrices (Agent has no clients/leads delete by default). Team
// invite/remove uses network/view, which Agent holds and Sub-Agent does not.
crmRouter.get('/invoices', requirePermission('clients', 'view'), partnerDataScope, crm.getInvoices);
crmRouter.post('/invoices', requirePermission('clients', 'create'), partnerDataScope, csrfProtection, crm.postInvoice);
crmRouter.patch('/invoices/:id', requirePermission('clients', 'edit'), partnerDataScope, csrfProtection, crm.patchInvoice);
crmRouter.delete('/invoices/:id', requirePermission('clients', 'edit'), partnerDataScope, csrfProtection, crm.deleteInvoiceById);
crmRouter.get('/revenue', requirePermission('dashboard', 'view'), partnerDataScope, crm.getRevenueData);
crmRouter.get('/network', requirePermission('dashboard', 'view'), partnerDataScope, crm.getNetworkData);
crmRouter.get('/affiliates', requirePermission('dashboard', 'view'), partnerDataScope, crm.getAffiliates);
crmRouter.post('/affiliates', requirePermission('leads', 'create'), partnerDataScope, csrfProtection, crm.postAffiliate);
crmRouter.patch('/affiliates/:id', requirePermission('leads', 'edit'), partnerDataScope, csrfProtection, crm.patchAffiliate);
crmRouter.get('/team', requirePermission('dashboard', 'view'), partnerDataScope, crm.getTeam);
crmRouter.post('/team/invite', requirePermission('network', 'view'), partnerDataScope, csrfProtection, crm.postTeamInvite);
crmRouter.delete('/team/:id', requirePermission('network', 'view'), partnerDataScope, csrfProtection, crm.deleteTeamMemberById);
crmRouter.get('/salespeople', requirePermission('dashboard', 'view'), partnerDataScope, crm.getSalespeople);
crmRouter.post('/salespeople', requirePermission('leads', 'create'), partnerDataScope, csrfProtection, crm.postSalesperson);
crmRouter.patch('/salespeople/:id', requirePermission('leads', 'edit'), partnerDataScope, csrfProtection, crm.patchSalesperson);
