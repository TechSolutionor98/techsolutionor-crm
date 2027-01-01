import type { Request, Response } from 'express';
import { getDb } from '../config/database.js';
import { fail, HttpError, ok } from '../utils/http.js';
import { readDataScope } from '../middlewares/ownership.js';
import type { AuthUser } from '../middlewares/auth.js';
import {
  toActor,
  getCrmOverview, getCrmToday,
  listLeads, getLead, createLead, updateLead, assignLead, moveLeadStage, scheduleFollowUp, convertLeadToClient, deleteLead,
  importLeadsCsv, listSoftLeads, createSoftLead, convertSoftLead, deleteSoftLead,
  listClients, getClient, getClientDetail, createClient, updateClient, deleteClient,
  listServices, getService, createService, updateService, deleteService,
  listProjects, getProject, createProject, updateProject, createTask, updateTask, addProjectNote, listProjectActivity, deleteProject,
  listProposals, getProposal, createProposal, updateProposal, deleteProposal,
  listAssignees,
} from '../services/crm-service.js';
import {
  leadCreateSchema, leadUpdateSchema, leadAssignmentSchema, followUpSchema, pipelineStageSchema,
  leadImportSchema, softLeadCreateSchema,
  clientCreateSchema, clientUpdateSchema,
  serviceCreateSchema, serviceUpdateSchema,
  projectCreateSchema, projectUpdateSchema, taskCreateSchema, taskUpdateSchema,
  proposalCreateSchema, proposalUpdateSchema, listQuerySchema,
  invoiceCreateSchema, invoiceUpdateSchema,
  affiliateCreateSchema, affiliateUpdateSchema,
  teamInviteSchema, salespersonCreateSchema, salespersonUpdateSchema,
  bulkLeadsSchema,
} from '../validators/crm-validators.js';
import {
  listInvoices, createInvoice, updateInvoice, deleteInvoice,
  getRevenue, getNetwork,
  listAffiliates, createAffiliate, updateAffiliate,
  listTeam, inviteTeamMember, deleteTeamMember,
  listSalespeople, createSalesperson, updateSalesperson,
  listTasks, bulkLeads, getOverviewAnalytics,
} from '../services/crm-phase2-service.js';

function user(req: Request) { return req.user as AuthUser; }
function actor(req: Request) { return toActor(user(req), readDataScope(req)); }
function pathId(req: Request) { return String(req.params.id || ''); }
function query(req: Request) { return req.query as Record<string, string>; }
function badRequest(res: unknown) { return false; }

function parse<T>(req: Request, res: Response, schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } }): T | null {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    fail(req, res, 400, 'VALIDATION_ERROR', 'Provide valid values for the required fields.');
    return null;
  }
  return parsed.data;
}

function parseQuery(req: Request, res: Response) {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    fail(req, res, 400, 'VALIDATION_ERROR', 'Invalid list filters.');
    return null;
  }
  return parsed.data;
}

function guard(error: unknown, req: Request, res: Response, fallback = 'Request could not be completed.') {
  if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message);
  return fail(req, res, 503, 'SERVICE_UNAVAILABLE', fallback);
}

export async function getOverview(req: Request, res: Response) {
  try { return ok(req, res, await getCrmOverview(await getDb(), actor(req))); }
  catch (error) { return guard(error, req, res, 'CRM overview could not be loaded.'); }
}

export async function getToday(req: Request, res: Response) {
  try { return ok(req, res, await getCrmToday(await getDb(), actor(req))); }
  catch (error) { return guard(error, req, res, 'Today could not be loaded.'); }
}

export async function getLeads(req: Request, res: Response) {
  try {
    const parsed = parseQuery(req, res);
    if (!parsed) return;
    return ok(req, res, await listLeads(await getDb(), parsed, actor(req)));
  } catch (error) { return guard(error, req, res, 'Leads could not be loaded.'); }
}

export async function postLead(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, leadCreateSchema);
    if (!parsed) return;
    return ok(req, res, await createLead(await getDb(), parsed, actor(req)), 201);
  } catch (error) { return guard(error, req, res, 'Lead could not be created.'); }
}

export async function getLeadById(req: Request, res: Response) {
  try { return ok(req, res, await getLead(await getDb(), pathId(req), actor(req))); }
  catch (error) { return guard(error, req, res, 'Lead could not be loaded.'); }
}

export async function patchLead(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, leadUpdateSchema);
    if (!parsed) return;
    return ok(req, res, await updateLead(await getDb(), pathId(req), parsed, actor(req)));
  } catch (error) { return guard(error, req, res, 'Lead could not be updated.'); }
}

export async function postLeadAssign(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, leadAssignmentSchema);
    if (!parsed) return;
    return ok(req, res, await assignLead(await getDb(), pathId(req), parsed, actor(req)));
  } catch (error) { return guard(error, req, res, 'Lead assignment could not be updated.'); }
}

// Serves both POST /leads/:id/stage { from, to } (legacy) and
// PATCH /leads/:id/stage { stage } (Phase 1).
export async function postLeadStage(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, pipelineStageSchema);
    if (!parsed) return;
    return ok(req, res, await moveLeadStage(await getDb(), pathId(req), parsed.stage, actor(req)));
  } catch (error) { return guard(error, req, res, 'Lead stage could not be updated.'); }
}

export async function postLeadImport(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, leadImportSchema);
    if (!parsed) return;
    return ok(req, res, await importLeadsCsv(await getDb(), parsed.csv, actor(req)));
  } catch (error) { return guard(error, req, res, 'Leads could not be imported.'); }
}

export async function getSoftLeads(req: Request, res: Response) {
  try {
    const params = query(req);
    if (params.status && params.status !== 'open' && params.status !== 'converted') {
      return fail(req, res, 400, 'VALIDATION_ERROR', 'Status must be open or converted.');
    }
    return ok(req, res, await listSoftLeads(await getDb(), {
      search: params.search || params.q || '',
      status: params.status || '',
      page: Number(params.page) || undefined,
      limit: Number(params.limit) || undefined,
    }, actor(req)));
  } catch (error) { return guard(error, req, res, 'Soft leads could not be loaded.'); }
}

export async function postSoftLead(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, softLeadCreateSchema);
    if (!parsed) return;
    return ok(req, res, await createSoftLead(await getDb(), parsed, actor(req)), 201);
  } catch (error) { return guard(error, req, res, 'Soft lead could not be created.'); }
}

export async function postSoftLeadConvert(req: Request, res: Response) {
  try { return ok(req, res, await convertSoftLead(await getDb(), pathId(req), actor(req)), 201); }
  catch (error) { return guard(error, req, res, 'Soft lead could not be converted.'); }
}

export async function deleteSoftLeadById(req: Request, res: Response) {
  try { return ok(req, res, await deleteSoftLead(await getDb(), pathId(req), actor(req))); }
  catch (error) { return guard(error, req, res, 'Soft lead could not be deleted.'); }
}

export async function postLeadFollowUp(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, followUpSchema);
    if (!parsed) return;
    return ok(req, res, await scheduleFollowUp(await getDb(), pathId(req), new Date(parsed.dueAt), parsed.note, actor(req)));
  } catch (error) { return guard(error, req, res, 'Follow-up could not be scheduled.'); }
}

export async function postLeadConvert(req: Request, res: Response) {
  try { return ok(req, res, await convertLeadToClient(await getDb(), pathId(req), actor(req)), 201); }
  catch (error) { return guard(error, req, res, 'Lead could not be converted.'); }
}

export async function deleteLeadById(req: Request, res: Response) {
  try { return ok(req, res, await deleteLead(await getDb(), pathId(req), actor(req))); }
  catch (error) { return guard(error, req, res, 'Lead could not be closed.'); }
}

export async function getClients(req: Request, res: Response) {
  try {
    const parsed = parseQuery(req, res);
    if (!parsed) return;
    return ok(req, res, await listClients(await getDb(), parsed, actor(req)));
  } catch (error) { return guard(error, req, res, 'Clients could not be loaded.'); }
}

export async function postClient(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, clientCreateSchema);
    if (!parsed) return;
    return ok(req, res, await createClient(await getDb(), parsed, actor(req)), 201);
  } catch (error) { return guard(error, req, res, 'Client could not be created.'); }
}

export async function getClientById(req: Request, res: Response) {
  try { return ok(req, res, await getClient(await getDb(), pathId(req), actor(req))); }
  catch (error) { return guard(error, req, res, 'Client could not be loaded.'); }
}

export async function getClientDetailById(req: Request, res: Response) {
  try { return ok(req, res, await getClientDetail(await getDb(), pathId(req), actor(req))); }
  catch (error) { return guard(error, req, res, 'Client detail could not be loaded.'); }
}

export async function patchClient(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, clientUpdateSchema);
    if (!parsed) return;
    return ok(req, res, await updateClient(await getDb(), pathId(req), parsed, actor(req)));
  } catch (error) { return guard(error, req, res, 'Client could not be updated.'); }
}

export async function deleteClientById(req: Request, res: Response) {
  try { return ok(req, res, await deleteClient(await getDb(), pathId(req), actor(req))); }
  catch (error) { return guard(error, req, res, 'Client could not be closed.'); }
}

export async function getServices(req: Request, res: Response) {
  try {
    const parsed = parseQuery(req, res);
    if (!parsed) return;
    return ok(req, res, await listServices(await getDb(), parsed));
  } catch (error) { return guard(error, req, res, 'Services could not be loaded.'); }
}

export async function postService(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, serviceCreateSchema);
    if (!parsed) return;
    return ok(req, res, await createService(await getDb(), parsed, actor(req)), 201);
  } catch (error) { return guard(error, req, res, 'Service could not be created.'); }
}

export async function getServiceById(req: Request, res: Response) {
  try { return ok(req, res, await getService(await getDb(), pathId(req))); }
  catch (error) { return guard(error, req, res, 'Service could not be loaded.'); }
}

export async function patchService(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, serviceUpdateSchema);
    if (!parsed) return;
    return ok(req, res, await updateService(await getDb(), pathId(req), parsed, actor(req)));
  } catch (error) { return guard(error, req, res, 'Service could not be updated.'); }
}

export async function deleteServiceById(req: Request, res: Response) {
  try { return ok(req, res, await deleteService(await getDb(), pathId(req), actor(req))); }
  catch (error) { return guard(error, req, res, 'Service could not be deactivated.'); }
}

export async function getProjects(req: Request, res: Response) {
  try {
    const parsed = parseQuery(req, res);
    if (!parsed) return;
    return ok(req, res, await listProjects(await getDb(), parsed, actor(req)));
  } catch (error) { return guard(error, req, res, 'Projects could not be loaded.'); }
}

export async function postProject(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, projectCreateSchema);
    if (!parsed) return;
    return ok(req, res, await createProject(await getDb(), parsed, actor(req)), 201);
  } catch (error) { return guard(error, req, res, 'Project could not be created.'); }
}

export async function getProjectById(req: Request, res: Response) {
  try { return ok(req, res, await getProject(await getDb(), pathId(req), actor(req))); }
  catch (error) { return guard(error, req, res, 'Project could not be loaded.'); }
}

export async function patchProject(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, projectUpdateSchema);
    if (!parsed) return;
    return ok(req, res, await updateProject(await getDb(), pathId(req), parsed, actor(req)));
  } catch (error) { return guard(error, req, res, 'Project could not be updated.'); }
}

export async function deleteProjectById(req: Request, res: Response) {
  try { return ok(req, res, await deleteProject(await getDb(), pathId(req), actor(req))); }
  catch (error) { return guard(error, req, res, 'Project could not be cancelled.'); }
}

export async function postTask(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, taskCreateSchema);
    if (!parsed) return;
    return ok(req, res, await createTask(await getDb(), parsed, actor(req)), 201);
  } catch (error) { return guard(error, req, res, 'Task could not be created.'); }
}

export async function patchTask(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, taskUpdateSchema);
    if (!parsed) return;
    return ok(req, res, await updateTask(await getDb(), pathId(req), parsed, actor(req)));
  } catch (error) { return guard(error, req, res, 'Task could not be updated.'); }
}

export async function postProjectNote(req: Request, res: Response) {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 2000) : '';
    if (!note) return fail(req, res, 400, 'VALIDATION_ERROR', 'Enter a note.');
    return ok(req, res, await addProjectNote(await getDb(), pathId(req), note, actor(req)), 201);
  } catch (error) { return guard(error, req, res, 'Note could not be added.'); }
}

export async function getProjectActivity(req: Request, res: Response) {
  try { return ok(req, res, await listProjectActivity(await getDb(), pathId(req), actor(req))); }
  catch (error) { return guard(error, req, res, 'Project activity could not be loaded.'); }
}

export async function getProposals(req: Request, res: Response) {
  try {
    const parsed = parseQuery(req, res);
    if (!parsed) return;
    return ok(req, res, await listProposals(await getDb(), parsed, actor(req)));
  } catch (error) { return guard(error, req, res, 'Proposals could not be loaded.'); }
}

export async function postProposal(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, proposalCreateSchema);
    if (!parsed) return;
    return ok(req, res, await createProposal(await getDb(), parsed, actor(req)), 201);
  } catch (error) { return guard(error, req, res, 'Proposal could not be created.'); }
}

export async function getProposalById(req: Request, res: Response) {
  try { return ok(req, res, await getProposal(await getDb(), pathId(req), actor(req))); }
  catch (error) { return guard(error, req, res, 'Proposal could not be loaded.'); }
}

export async function patchProposal(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, proposalUpdateSchema);
    if (!parsed) return;
    return ok(req, res, await updateProposal(await getDb(), pathId(req), parsed, actor(req)));
  } catch (error) { return guard(error, req, res, 'Proposal could not be updated.'); }
}

export async function deleteProposalById(req: Request, res: Response) {
  try { return ok(req, res, await deleteProposal(await getDb(), pathId(req), actor(req))); }
  catch (error) { return guard(error, req, res, 'Proposal could not be closed.'); }
}

export async function getAssignees(req: Request, res: Response) {
  try { return ok(req, res, await listAssignees(await getDb(), actor(req))); }
  catch (error) { return guard(error, req, res, 'Assignees could not be loaded.'); }
}

// ---------------------------------------------------------------------------
// Phase 2
// ---------------------------------------------------------------------------

export async function getInvoices(req: Request, res: Response) {
  try {
    const params = query(req);
    return ok(req, res, await listInvoices(await getDb(), {
      clientId: params.clientId || '',
      status: params.status || '',
      search: params.search || params.q || '',
      page: Number(params.page) || undefined,
      limit: Number(params.limit) || undefined,
    }, actor(req)));
  } catch (error) { return guard(error, req, res, 'Invoices could not be loaded.'); }
}

export async function postInvoice(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, invoiceCreateSchema);
    if (!parsed) return;
    return ok(req, res, await createInvoice(await getDb(), parsed, actor(req)), 201);
  } catch (error) { return guard(error, req, res, 'Invoice could not be created.'); }
}

export async function patchInvoice(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, invoiceUpdateSchema);
    if (!parsed) return;
    return ok(req, res, await updateInvoice(await getDb(), pathId(req), parsed, actor(req)));
  } catch (error) { return guard(error, req, res, 'Invoice could not be updated.'); }
}

export async function deleteInvoiceById(req: Request, res: Response) {
  try { return ok(req, res, await deleteInvoice(await getDb(), pathId(req), actor(req))); }
  catch (error) { return guard(error, req, res, 'Invoice could not be deleted.'); }
}

export async function getRevenueData(req: Request, res: Response) {
  try { return ok(req, res, await getRevenue(await getDb(), actor(req))); }
  catch (error) { return guard(error, req, res, 'Revenue could not be loaded.'); }
}

export async function getNetworkData(req: Request, res: Response) {
  try {
    const params = query(req);
    return ok(req, res, await getNetwork(await getDb(), {
      search: params.search || params.q || '',
      tab: params.tab || 'all',
    }, actor(req)));
  } catch (error) { return guard(error, req, res, 'Network could not be loaded.'); }
}

export async function getAffiliates(req: Request, res: Response) {
  try { return ok(req, res, await listAffiliates(await getDb(), actor(req))); }
  catch (error) { return guard(error, req, res, 'Affiliates could not be loaded.'); }
}

export async function postAffiliate(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, affiliateCreateSchema);
    if (!parsed) return;
    return ok(req, res, await createAffiliate(await getDb(), parsed, actor(req)), 201);
  } catch (error) { return guard(error, req, res, 'Affiliate could not be created.'); }
}

export async function patchAffiliate(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, affiliateUpdateSchema);
    if (!parsed) return;
    return ok(req, res, await updateAffiliate(await getDb(), pathId(req), parsed, actor(req)));
  } catch (error) { return guard(error, req, res, 'Affiliate could not be updated.'); }
}

export async function getTeam(req: Request, res: Response) {
  try { return ok(req, res, await listTeam(await getDb(), actor(req))); }
  catch (error) { return guard(error, req, res, 'Team could not be loaded.'); }
}

export async function postTeamInvite(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, teamInviteSchema);
    if (!parsed) return;
    return ok(req, res, await inviteTeamMember(await getDb(), parsed, actor(req)), 201);
  } catch (error) { return guard(error, req, res, 'Team invitation could not be created.'); }
}

export async function deleteTeamMemberById(req: Request, res: Response) {
  try { return ok(req, res, await deleteTeamMember(await getDb(), pathId(req), actor(req))); }
  catch (error) { return guard(error, req, res, 'Team member could not be removed.'); }
}

export async function getSalespeople(req: Request, res: Response) {
  try { return ok(req, res, await listSalespeople(await getDb(), actor(req))); }
  catch (error) { return guard(error, req, res, 'Salespeople could not be loaded.'); }
}

export async function postSalesperson(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, salespersonCreateSchema);
    if (!parsed) return;
    return ok(req, res, await createSalesperson(await getDb(), parsed, actor(req)), 201);
  } catch (error) { return guard(error, req, res, 'Salesperson could not be created.'); }
}

export async function patchSalesperson(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, salespersonUpdateSchema);
    if (!parsed) return;
    return ok(req, res, await updateSalesperson(await getDb(), pathId(req), parsed, actor(req)));
  } catch (error) { return guard(error, req, res, 'Salesperson could not be updated.'); }
}

export async function getTasks(req: Request, res: Response) {
  try {
    const params = query(req);
    return ok(req, res, await listTasks(await getDb(), {
      tab: params.tab || 'all',
      search: params.search || params.q || '',
      sort: params.sort || 'due',
    }, actor(req)));
  } catch (error) { return guard(error, req, res, 'Tasks could not be loaded.'); }
}

export async function postLeadsBulk(req: Request, res: Response) {
  try {
    const parsed = parse(req, res, bulkLeadsSchema);
    if (!parsed) return;
    return ok(req, res, await bulkLeads(await getDb(), parsed, actor(req)));
  } catch (error) { return guard(error, req, res, 'Bulk operation could not be completed.'); }
}

export async function getOverviewAnalyticsData(req: Request, res: Response) {
  try {
    const params = query(req);
    return ok(req, res, await getOverviewAnalytics(await getDb(), params.preset || '30d', actor(req)));
  } catch (error) { return guard(error, req, res, 'Analytics could not be loaded.'); }
}
