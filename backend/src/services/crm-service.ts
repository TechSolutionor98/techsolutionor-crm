import type { Db } from 'mongodb';
import { ObjectId } from 'mongodb';
import type { AuthUser } from '../middlewares/auth.js';
import { HttpError } from '../utils/http.js';
import { escapeRegex } from './application-mapping.js';
import {
  LEAD_SOURCES,
  PIPELINE_STAGES,
  PIPELINE_STAGE_LABELS,
  SERVICE_INTERESTS,
  normalizeLeadStage,
  type Client,
  type CrmOverview,
  type CrmToday,
  type Lead,
  type LeadActivity,
  type LeadRelationship,
  type PipelineStage,
  type Project,
  type ProjectTask,
  type Proposal,
  type ServiceCatalogItem,
  type SoftLead,
} from '../../../shared/index.js';

type Doc = Record<string, any>;
type Scope = { agentIds: string[] } | null;

export interface CrmListQuery {
  q?: string;
  search?: string;
  status?: string;
  source?: string;
  stage?: string;
  country?: string;
  dateFrom?: string;
  dateTo?: string;
  clientId?: string;
  agentId?: string;
  page?: number;
  limit?: number;
  relation?: string;
}

export interface ActorInput {
  id: string;
  name: string;
  role?: string;
  dataScope?: Scope;
}

const objectId = (value: unknown) => (/^[a-f\d]{24}$/i.test(String(value || ''))
  ? new ObjectId(String(value))
  : null);
const iso = (value: unknown): string | null => (value instanceof Date
  ? value.toISOString()
  : value
    ? new Date(String(value)).toISOString()
    : null);
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const num = (value: unknown) => Math.max(0, Number(value) || 0);
const dateValue = (value: unknown): Date | null => (value instanceof Date
  ? value
  : value
    ? new Date(String(value))
    : null);
export const reference = (prefix: string) => `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
const error = (status: number, code: string, message: string) => new HttpError(status, code, message);

// Stored stage values that read back as a given Phase 1 stage (legacy mapping).
const STAGE_STORAGE_VALUES: Partial<Record<PipelineStage, string[]>> = {
  proposal_sent: ['proposal_sent', 'proposal'],
  project_started: ['project_started', 'won'],
};
const stageStorageValues = (stage: PipelineStage): string[] => STAGE_STORAGE_VALUES[stage] || [stage];

// Stages that still need follow-up / can go stale. Everything else
// (project_started, in_delivery, lost, rejected, dormant) is closed for
// Today purposes.
const CLOSED_STAGES: PipelineStage[] = ['project_started', 'in_delivery', 'lost', 'rejected', 'dormant'];
const ACTIVE_STAGES: PipelineStage[] = PIPELINE_STAGES.filter((stage) => !CLOSED_STAGES.includes(stage));
const ACTIVE_STAGE_STORAGE_VALUES: string[] = ACTIVE_STAGES.flatMap(stageStorageValues);
// Prospect window: proposal_sent..approved in pipeline order.
const PROSPECT_STAGES: PipelineStage[] = PIPELINE_STAGES.slice(
  PIPELINE_STAGES.indexOf('proposal_sent'),
  PIPELINE_STAGES.indexOf('approved') + 1,
);

function splitName(name: string): { firstName: string; lastName: string } {
  const parts = text(name).split(/\s+/).filter(Boolean);
  return { firstName: parts[0] || '', lastName: parts.slice(1).join(' ') };
}

// Relationship rule (simple, derived on read, never stored):
//   client   - convertedClientId set, or stage project_started / in_delivery
//   prospect - stage in proposal_sent..approved, or a proposal exists
//   lead     - everything else (including lost / rejected / dormant)
function leadRelationship(doc: Doc, stage: PipelineStage, hasProposal: boolean): LeadRelationship {
  if (doc.convertedClientId || stage === 'project_started' || stage === 'in_delivery') return 'client';
  if (PROSPECT_STAGES.includes(stage) || hasProposal) return 'prospect';
  return 'lead';
}

function leadDisplayName(doc: Doc): string {
  return text(doc.name) || [text(doc.firstName), text(doc.lastName)].filter(Boolean).join(' ');
}
function leadBusinessName(doc: Doc): string {
  return text(doc.businessName) || text(doc.company);
}

export function scopeFilter(scope: Scope): Doc {
  if (!scope) return {};
  return {
    $or: [
      { assignedAgentId: { $in: scope.agentIds } },
      { assignedSubAgentId: { $in: scope.agentIds } },
      { ownerId: { $in: scope.agentIds } },
    ],
  };
}

function pagination(query: CrmListQuery) {
  const page = Math.min(10000, Math.max(1, Number(query.page) || 1));
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

function listResult<T>(items: T[], total: number, page: number, limit: number) {
  return { items, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) };
}

function mapActivity(item: Doc): LeadActivity {
  return {
    id: String(item._id),
    type: item.type,
    message: String(item.message || ''),
    actorId: String(item.actorId || ''),
    actorName: String(item.actorName || 'Unknown'),
    createdAt: iso(item.createdAt) || new Date(0).toISOString(),
    ...(item.dueAt ? { dueAt: iso(item.dueAt) || undefined } : {}),
  };
}

export function mapLead(doc: Doc, activity: Doc[] = [], hasProposal = false): Lead {
  const stage = normalizeLeadStage(doc.status) || normalizeLeadStage(doc.stage) || 'new';
  const name = leadDisplayName(doc);
  const split = splitName(name);
  const businessName = leadBusinessName(doc);
  const estimatedBudget = num(doc.estimatedBudget ?? doc.estimatedValue);
  const createdAt = iso(doc.createdAt) || new Date(0).toISOString();
  const updatedAt = iso(doc.updatedAt) || createdAt;
  return {
    id: String(doc._id),
    reference: String(doc.reference || ''),
    name,
    firstName: text(doc.firstName) || split.firstName,
    lastName: text(doc.lastName) || split.lastName,
    email: text(doc.email),
    phone: text(doc.phone),
    company: businessName,
    businessName,
    website: text(doc.website),
    country: text(doc.country),
    source: (LEAD_SOURCES as readonly string[]).includes(doc.source) ? doc.source : 'manual',
    status: stage,
    stage,
    serviceInterest: Array.isArray(doc.serviceInterest)
      ? doc.serviceInterest.filter((item: unknown) => (SERVICE_INTERESTS as readonly string[]).includes(String(item)))
      : [],
    relationship: leadRelationship(doc, stage, hasProposal),
    assignedAgentId: doc.assignedAgentId ? String(doc.assignedAgentId) : null,
    assignedSubAgentId: doc.assignedSubAgentId ? String(doc.assignedSubAgentId) : null,
    estimatedValue: estimatedBudget,
    estimatedBudget,
    currency: text(doc.currency) || 'USD',
    notes: text(doc.notes),
    nextFollowUpAt: iso(doc.nextFollowUpAt),
    lastActivityAt: iso(doc.lastActivityAt) || updatedAt,
    referralCode: doc.referralCode ? String(doc.referralCode) : null,
    convertedClientId: doc.convertedClientId ? String(doc.convertedClientId) : null,
    salespersonId: doc.salespersonId ? String(doc.salespersonId) : null,
    affiliateId: doc.affiliateId ? String(doc.affiliateId) : null,
    createdAt,
    updatedAt,
    activity: activity.map(mapActivity),
  };
}

async function proposalLeadIds(db: Db, leadIds: string[]): Promise<Set<string>> {
  if (!leadIds.length) return new Set();
  const docs = await db.collection('crm_proposals')
    .find({ leadId: { $in: leadIds } } as never, { projection: { leadId: 1, deletedAt: 1 } } as never)
    .toArray() as Doc[];
  return new Set(docs.filter((doc) => !doc.deletedAt).map((doc) => String(doc.leadId)));
}

export function mapClient(doc: Doc): Client {
  return {
    id: String(doc._id),
    reference: String(doc.reference || ''),
    name: text(doc.name),
    email: text(doc.email),
    phone: text(doc.phone),
    company: text(doc.company),
    country: text(doc.country),
    address: text(doc.address),
    source: (LEAD_SOURCES as readonly string[]).includes(doc.source) ? doc.source : 'manual',
    status: doc.status === 'inactive' ? 'inactive' : 'active',
    assignedAgentId: doc.assignedAgentId ? String(doc.assignedAgentId) : null,
    assignedSubAgentId: doc.assignedSubAgentId ? String(doc.assignedSubAgentId) : null,
    notes: text(doc.notes),
    ownerId: doc.ownerId ? String(doc.ownerId) : '',
    createdAt: iso(doc.createdAt) || new Date(0).toISOString(),
    updatedAt: iso(doc.updatedAt) || iso(doc.createdAt) || new Date(0).toISOString(),
    affiliateId: doc.affiliateId ? String(doc.affiliateId) : null,
  };
}

function mapService(doc: Doc): ServiceCatalogItem {
  return {
    id: String(doc._id),
    name: text(doc.name),
    description: text(doc.description),
    category: text(doc.category) || 'General',
    pricingModel: ['fixed', 'hourly', 'monthly', 'custom'].includes(doc.pricingModel) ? doc.pricingModel : 'fixed',
    price: num(doc.price),
    currency: text(doc.currency) || 'USD',
    status: doc.status === 'inactive' ? 'inactive' : 'active',
    createdAt: iso(doc.createdAt) || new Date(0).toISOString(),
    updatedAt: iso(doc.updatedAt) || iso(doc.createdAt) || new Date(0).toISOString(),
  };
}

export function mapTask(doc: Doc): ProjectTask {
  return {
    id: String(doc._id),
    projectId: String(doc.projectId || ''),
    leadId: doc.leadId ? String(doc.leadId) : null,
    title: text(doc.title),
    description: text(doc.description),
    status: ['todo', 'in_progress', 'blocked', 'done'].includes(doc.status) ? doc.status : 'todo',
    priority: ['low', 'medium', 'high'].includes(doc.priority) ? doc.priority : 'medium',
    assigneeId: doc.assigneeId ? String(doc.assigneeId) : null,
    dueDate: iso(doc.dueDate),
    createdAt: iso(doc.createdAt) || new Date(0).toISOString(),
    updatedAt: iso(doc.updatedAt) || iso(doc.createdAt) || new Date(0).toISOString(),
  };
}

function mapProject(doc: Doc, tasks: Doc[] = [], clientName = ''): Project {
  const milestones = Array.isArray(doc.milestones) ? doc.milestones : [];
  return {
    id: String(doc._id),
    reference: String(doc.reference || ''),
    name: text(doc.name),
    clientId: String(doc.clientId || ''),
    clientName: String(clientName || doc.clientName || ''),
    serviceIds: Array.isArray(doc.serviceIds) ? doc.serviceIds.map(String) : [],
    description: text(doc.description),
    status: ['planning', 'active', 'on_hold', 'completed', 'cancelled'].includes(doc.status) ? doc.status : 'planning',
    progress: Math.min(100, Math.max(0, Number(doc.progress) || 0)),
    startDate: iso(doc.startDate),
    endDate: iso(doc.endDate),
    assignedAgentId: doc.assignedAgentId ? String(doc.assignedAgentId) : null,
    assignedSubAgentId: doc.assignedSubAgentId ? String(doc.assignedSubAgentId) : null,
    milestones: milestones.map((m: Doc) => ({
      id: String(m.id || m._id || ''),
      name: text(m.name),
      dueDate: iso(m.dueDate),
      status: ['pending', 'in_progress', 'completed'].includes(m.status) ? m.status : 'pending',
      progress: Math.min(100, Math.max(0, Number(m.progress) || 0)),
    })),
    tasks: tasks.map(mapTask),
    createdAt: iso(doc.createdAt) || new Date(0).toISOString(),
    updatedAt: iso(doc.updatedAt) || iso(doc.createdAt) || new Date(0).toISOString(),
  };
}

function mapProposal(doc: Doc): Proposal {
  return {
    id: String(doc._id),
    reference: String(doc.reference || ''),
    title: text(doc.title),
    leadId: doc.leadId ? String(doc.leadId) : null,
    clientId: doc.clientId ? String(doc.clientId) : null,
    projectName: text(doc.projectName),
    description: text(doc.description),
    amount: num(doc.amount),
    currency: text(doc.currency) || 'USD',
    status: ['draft', 'sent', 'accepted', 'rejected'].includes(doc.status) ? doc.status : 'draft',
    validUntil: iso(doc.validUntil),
    assignedAgentId: doc.assignedAgentId ? String(doc.assignedAgentId) : null,
    assignedSubAgentId: doc.assignedSubAgentId ? String(doc.assignedSubAgentId) : null,
    internalNotes: text(doc.internalNotes),
    ownerId: doc.ownerId ? String(doc.ownerId) : '',
    createdAt: iso(doc.createdAt) || new Date(0).toISOString(),
    updatedAt: iso(doc.updatedAt) || iso(doc.createdAt) || new Date(0).toISOString(),
  };
}

// Visibility must match scopeFilter (list queries): a record listable via
// ownerId must also be gettable by id, and vice versa.
export function assertVisible(doc: Doc, actor: ActorInput) {
  if (!actor.dataScope) return;
  const ids = [doc.assignedAgentId, doc.assignedSubAgentId, doc.ownerId].filter(Boolean).map(String);
  if (!ids.some((id) => actor.dataScope!.agentIds.includes(id))) {
    throw error(404, 'NOT_FOUND', 'Record not found.');
  }
}

export function isVisible(doc: Doc, actor: ActorInput): boolean {
  if (!actor.dataScope) return true;
  return [doc.assignedAgentId, doc.assignedSubAgentId, doc.ownerId]
    .some((value) => actor.dataScope!.agentIds.includes(String(value || '')));
}

export const NOT_DELETED: Doc = { deletedAt: { $exists: false } };

// Assignment guard for create/reassign. Super Admin (no dataScope) is unrestricted.
// Agent: only self as Agent, only own network (self + own Sub-Agents) as Sub-Agent.
// Sub-Agent: only self as Sub-Agent; an Agent id is accepted only inside its scope
// (same rule createLead already enforced). On update, keeping the existing
// assignment unchanged is always allowed (e.g. a Sub-Agent editing a record whose
// assigned Agent is its parent) — only *changing* it to another network is blocked.
function assertAssignmentInScope(
  actor: ActorInput,
  agentId: string | null,
  subAgentId: string | null,
  noun: string,
  existing?: { assignedAgentId: string | null; assignedSubAgentId: string | null },
) {
  if (!actor.dataScope) return;
  const scope = actor.dataScope.agentIds;
  const agentUnchanged = !!existing && agentId === existing.assignedAgentId;
  const subUnchanged = !!existing && subAgentId === existing.assignedSubAgentId;
  if (actor.role === 'agent') {
    if (agentId && agentId !== actor.id && !agentUnchanged) {
      throw error(403, 'PERMISSION_DENIED', `Agents can assign ${noun} only to themselves or their Sub-Agents.`);
    }
    if (subAgentId && !scope.includes(subAgentId) && !subUnchanged) {
      throw error(403, 'PERMISSION_DENIED', `Agents can assign ${noun} only to themselves or their Sub-Agents.`);
    }
  } else if (actor.role === 'sub_agent') {
    if (subAgentId && subAgentId !== actor.id && !subUnchanged) {
      throw error(403, 'PERMISSION_DENIED', `Sub-Agents can assign ${noun} only to themselves.`);
    }
    if (agentId && !scope.includes(agentId) && !agentUnchanged) {
      throw error(403, 'PERMISSION_DENIED', `Sub-Agents can only assign ${noun} within their own Agent network.`);
    }
  }
  // A partner must not unassign a record out of its own network (orphaning it);
  // only Super Admin can fully unassign. Keeping the pair unchanged is allowed.
  if (existing && !(agentUnchanged && subUnchanged)) {
    const inScope = [agentId, subAgentId].some((id) => !!id && scope.includes(id));
    if (!inScope) {
      throw error(403, 'PERMISSION_DENIED', `You can assign ${noun} only within your own network.`);
    }
  }
}

async function assertAssignedPartner(db: Db, agentId?: string | null, subAgentId?: string | null) {
  if (agentId) {
    const agent = await db.collection('partner_accounts').findOne({ _id: objectId(agentId), role: 'agent' } as never);
    if (!agent) throw error(400, 'VALIDATION_ERROR', 'Assigned Agent does not exist.');
  }
  if (subAgentId) {
    const sub = await db.collection('partner_accounts').findOne({ _id: objectId(subAgentId), role: 'sub_agent' } as never) as Doc | null;
    if (!sub) throw error(400, 'VALIDATION_ERROR', 'Assigned Sub-Agent does not exist.');
    if (agentId && String(sub.parentAgentId || '') !== String(agentId)) {
      throw error(400, 'VALIDATION_ERROR', 'Sub-Agent does not belong to the assigned Agent.');
    }
  }
}

// A salesperson (crm_salespeople) is usable only inside the caller's scope:
// owned by the caller or one of their Sub-Agents (Super Admin: anyone).
export async function assertSalespersonInScope(db: Db, salespersonId: string | null, actor: ActorInput) {
  if (!salespersonId) return;
  const oid = objectId(salespersonId);
  const doc = oid
    ? await db.collection('crm_salespeople').findOne({ _id: oid } as never) as Doc | null
    : null;
  if (!doc || doc.deletedAt) throw error(400, 'VALIDATION_ERROR', 'Salesperson does not exist.');
  if (actor.dataScope && !actor.dataScope.agentIds.includes(String(doc.ownerId || ''))) {
    throw error(403, 'PERMISSION_DENIED', 'Salespeople can be assigned only within your own network.');
  }
}

export async function recordAudit(db: Db, actor: ActorInput, action: string, target: string, details: Doc = {}) {
  await db.collection('partnership_audit_events').insertOne({
    action, actorId: actor.id, target, details, createdAt: new Date(),
  } as never);
}

export async function recordLeadActivity(
  db: Db,
  leadId: string,
  type: LeadActivity['type'],
  message: string,
  actor: ActorInput,
  dueAt?: Date | null,
) {
  await db.collection('crm_lead_activity').insertOne({
    leadId, type, message, actorId: actor.id, actorName: actor.name || 'CRM user', dueAt: dueAt || null, createdAt: new Date(),
  } as never);
}

export async function recordProjectActivity(db: Db, projectId: string, type: string, message: string, actor: ActorInput) {
  await db.collection('crm_project_activity').insertOne({
    projectId, type, message, actorId: actor.id, actorName: actor.name || 'CRM user', createdAt: new Date(),
  } as never);
}

function makeFilter(query: CrmListQuery, scope: Scope, fields: string[], extra?: (filters: Doc[]) => void) {
  const filters: Doc[] = [{ ...NOT_DELETED }];
  if (scope) filters.push(scopeFilter(scope));
  if (extra) extra(filters);
  if (query.agentId) filters.push({ $or: [{ assignedAgentId: query.agentId }, { assignedSubAgentId: query.agentId }] });
  const q = text(query.q) || text(query.search);
  if (q) {
    const pattern = new RegExp(escapeRegex(q), 'i');
    filters.push({ $or: fields.map((field) => ({ [field]: pattern })) });
  }
  return filters.length ? { $and: filters } : {};
}

function leadFilter(query: CrmListQuery, scope: Scope) {
  return makeFilter(
    query,
    scope,
    ['name', 'firstName', 'lastName', 'email', 'phone', 'company', 'businessName', 'website', 'reference'],
    (filters) => {
      const stage = normalizeLeadStage(query.stage || query.status);
      if (stage) filters.push({ status: { $in: stageStorageValues(stage) } });
      if (query.source && (LEAD_SOURCES as readonly string[]).includes(query.source)) filters.push({ source: query.source });
      if (text(query.country)) {
        filters.push({ country: new RegExp(`^${escapeRegex(text(query.country))}$`, 'i') });
      }
      // Created-date range. A date-only dateTo is inclusive of that whole day.
      const createdAt: Doc = {};
      const from = dateValue(query.dateFrom);
      if (from && !Number.isNaN(from.getTime())) createdAt.$gte = from;
      const toRaw = text(query.dateTo);
      const to = dateValue(toRaw);
      if (to && !Number.isNaN(to.getTime())) {
        createdAt.$lte = /^\d{4}-\d{2}-\d{2}$/.test(toRaw)
          ? new Date(to.getTime() + 24 * 60 * 60 * 1000 - 1)
          : to;
      }
      if (Object.keys(createdAt).length) filters.push({ createdAt });
    },
  );
}

function clientFilter(query: CrmListQuery, scope: Scope) {
  return makeFilter(query, scope, ['name', 'email', 'phone', 'company', 'reference'], (filters) => {
    if (query.status === 'active' || query.status === 'inactive') filters.push({ status: query.status });
    if (query.source && (LEAD_SOURCES as readonly string[]).includes(query.source)) filters.push({ source: query.source });
  });
}

function resolveAssignees(input: Doc, actor: ActorInput) {
  if (actor.dataScope && actor.role === 'sub_agent') {
    return { agentId: input.assignedAgentId ? String(input.assignedAgentId) : null, subAgentId: actor.id };
  }
  const agentId = actor.dataScope
    ? (input.assignedAgentId ? String(input.assignedAgentId) : actor.id)
    : (input.assignedAgentId ? String(input.assignedAgentId) : null);
  const subAgentId = actor.dataScope
    ? (input.assignedSubAgentId ? String(input.assignedSubAgentId) : null)
    : (input.assignedSubAgentId ? String(input.assignedSubAgentId) : null);
  return { agentId, subAgentId };
}

export async function listLeads(db: Db, query: CrmListQuery, actor: ActorInput) {
  const { page, limit, skip } = pagination(query);
  const filter = leadFilter(query, actor.dataScope ?? null);
  const collection = db.collection('crm_leads');
  const total = await collection.countDocuments(filter as never);
  const docs = await collection.find(filter as never).sort({ updatedAt: -1 }).skip(skip).limit(limit).toArray();
  const ids = docs.map((d: Doc) => String(d._id));
  const activities = ids.length
    ? await db.collection('crm_lead_activity').find({ leadId: { $in: ids } } as never).sort({ createdAt: -1 }).toArray()
    : [];
  const grouped = new Map<string, Doc[]>();
  activities.forEach((item: Doc) => grouped.set(String(item.leadId), [...(grouped.get(String(item.leadId)) || []), item]));
  const withProposal = await proposalLeadIds(db, ids);
  return listResult(
    docs.map((d: Doc) => mapLead(d, grouped.get(String(d._id)) || [], withProposal.has(String(d._id)))),
    total, page, limit,
  );
}

export async function getLead(db: Db, id: string, actor: ActorInput): Promise<Lead> {
  const oid = objectId(id);
  if (!oid) throw error(404, 'NOT_FOUND', 'Lead not found.');
  const doc = await db.collection('crm_leads').findOne({ _id: oid } as never) as Doc | null;
  if (!doc || doc.deletedAt) throw error(404, 'NOT_FOUND', 'Lead not found.');
  assertVisible(doc, actor);
  const activities = await db.collection('crm_lead_activity').find({ leadId: id } as never).sort({ createdAt: -1 }).toArray();
  const withProposal = await proposalLeadIds(db, [id]);
  return mapLead(doc, activities as Doc[], withProposal.has(id));
}

export async function createLead(db: Db, input: Doc, actor: ActorInput) {
  const { agentId, subAgentId } = resolveAssignees(input, actor);
  assertAssignmentInScope(actor, agentId, subAgentId, 'leads');
  await assertAssignedPartner(db, agentId, subAgentId);
  const salespersonId = input.salespersonId ? String(input.salespersonId) : null;
  await assertSalespersonInScope(db, salespersonId, actor);
  const now = new Date();
  const status = normalizeLeadStage(input.stage) || normalizeLeadStage(input.status) || 'new';
  const split = splitName(text(input.name));
  const firstName = text(input.firstName) || split.firstName;
  const lastName = text(input.lastName) || split.lastName;
  const businessName = text(input.businessName) || text(input.company);
  const estimatedBudget = num(input.estimatedBudget ?? input.estimatedValue);
  const doc = {
    reference: reference('LD'),
    name: text(input.name) || [firstName, lastName].filter(Boolean).join(' '),
    firstName,
    lastName,
    email: String(input.email || '').toLowerCase(),
    phone: text(input.phone),
    company: businessName,
    businessName,
    website: text(input.website),
    country: text(input.country),
    serviceInterest: Array.isArray(input.serviceInterest)
      ? input.serviceInterest.filter((item: unknown) => (SERVICE_INTERESTS as readonly string[]).includes(String(item)))
      : [],
    source: (LEAD_SOURCES as readonly string[]).includes(input.source) ? input.source : 'manual',
    status,
    assignedAgentId: agentId,
    assignedSubAgentId: subAgentId,
    ownerId: subAgentId || agentId,
    estimatedValue: estimatedBudget,
    estimatedBudget,
    currency: text(input.currency) || 'USD',
    notes: text(input.notes),
    nextFollowUpAt: dateValue(input.nextFollowUpAt),
    lastActivityAt: now,
    // Set only by internal callers (public referral intake); the CRM create
    // schema is strict and never accepts it from a partner request.
    referralCode: text(input.referralCode) || null,
    salespersonId,
    // Set only by internal callers (public affiliate attribution).
    affiliateId: text(input.affiliateId) || null,
    createdAt: now,
    updatedAt: now,
  };
  const result = await db.collection('crm_leads').insertOne(doc as never);
  await recordLeadActivity(db, String(result.insertedId), 'created', `Lead created in stage ${PIPELINE_STAGE_LABELS[status as PipelineStage]}.`, actor);
  await recordAudit(db, actor, 'lead_created', `lead:${result.insertedId}`, { reference: doc.reference });
  return getLead(db, String(result.insertedId), actor);
}

export async function updateLead(db: Db, id: string, input: Doc, actor: ActorInput) {
  const existing = await getLead(db, id, actor);
  const allowed: Doc = {};
  for (const field of ['phone', 'country', 'notes', 'currency', 'website']) {
    if (input[field] !== undefined) allowed[field] = text(input[field]);
  }
  // Name fields and their legacy alias stay in sync whichever side is edited.
  if (input.name !== undefined || input.firstName !== undefined || input.lastName !== undefined) {
    const split = splitName(text(input.name));
    const firstName = input.firstName !== undefined ? text(input.firstName) : (text(input.name) ? split.firstName : existing.firstName);
    const lastName = input.lastName !== undefined ? text(input.lastName) : (text(input.name) ? split.lastName : existing.lastName);
    allowed.firstName = firstName;
    allowed.lastName = lastName;
    allowed.name = [firstName, lastName].filter(Boolean).join(' ') || text(input.name) || existing.name;
  }
  if (input.businessName !== undefined || input.company !== undefined) {
    const businessName = input.businessName !== undefined ? text(input.businessName) : text(input.company);
    allowed.businessName = businessName;
    allowed.company = businessName;
  }
  if (input.serviceInterest !== undefined) {
    allowed.serviceInterest = Array.isArray(input.serviceInterest)
      ? input.serviceInterest.filter((item: unknown) => (SERVICE_INTERESTS as readonly string[]).includes(String(item)))
      : [];
  }
  if (input.email) allowed.email = String(input.email).toLowerCase();
  if (input.source && (LEAD_SOURCES as readonly string[]).includes(input.source)) allowed.source = input.source;
  if (input.estimatedBudget !== undefined || input.estimatedValue !== undefined) {
    const estimatedBudget = num(input.estimatedBudget ?? input.estimatedValue);
    allowed.estimatedBudget = estimatedBudget;
    allowed.estimatedValue = estimatedBudget;
  }
  if (input.salespersonId !== undefined) {
    const salespersonId = input.salespersonId ? String(input.salespersonId) : null;
    await assertSalespersonInScope(db, salespersonId, actor);
    allowed.salespersonId = salespersonId;
  }
  const nextStatus = normalizeLeadStage(input.pipelineStage || input.stage || input.status);
  if (nextStatus) allowed.status = nextStatus;
  if (input.nextFollowUpAt !== undefined) allowed.nextFollowUpAt = dateValue(input.nextFollowUpAt);
  if (input.assignedAgentId !== undefined || input.assignedSubAgentId !== undefined) {
    const agentId = input.assignedAgentId !== undefined
      ? (input.assignedAgentId ? String(input.assignedAgentId) : null)
      : existing.assignedAgentId;
    const subAgentId = input.assignedSubAgentId !== undefined
      ? (input.assignedSubAgentId ? String(input.assignedSubAgentId) : null)
      : existing.assignedSubAgentId;
    assertAssignmentInScope(actor, agentId, subAgentId, 'leads', existing);
    await assertAssignedPartner(db, agentId, subAgentId);
    allowed.assignedAgentId = agentId;
    allowed.assignedSubAgentId = subAgentId;
    allowed.ownerId = subAgentId || agentId;
  }
  const now = new Date();
  await db.collection('crm_leads').updateOne(
    { _id: objectId(id) } as never,
    { $set: { ...allowed, updatedAt: now, lastActivityAt: now } } as never,
  );
  if (allowed.status && allowed.status !== existing.status) {
    await recordLeadActivity(db, id, 'status', `Lead moved from ${PIPELINE_STAGE_LABELS[existing.status as PipelineStage]} to ${PIPELINE_STAGE_LABELS[allowed.status as PipelineStage]}.`, actor);
  } else if (Object.keys(allowed).length) {
    await recordLeadActivity(db, id, 'updated', 'Lead details updated.', actor);
  }
  if (allowed.assignedAgentId !== existing.assignedAgentId || allowed.assignedSubAgentId !== existing.assignedSubAgentId) {
    await recordLeadActivity(db, id, 'assignment', 'Lead assignment updated.', actor);
  }
  await recordAudit(db, actor, 'lead_updated', `lead:${id}`, {});
  return getLead(db, id, actor);
}

export async function assignLead(
  db: Db,
  id: string,
  input: { assignedAgentId?: string | null; assignedSubAgentId?: string | null; salespersonId?: string | null },
  actor: ActorInput,
) {
  const existing = await getLead(db, id, actor);
  const agentId = input.assignedAgentId !== undefined ? input.assignedAgentId : existing.assignedAgentId;
  const subAgentId = input.assignedSubAgentId !== undefined ? input.assignedSubAgentId : existing.assignedSubAgentId;
  assertAssignmentInScope(actor, agentId, subAgentId, 'leads', existing);
  await assertAssignedPartner(db, agentId, subAgentId);
  const set: Doc = {
    assignedAgentId: agentId,
    assignedSubAgentId: subAgentId,
    ownerId: subAgentId || agentId,
    updatedAt: new Date(),
    lastActivityAt: new Date(),
  };
  if (input.salespersonId !== undefined) {
    await assertSalespersonInScope(db, input.salespersonId, actor);
    set.salespersonId = input.salespersonId;
  }
  await db.collection('crm_leads').updateOne({ _id: objectId(id) } as never, { $set: set } as never);
  await recordLeadActivity(db, id, 'assignment', 'Lead assignment updated.', actor);
  await recordAudit(db, actor, 'lead_assigned', `lead:${id}`, {});
  return getLead(db, id, actor);
}

export async function moveLeadStage(db: Db, id: string, stageInput: string, actor: ActorInput) {
  const stage = normalizeLeadStage(stageInput);
  if (!stage) throw error(400, 'VALIDATION_ERROR', 'Choose a valid pipeline stage.');
  const existing = await getLead(db, id, actor);
  const now = new Date();
  await db.collection('crm_leads').updateOne(
    { _id: objectId(id) } as never,
    { $set: { status: stage, updatedAt: now, lastActivityAt: now } } as never,
  );
  if (existing.status === stage) return getLead(db, id, actor);
  await recordLeadActivity(db, id, 'status', `Lead moved from ${PIPELINE_STAGE_LABELS[existing.status as PipelineStage]} to ${PIPELINE_STAGE_LABELS[stage]}.`, actor);
  await recordAudit(db, actor, 'lead_stage_changed', `lead:${id}`, { from: existing.status, to: stage });
  return getLead(db, id, actor);
}

export async function scheduleFollowUp(db: Db, id: string, dueAt: Date, note: string, actor: ActorInput) {
  await getLead(db, id, actor);
  const now = new Date();
  await db.collection('crm_leads').updateOne(
    { _id: objectId(id) } as never,
    { $set: { nextFollowUpAt: dueAt, updatedAt: now, lastActivityAt: now } } as never,
  );
  await recordLeadActivity(db, id, 'follow_up', note || 'Follow-up scheduled.', actor, dueAt);
  await recordAudit(db, actor, 'lead_follow_up_scheduled', `lead:${id}`, {});
  return getLead(db, id, actor);
}

export async function convertLeadToClient(db: Db, id: string, actor: ActorInput) {
  const lead = await getLead(db, id, actor);
  const rawLead = await db.collection('crm_leads').findOne({ _id: objectId(id) } as never) as Doc | null;
  const alreadyConverted = lead.status === 'project_started'
    || lead.status === 'in_delivery'
    || !!rawLead?.convertedClientId
    || !!(await db.collection('crm_clients').findOne({ convertedFromLeadId: id } as never));
  if (alreadyConverted) {
    throw error(409, 'ALREADY_CONVERTED', 'This lead has already been converted to a client.');
  }
  const now = new Date();
  const clientDoc = {
    reference: reference('CL'),
    name: lead.name,
    email: lead.email,
    phone: lead.phone,
    company: lead.company,
    country: lead.country,
    address: '',
    source: lead.source,
    status: 'active',
    assignedAgentId: lead.assignedAgentId,
    assignedSubAgentId: lead.assignedSubAgentId,
    ownerId: lead.assignedSubAgentId || lead.assignedAgentId,
    notes: lead.notes,
    affiliateId: rawLead?.affiliateId ? String(rawLead.affiliateId) : null,
    salespersonId: rawLead?.salespersonId ? String(rawLead.salespersonId) : null,
    createdAt: now,
    updatedAt: now,
    convertedFromLeadId: id,
  };
  const result = await db.collection('crm_clients').insertOne(clientDoc as never);
  await db.collection('crm_leads').updateOne(
    { _id: objectId(id) } as never,
    { $set: { status: 'project_started', convertedClientId: String(result.insertedId), updatedAt: now, lastActivityAt: now } } as never,
  );
  await recordLeadActivity(db, id, 'converted', `Lead converted to client ${clientDoc.reference}.`, actor);
  await recordAudit(db, actor, 'lead_converted_to_client', `lead:${id}`, { clientId: String(result.insertedId) });
  const client = await db.collection('crm_clients').findOne({ _id: result.insertedId } as never) as Doc;
  return { lead: await getLead(db, id, actor), client: mapClient(client) };
}

export async function deleteLead(db: Db, id: string, actor: ActorInput) {
  await getLead(db, id, actor);
  await db.collection('crm_leads').updateOne({ _id: objectId(id) } as never, { $set: { status: 'lost', updatedAt: new Date(), deletedAt: new Date() } } as never);
  await recordLeadActivity(db, id, 'updated', 'Lead closed as lost.', actor);
  await recordAudit(db, actor, 'lead_deleted', `lead:${id}`, {});
  return { ok: true };
}


// ---------------------------------------------------------------------------
// CSV lead import: POST /api/crm/leads/import { csv }
// Header row: firstName,lastName,businessName,email,phone,website,country,
// estimatedBudget,notes (case-insensitive, extra columns ignored). Each data
// row is validated independently; valid rows are created scoped to the caller
// through createLead, invalid rows are reported with their 1-based file row
// number (header is row 1). Caps: 400k characters (validator), 500 data rows.
// ---------------------------------------------------------------------------
const CSV_IMPORT_MAX_ROWS = 500;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Minimal RFC-4180-style parser: quoted fields, embedded commas/newlines and
// doubled-quote escapes. Returns rows of trimmed cell strings.
function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const source = csv.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
      } else cell += char;
    } else if (char === '"' && cell === '') {
      quoted = true;
    } else if (char === ',') {
      row.push(cell.trim()); cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(cell.trim()); cell = '';
      rows.push(row); row = [];
    } else cell += char;
  }
  if (cell !== '' || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows;
}

export async function importLeadsCsv(db: Db, csv: string, actor: ActorInput) {
  const rows = parseCsv(csv);
  if (!rows.length) throw error(400, 'VALIDATION_ERROR', 'The CSV file is empty.');
  const headers = rows[0].map((header) => header.trim().toLowerCase());
  const column = (name: string) => headers.indexOf(name.toLowerCase());
  const required = ['firstName', 'lastName', 'email'];
  const missing = required.filter((name) => column(name) === -1);
  if (missing.length) {
    throw error(400, 'VALIDATION_ERROR', `CSV header is missing required column(s): ${missing.join(', ')}.`);
  }
  const dataRows = rows.slice(1);
  if (dataRows.length > CSV_IMPORT_MAX_ROWS) {
    throw error(400, 'VALIDATION_ERROR', `CSV import is limited to ${CSV_IMPORT_MAX_ROWS} rows per file.`);
  }
  const cell = (row: string[], name: string) => {
    const index = column(name);
    return index === -1 ? '' : text(row[index]).slice(0, 4000);
  };
  let created = 0;
  const errors: Array<{ row: number; message: string }> = [];
  for (let index = 0; index < dataRows.length; index += 1) {
    const row = dataRows[index];
    const rowNumber = index + 2; // header is row 1
    if (!row.some((value) => text(value))) continue; // blank line
    const firstName = cell(row, 'firstName');
    const lastName = cell(row, 'lastName');
    const email = cell(row, 'email').toLowerCase();
    const budgetRaw = cell(row, 'estimatedBudget');
    const website = cell(row, 'website');
    if (!firstName || !lastName) { errors.push({ row: rowNumber, message: 'First name and last name are required.' }); continue; }
    if (!EMAIL_PATTERN.test(email)) { errors.push({ row: rowNumber, message: 'A valid email is required.' }); continue; }
    if (budgetRaw && (!Number.isFinite(Number(budgetRaw)) || Number(budgetRaw) < 0)) {
      errors.push({ row: rowNumber, message: 'Estimated budget must be a number of 0 or more.' }); continue;
    }
    if (website && /\s/.test(website)) { errors.push({ row: rowNumber, message: 'Website must not contain spaces.' }); continue; }
    try {
      await createLead(db, {
        firstName: firstName.slice(0, 80),
        lastName: lastName.slice(0, 80),
        businessName: cell(row, 'businessName').slice(0, 180),
        email,
        phone: cell(row, 'phone').slice(0, 40),
        website: website.slice(0, 300),
        country: cell(row, 'country').slice(0, 80),
        estimatedBudget: budgetRaw ? Number(budgetRaw) : 0,
        notes: cell(row, 'notes'),
        source: 'manual',
      }, actor);
      created += 1;
    } catch (caught) {
      errors.push({ row: rowNumber, message: caught instanceof HttpError ? caught.message : 'Row could not be imported.' });
    }
  }
  await recordAudit(db, actor, 'leads_imported', 'leads:import', { created, skipped: errors.length });
  return { created, skipped: errors.length, errors };
}

// ---------------------------------------------------------------------------
// Soft leads (crm_soft_leads): lightweight captures scoped exactly like leads
// (assignedAgentId / assignedSubAgentId / ownerId). Converting creates a real
// lead (source manual, linked via softLeadId on the lead document) and marks
// the soft lead converted. Delete is a soft delete.
// ---------------------------------------------------------------------------
function mapSoftLead(doc: Doc): SoftLead {
  const createdAt = iso(doc.createdAt) || new Date(0).toISOString();
  return {
    id: String(doc._id),
    name: text(doc.name),
    email: text(doc.email),
    phone: text(doc.phone),
    businessName: text(doc.businessName) || text(doc.company),
    source: text(doc.source) || 'manual',
    note: text(doc.note) || text(doc.notes),
    status: doc.status === 'converted' ? 'converted' : 'open',
    convertedLeadId: doc.convertedLeadId ? String(doc.convertedLeadId) : null,
    assignedAgentId: doc.assignedAgentId ? String(doc.assignedAgentId) : null,
    assignedSubAgentId: doc.assignedSubAgentId ? String(doc.assignedSubAgentId) : null,
    ownerId: doc.ownerId ? String(doc.ownerId) : null,
    createdAt,
    updatedAt: iso(doc.updatedAt) || createdAt,
  };
}

async function getSoftLeadDoc(db: Db, id: string, actor: ActorInput): Promise<Doc> {
  const oid = objectId(id);
  if (!oid) throw error(404, 'NOT_FOUND', 'Soft lead not found.');
  const doc = await db.collection('crm_soft_leads').findOne({ _id: oid } as never) as Doc | null;
  if (!doc || doc.deletedAt) throw error(404, 'NOT_FOUND', 'Soft lead not found.');
  assertVisible(doc, actor);
  return doc;
}

export async function listSoftLeads(
  db: Db,
  query: { search?: string; q?: string; status?: string; page?: number; limit?: number },
  actor: ActorInput,
) {
  const scope = actor.dataScope ?? null;
  const page = Math.min(10000, Math.max(1, Number(query.page) || 1));
  const limit = Math.min(500, Math.max(1, Number(query.limit) || 100));
  const baseFilters: Doc[] = [{ ...NOT_DELETED }];
  if (scope) baseFilters.push(scopeFilter(scope));
  const collection = db.collection('crm_soft_leads');
  // Stats cover the caller's whole scoped set, not the search/status filter.
  const [statsTotal, statsConverted] = await Promise.all([
    collection.countDocuments({ $and: baseFilters } as never),
    collection.countDocuments({ $and: [...baseFilters, { status: 'converted' }] } as never),
  ]);
  const filters = [...baseFilters];
  if (query.status === 'open' || query.status === 'converted') filters.push({ status: query.status });
  const search = text(query.search) || text(query.q);
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filters.push({ $or: ['name', 'email', 'phone', 'businessName'].map((field) => ({ [field]: pattern })) });
  }
  const filter = { $and: filters };
  const total = await collection.countDocuments(filter as never);
  const docs = await collection.find(filter as never)
    .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray() as Doc[];
  return {
    items: docs.map(mapSoftLead),
    total,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
    stats: {
      total: statsTotal,
      converted: statsConverted,
      conversionRate: statsTotal ? Math.round((statsConverted / statsTotal) * 1000) / 10 : 0,
    },
  };
}

export async function createSoftLead(db: Db, input: Doc, actor: ActorInput) {
  const { agentId, subAgentId } = resolveAssignees(input, actor);
  assertAssignmentInScope(actor, agentId, subAgentId, 'soft leads');
  await assertAssignedPartner(db, agentId, subAgentId);
  const now = new Date();
  const doc = {
    name: text(input.name),
    email: text(input.email).toLowerCase(),
    phone: text(input.phone),
    businessName: text(input.businessName),
    source: text(input.source) || 'manual',
    note: text(input.note),
    status: 'open',
    convertedLeadId: null,
    assignedAgentId: agentId,
    assignedSubAgentId: subAgentId,
    ownerId: subAgentId || agentId,
    createdAt: now,
    updatedAt: now,
  };
  const result = await db.collection('crm_soft_leads').insertOne(doc as never);
  await recordAudit(db, actor, 'soft_lead_created', `soft_lead:${result.insertedId}`, {});
  return mapSoftLead(await getSoftLeadDoc(db, String(result.insertedId), actor));
}

export async function convertSoftLead(db: Db, id: string, actor: ActorInput) {
  const softLead = await getSoftLeadDoc(db, id, actor);
  if (softLead.status === 'converted' || softLead.convertedLeadId) {
    throw error(409, 'ALREADY_CONVERTED', 'This soft lead has already been converted to a lead.');
  }
  const split = splitName(text(softLead.name));
  const lead = await createLead(db, {
    firstName: split.firstName,
    lastName: split.lastName,
    name: text(softLead.name),
    businessName: text(softLead.businessName),
    // A phone-only soft lead converts with an empty email; the lead can be
    // completed later. (Direct lead creation still requires a valid email.)
    email: text(softLead.email),
    phone: text(softLead.phone),
    notes: text(softLead.note),
    source: 'manual',
    // A Sub-Agent's scope contains only itself, so passing the parent Agent
    // id would fail the assignment guard (same as direct lead creation);
    // the Agent still sees the lead through assignedSubAgentId.
    assignedAgentId: actor.role === 'sub_agent' ? undefined : (softLead.assignedAgentId || undefined),
    assignedSubAgentId: softLead.assignedSubAgentId || undefined,
  }, actor);
  const now = new Date();
  await db.collection('crm_leads').updateOne(
    { _id: objectId(lead.id) } as never,
    { $set: { softLeadId: id } } as never,
  );
  await db.collection('crm_soft_leads').updateOne(
    { _id: objectId(id) } as never,
    { $set: { status: 'converted', convertedLeadId: lead.id, convertedAt: now, updatedAt: now } } as never,
  );
  await recordAudit(db, actor, 'soft_lead_converted', `soft_lead:${id}`, { leadId: lead.id });
  return lead;
}

export async function deleteSoftLead(db: Db, id: string, actor: ActorInput) {
  await getSoftLeadDoc(db, id, actor);
  const now = new Date();
  await db.collection('crm_soft_leads').updateOne(
    { _id: objectId(id) } as never,
    { $set: { deletedAt: now, updatedAt: now } } as never,
  );
  await recordAudit(db, actor, 'soft_lead_deleted', `soft_lead:${id}`, {});
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Today: follow-ups due, overdue project tasks, stale leads. All scoped to
// the caller's network (Super Admin sees everything). Counts are complete;
// item lists are capped at 50, soonest/oldest first.
// ---------------------------------------------------------------------------
const TODAY_ITEM_LIMIT = 50;
const STALE_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

export function validDate(value: unknown): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

async function scopedProjects(db: Db, actor: ActorInput): Promise<Doc[]> {
  const scope = actor.dataScope ?? null;
  const filters: Doc[] = [{ ...NOT_DELETED }];
  if (scope) filters.push(scopeFilter(scope));
  return db.collection('crm_projects').find({ $and: filters } as never)
    .sort({ updatedAt: -1 }).limit(2000).toArray() as Promise<Doc[]>;
}

async function openTasksDueBy(db: Db, actor: ActorInput, dueBy: Date): Promise<Array<{ task: Doc; project: Doc }>> {
  const projects = await scopedProjects(db, actor);
  if (!projects.length) return [];
  const byId = new Map(projects.map((project) => [String(project._id), project]));
  const tasks = await db.collection('crm_tasks')
    .find({ projectId: { $in: [...byId.keys()] }, dueDate: { $lte: dueBy } } as never)
    .sort({ dueDate: 1 }).limit(2000).toArray() as Doc[];
  return tasks
    .filter((task) => !task.deletedAt && task.status !== 'done' && validDate(task.dueDate))
    .map((task) => ({ task, project: byId.get(String(task.projectId))! }))
    .filter((entry) => entry.project);
}

export async function getCrmToday(db: Db, actor: ActorInput): Promise<CrmToday> {
  const scope = actor.dataScope ?? null;
  const now = new Date();
  const staleBefore = new Date(now.getTime() - STALE_AFTER_MS);
  const leads = db.collection('crm_leads');
  const scopedLeadFilters = (): Doc[] => {
    const filters: Doc[] = [{ ...NOT_DELETED }];
    if (scope) filters.push(scopeFilter(scope));
    return filters;
  };
  const [followUpDocs, staleDocs, overdue] = await Promise.all([
    leads.find({
      $and: [...scopedLeadFilters(), { nextFollowUpAt: { $lte: now } }, { status: { $in: ACTIVE_STAGE_STORAGE_VALUES } }],
    } as never).sort({ nextFollowUpAt: 1 }).limit(2000).toArray() as Promise<Doc[]>,
    leads.find({
      $and: [
        ...scopedLeadFilters(),
        { status: { $in: ACTIVE_STAGE_STORAGE_VALUES } },
        {
          $or: [
            { lastActivityAt: { $lte: staleBefore } },
            { lastActivityAt: { $exists: false }, updatedAt: { $lte: staleBefore } },
            { lastActivityAt: null, updatedAt: { $lte: staleBefore } },
          ],
        },
      ],
    } as never).sort({ lastActivityAt: 1 }).limit(2000).toArray() as Promise<Doc[]>,
    openTasksDueBy(db, actor, now),
  ]);
  // $lte on a date also matches null/missing in MongoDB type order, so the
  // exact due/stale checks are re-applied here on real dates.
  const followUps = followUpDocs.filter((doc) => {
    const due = validDate(doc.nextFollowUpAt);
    return due && due.getTime() <= now.getTime();
  });
  const stale = staleDocs
    .map((doc) => ({ doc, lastActivity: validDate(doc.lastActivityAt) || validDate(doc.updatedAt) || validDate(doc.createdAt) }))
    .filter((entry) => entry.lastActivity && entry.lastActivity.getTime() < staleBefore.getTime())
    .sort((a, b) => a.lastActivity!.getTime() - b.lastActivity!.getTime());
  const overdueTasks = overdue.filter(({ task }) => validDate(task.dueDate)!.getTime() < now.getTime());
  return {
    followUpsDue: {
      count: followUps.length,
      items: followUps.slice(0, TODAY_ITEM_LIMIT).map((doc) => ({
        id: String(doc._id),
        name: leadDisplayName(doc),
        businessName: leadBusinessName(doc),
        stage: normalizeLeadStage(doc.status) || 'new',
        nextFollowUpAt: validDate(doc.nextFollowUpAt)!.toISOString(),
      })),
    },
    overdueTasks: {
      count: overdueTasks.length,
      items: overdueTasks.slice(0, TODAY_ITEM_LIMIT).map(({ task, project }) => ({
        id: String(task._id),
        projectId: String(task.projectId),
        projectName: text(project.name),
        title: text(task.title),
        dueDate: validDate(task.dueDate)!.toISOString(),
        status: ['todo', 'in_progress', 'blocked', 'done'].includes(task.status) ? task.status : 'todo',
      })),
    },
    staleLeads: {
      count: stale.length,
      items: stale.slice(0, TODAY_ITEM_LIMIT).map(({ doc, lastActivity }) => ({
        id: String(doc._id),
        name: leadDisplayName(doc),
        businessName: leadBusinessName(doc),
        stage: normalizeLeadStage(doc.status) || 'new',
        lastActivityAt: lastActivity!.toISOString(),
      })),
    },
  };
}

// Phase 2 client relation, derived on read:
//   affiliate - client came through an affiliate link (affiliateId set)
//   sub_agent - owned/assigned to a Sub-Agent other than the caller
//               (for Super Admin: any assigned Sub-Agent)
//   direct    - everything else (the caller's own client)
export function clientRelation(doc: Doc, actor: ActorInput): 'direct' | 'sub_agent' | 'affiliate' {
  if (doc.affiliateId) return 'affiliate';
  const subId = doc.assignedSubAgentId ? String(doc.assignedSubAgentId) : null;
  const ownerId = doc.ownerId ? String(doc.ownerId) : null;
  if (!actor.dataScope) return subId ? 'sub_agent' : 'direct';
  if (subId && subId !== actor.id) return 'sub_agent';
  if (ownerId && ownerId !== actor.id && actor.dataScope.agentIds.includes(ownerId)) return 'sub_agent';
  return 'direct';
}

async function enrichClients(db: Db, docs: Doc[], actor: ActorInput) {
  const ids = docs.map((doc) => String(doc._id));
  const [projects, invoices] = ids.length ? await Promise.all([
    db.collection('crm_projects').find({ clientId: { $in: ids } } as never).toArray() as Promise<Doc[]>,
    db.collection('crm_invoices').find({ clientId: { $in: ids }, status: 'paid' } as never).toArray() as Promise<Doc[]>,
  ]) : [[], []];
  const projectCounts = new Map<string, number>();
  for (const project of projects) {
    if (project.deletedAt || !isVisible(project, actor)) continue;
    const key = String(project.clientId);
    projectCounts.set(key, (projectCounts.get(key) || 0) + 1);
  }
  const revenueByClient = new Map<string, Record<string, number>>();
  for (const invoice of invoices) {
    if (invoice.deletedAt) continue;
    const key = String(invoice.clientId);
    const currency = text(invoice.currency) || 'USD';
    const entry = revenueByClient.get(key) || {};
    entry[currency] = Math.round(((entry[currency] || 0) + num(invoice.amount)) * 100) / 100;
    revenueByClient.set(key, entry);
  }
  return docs.map((doc) => {
    const byCurrency = revenueByClient.get(String(doc._id)) || {};
    // revenueTotal is in revenueCurrency (largest paid currency, USD on ties);
    // the full split is in revenueByCurrency. No FX conversion is invented.
    const revenueCurrency = Object.entries(byCurrency)
      .sort((a, b) => (b[1] - a[1]) || (a[0] === 'USD' ? -1 : b[0] === 'USD' ? 1 : a[0].localeCompare(b[0])))[0]?.[0] || 'USD';
    return {
      ...mapClient(doc),
      projectsCount: projectCounts.get(String(doc._id)) || 0,
      revenueTotal: byCurrency[revenueCurrency] || 0,
      revenueCurrency,
      revenueByCurrency: byCurrency,
      relation: clientRelation(doc, actor),
    };
  });
}

export async function listClients(db: Db, query: CrmListQuery, actor: ActorInput) {
  const { page, limit, skip } = pagination(query);
  const filter = clientFilter(query, actor.dataScope ?? null);
  const collection = db.collection('crm_clients');
  const relation = ['direct', 'sub_agent', 'affiliate'].includes(String(query.relation || ''))
    ? String(query.relation)
    : null;
  if (relation) {
    // Relation is derived, so filter the scoped set before paginating.
    const all = await collection.find(filter as never).sort({ updatedAt: -1 }).limit(5000).toArray() as Doc[];
    const filtered = all.filter((doc) => clientRelation(doc, actor) === relation);
    const items = await enrichClients(db, filtered.slice(skip, skip + limit), actor);
    return listResult(items, filtered.length, page, limit);
  }
  const total = await collection.countDocuments(filter as never);
  const docs = await collection.find(filter as never).sort({ updatedAt: -1 }).skip(skip).limit(limit).toArray() as Doc[];
  return listResult(await enrichClients(db, docs, actor), total, page, limit);
}

export async function getClient(db: Db, id: string, actor: ActorInput): Promise<Client> {
  const oid = objectId(id);
  if (!oid) throw error(404, 'NOT_FOUND', 'Client not found.');
  const doc = await db.collection('crm_clients').findOne({ _id: oid } as never) as Doc | null;
  if (!doc || doc.deletedAt) throw error(404, 'NOT_FOUND', 'Client not found.');
  assertVisible(doc, actor);
  return mapClient(doc);
}

export async function getClientDetail(db: Db, id: string, actor: ActorInput) {
  const client = await getClient(db, id, actor);
  const projects = await db.collection('crm_projects').find({ clientId: id } as never).sort({ updatedAt: -1 }).toArray();
  const scopedProjects = (projects as Doc[]).filter((p) => !p.deletedAt && isVisible(p, actor));
  const proposals = await db.collection('crm_proposals').find({ clientId: id } as never).sort({ updatedAt: -1 }).toArray();
  const scopedProposals = (proposals as Doc[]).filter((p) => !p.deletedAt && isVisible(p, actor));
  const leads = await db.collection('crm_leads').find({ email: client.email } as never).sort({ updatedAt: -1 }).toArray();
  const scopedLeads = (leads as Doc[]).filter((l) => !l.deletedAt && isVisible(l, actor));
  const withProposal = await proposalLeadIds(db, scopedLeads.map((l) => String(l._id)));
  return {
    client,
    projects: scopedProjects.map((p: Doc) => mapProject(p as Doc)),
    proposals: scopedProposals.map(mapProposal),
    leads: scopedLeads.map((l: Doc) => mapLead(l as Doc, [], withProposal.has(String(l._id)))),
  };
}

export async function createClient(db: Db, input: Doc, actor: ActorInput) {
  const { agentId, subAgentId } = resolveAssignees(input, actor);
  assertAssignmentInScope(actor, agentId, subAgentId, 'clients');
  await assertAssignedPartner(db, agentId, subAgentId);
  const now = new Date();
  const doc = {
    reference: reference('CL'),
    name: input.name,
    email: String(input.email).toLowerCase(),
    phone: text(input.phone),
    company: text(input.company),
    country: text(input.country),
    address: text(input.address),
    source: (LEAD_SOURCES as readonly string[]).includes(input.source) ? input.source : 'manual',
    status: input.status === 'inactive' ? 'inactive' : 'active',
    assignedAgentId: agentId,
    assignedSubAgentId: subAgentId,
    ownerId: subAgentId || agentId,
    notes: text(input.notes),
    createdAt: now,
    updatedAt: now,
  };
  const result = await db.collection('crm_clients').insertOne(doc as never);
  await recordAudit(db, actor, 'client_created', `client:${result.insertedId}`, { reference: doc.reference });
  return getClient(db, String(result.insertedId), actor);
}

export async function updateClient(db: Db, id: string, input: Doc, actor: ActorInput) {
  const existing = await getClient(db, id, actor);
  const allowed: Doc = {};
  for (const field of ['name', 'phone', 'company', 'country', 'address', 'notes']) {
    if (input[field] !== undefined) allowed[field] = text(input[field]);
  }
  if (input.email) allowed.email = String(input.email).toLowerCase();
  if (input.source && (LEAD_SOURCES as readonly string[]).includes(input.source)) allowed.source = input.source;
  if (input.status === 'active' || input.status === 'inactive') allowed.status = input.status;
  if (input.assignedAgentId !== undefined || input.assignedSubAgentId !== undefined) {
    const agentId = input.assignedAgentId !== undefined
      ? (input.assignedAgentId ? String(input.assignedAgentId) : null)
      : existing.assignedAgentId;
    const subAgentId = input.assignedSubAgentId !== undefined
      ? (input.assignedSubAgentId ? String(input.assignedSubAgentId) : null)
      : existing.assignedSubAgentId;
    assertAssignmentInScope(actor, agentId, subAgentId, 'clients', existing);
    await assertAssignedPartner(db, agentId, subAgentId);
    allowed.assignedAgentId = agentId;
    allowed.assignedSubAgentId = subAgentId;
    allowed.ownerId = subAgentId || agentId;
  }
  await db.collection('crm_clients').updateOne({ _id: objectId(id) } as never, { $set: { ...allowed, updatedAt: new Date() } } as never);
  await recordAudit(db, actor, 'client_updated', `client:${id}`, {});
  return getClient(db, id, actor);
}

export async function deleteClient(db: Db, id: string, actor: ActorInput) {
  await getClient(db, id, actor);
  await db.collection('crm_clients').updateOne({ _id: objectId(id) } as never, { $set: { status: 'inactive', updatedAt: new Date(), deletedAt: new Date() } } as never);
  await recordAudit(db, actor, 'client_deleted', `client:${id}`, {});
  return { ok: true };
}

function scopedFilter(scope: Scope): Doc {
  if (!scope) return {};
  return {
    $or: [
      { assignedAgentId: { $in: scope.agentIds } },
      { assignedSubAgentId: { $in: scope.agentIds } },
      { ownerId: { $in: scope.agentIds } },
    ],
  };
}

const SERVICE_PRICING_MODELS = ['fixed', 'hourly', 'monthly', 'custom'];
const PROJECT_STATUSES = ['planning', 'active', 'on_hold', 'completed', 'cancelled'];
const PROPOSAL_STATUSES = ['draft', 'sent', 'accepted', 'rejected'];

export async function listServices(db: Db, query: CrmListQuery) {
  const { page, limit, skip } = pagination(query);
  const filters: Doc[] = [{ ...NOT_DELETED }];
  if (query.status === 'active' || query.status === 'inactive') filters.push({ status: query.status });
  const q = text(query.q) || text(query.search);
  if (q) {
    const pattern = new RegExp(escapeRegex(q), 'i');
    filters.push({ $or: [{ name: pattern }, { category: pattern }, { description: pattern }] });
  }
  const filter = filters.length ? { $and: filters } : {};
  const collection = db.collection('crm_services');
  const total = await collection.countDocuments(filter as never);
  const docs = await collection.find(filter as never).sort({ name: 1 }).skip(skip).limit(limit).toArray();
  return listResult(docs.map((d: Doc) => mapService(d as Doc)), total, page, limit);
}

export async function getService(db: Db, id: string): Promise<ServiceCatalogItem> {
  const oid = objectId(id);
  if (!oid) throw error(404, 'NOT_FOUND', 'Service not found.');
  const doc = await db.collection('crm_services').findOne({ _id: oid } as never) as Doc | null;
  if (!doc || doc.deletedAt) throw error(404, 'NOT_FOUND', 'Service not found.');
  return mapService(doc);
}

export async function createService(db: Db, input: Doc, actor: ActorInput) {
  const now = new Date();
  const doc = {
    name: text(input.name),
    description: text(input.description),
    category: text(input.category) || 'General',
    pricingModel: SERVICE_PRICING_MODELS.includes(input.pricingModel) ? input.pricingModel : 'fixed',
    price: num(input.price),
    currency: text(input.currency) || 'USD',
    status: input.status === 'inactive' ? 'inactive' : 'active',
    createdAt: now,
    updatedAt: now,
  };
  const result = await db.collection('crm_services').insertOne(doc as never);
  await recordAudit(db, actor, 'service_created', `service:${result.insertedId}`, { name: doc.name });
  return getService(db, String(result.insertedId));
}

export async function updateService(db: Db, id: string, input: Doc, actor: ActorInput) {
  await getService(db, id);
  const allowed: Doc = {};
  for (const field of ['name', 'description', 'category', 'currency']) {
    if (input[field] !== undefined) allowed[field] = text(input[field]);
  }
  if (input.pricingModel && SERVICE_PRICING_MODELS.includes(input.pricingModel)) allowed.pricingModel = input.pricingModel;
  if (input.price !== undefined) allowed.price = num(input.price);
  if (input.status === 'active' || input.status === 'inactive') allowed.status = input.status;
  await db.collection('crm_services').updateOne({ _id: objectId(id) } as never, { $set: { ...allowed, updatedAt: new Date() } } as never);
  await recordAudit(db, actor, 'service_updated', `service:${id}`, {});
  return getService(db, id);
}

export async function deleteService(db: Db, id: string, actor: ActorInput) {
  await getService(db, id);
  await db.collection('crm_services').updateOne({ _id: objectId(id) } as never, { $set: { status: 'inactive', updatedAt: new Date(), deletedAt: new Date() } } as never);
  await recordAudit(db, actor, 'service_deleted', `service:${id}`, {});
  return { ok: true };
}

function projectFilter(query: CrmListQuery, scope: Scope) {
  return makeFilter(query, scope, ['name', 'reference', 'description'], (filters) => {
    if (query.clientId && /^[a-f\d]{24}$/i.test(query.clientId)) filters.push({ clientId: query.clientId });
    if (query.status && PROJECT_STATUSES.includes(query.status)) filters.push({ status: query.status });
  });
}

async function projectWithDetails(db: Db, doc: Doc): Promise<Project> {
  const tasks = (await db.collection('crm_tasks').find({ projectId: String(doc._id) } as never).sort({ createdAt: 1 }).toArray() as Doc[])
    .filter((task) => !task.deletedAt);
  let clientName = text(doc.clientName);
  const clientOid = objectId(doc.clientId);
  if (clientOid && !clientName) {
    const client = await db.collection('crm_clients').findOne({ _id: clientOid } as never) as Doc | null;
    clientName = client && !client.deletedAt ? text(client.name) : '';
  }
  return mapProject(doc, tasks as Doc[], clientName);
}

export async function listProjects(db: Db, query: CrmListQuery, actor: ActorInput) {
  const { page, limit, skip } = pagination(query);
  const filter = projectFilter(query, actor.dataScope ?? null);
  const collection = db.collection('crm_projects');
  const total = await collection.countDocuments(filter as never);
  const docs = await collection.find(filter as never).sort({ updatedAt: -1 }).skip(skip).limit(limit).toArray();
  const items: Project[] = [];
  for (const doc of docs as Doc[]) items.push(await projectWithDetails(db, doc));
  return listResult(items, total, page, limit);
}

export async function getProject(db: Db, id: string, actor: ActorInput): Promise<Project> {
  const oid = objectId(id);
  if (!oid) throw error(404, 'NOT_FOUND', 'Project not found.');
  const doc = await db.collection('crm_projects').findOne({ _id: oid } as never) as Doc | null;
  if (!doc || doc.deletedAt) throw error(404, 'NOT_FOUND', 'Project not found.');
  assertVisible(doc, actor);
  return projectWithDetails(db, doc);
}

export async function createProject(db: Db, input: Doc, actor: ActorInput) {
  const clientOid = objectId(input.clientId);
  if (!clientOid) throw error(400, 'VALIDATION_ERROR', 'Choose a valid client.');
  const client = await db.collection('crm_clients').findOne({ _id: clientOid } as never) as Doc | null;
  if (!client || client.deletedAt) throw error(404, 'NOT_FOUND', 'Client not found.');
  assertVisible(client, actor);
  const { agentId, subAgentId } = resolveAssignees(input, actor);
  assertAssignmentInScope(actor, agentId, subAgentId, 'projects');
  await assertAssignedPartner(db, agentId, subAgentId);
  const milestones = (Array.isArray(input.milestones) ? input.milestones : []).map((item: Doc) => ({
    id: item.id ? String(item.id) : reference('MS'),
    name: text(item.name),
    dueDate: dateValue(item.dueDate),
    status: ['pending', 'in_progress', 'completed'].includes(item.status) ? item.status : 'pending',
    progress: Math.min(100, Math.max(0, Number(item.progress) || 0)),
  }));
  const now = new Date();
  const doc = {
    reference: reference('PR'),
    name: text(input.name),
    clientId: input.clientId,
    clientName: text(client.name),
    serviceIds: Array.isArray(input.serviceIds) ? input.serviceIds.map(String) : [],
    description: text(input.description),
    status: PROJECT_STATUSES.includes(input.status) ? input.status : 'planning',
    progress: Math.min(100, Math.max(0, Number(input.progress) || 0)),
    startDate: dateValue(input.startDate),
    endDate: dateValue(input.endDate),
    assignedAgentId: agentId,
    assignedSubAgentId: subAgentId,
    ownerId: subAgentId || agentId,
    milestones,
    createdAt: now,
    updatedAt: now,
  };
  const result = await db.collection('crm_projects').insertOne(doc as never);
  await recordProjectActivity(db, String(result.insertedId), 'created', `Project created with ${milestones.length} milestone(s).`, actor);
  await recordAudit(db, actor, 'project_created', `project:${result.insertedId}`, { reference: doc.reference });
  return getProject(db, String(result.insertedId), actor);
}

export async function updateProject(db: Db, id: string, input: Doc, actor: ActorInput) {
  const existing = await getProject(db, id, actor);
  const allowed: Doc = {};
  for (const field of ['name', 'description']) {
    if (input[field] !== undefined) allowed[field] = text(input[field]);
  }
  if (input.status && PROJECT_STATUSES.includes(input.status)) allowed.status = input.status;
  if (input.progress !== undefined) allowed.progress = Math.min(100, Math.max(0, Number(input.progress) || 0));
  if (input.startDate !== undefined) allowed.startDate = dateValue(input.startDate);
  if (input.endDate !== undefined) allowed.endDate = dateValue(input.endDate);
  if (input.serviceIds !== undefined) allowed.serviceIds = Array.isArray(input.serviceIds) ? input.serviceIds.map(String) : [];
  if (input.milestones !== undefined) {
    allowed.milestones = (Array.isArray(input.milestones) ? input.milestones : []).map((item: Doc) => ({
      id: item.id ? String(item.id) : reference('MS'),
      name: text(item.name),
      dueDate: dateValue(item.dueDate),
      status: ['pending', 'in_progress', 'completed'].includes(item.status) ? item.status : 'pending',
      progress: Math.min(100, Math.max(0, Number(item.progress) || 0)),
    }));
  }
  if (input.assignedAgentId !== undefined || input.assignedSubAgentId !== undefined) {
    const agentId = input.assignedAgentId !== undefined
      ? (input.assignedAgentId ? String(input.assignedAgentId) : existing.assignedAgentId)
      : existing.assignedAgentId;
    const subAgentId = input.assignedSubAgentId !== undefined
      ? (input.assignedSubAgentId ? String(input.assignedSubAgentId) : existing.assignedSubAgentId)
      : existing.assignedSubAgentId;
    assertAssignmentInScope(actor, agentId, subAgentId, 'projects', existing);
    await assertAssignedPartner(db, agentId, subAgentId);
    allowed.assignedAgentId = agentId;
    allowed.assignedSubAgentId = subAgentId;
    allowed.ownerId = subAgentId || agentId;
  }
  await db.collection('crm_projects').updateOne({ _id: objectId(id) } as never, { $set: { ...allowed, updatedAt: new Date() } } as never);
  await recordProjectActivity(db, id, 'updated', 'Project details updated.', actor);
  await recordAudit(db, actor, 'project_updated', `project:${id}`, {});
  return getProject(db, id, actor);
}

// Phase 2: a task may link to a project, a lead, both, or neither. Linked
// records must be in scope; ownerId/assignment fields scope unlinked tasks.
export async function createTask(db: Db, input: Doc, actor: ActorInput) {
  const project = input.projectId ? await getProject(db, String(input.projectId), actor) : null;
  const lead = input.leadId ? await getLead(db, String(input.leadId), actor) : null;
  const assigneeId = input.assigneeId ? String(input.assigneeId) : null;
  if (assigneeId) {
    const account = await db.collection('partner_accounts').findOne({ _id: objectId(assigneeId) } as never) as Doc | null;
    if (!account) throw error(400, 'VALIDATION_ERROR', 'Task assignee does not exist.');
    if (actor.dataScope && !actor.dataScope.agentIds.includes(assigneeId)) {
      throw error(403, 'PERMISSION_DENIED', 'Tasks can be assigned only within your own network.');
    }
  }
  const now = new Date();
  const doc = {
    projectId: project ? project.id : null,
    leadId: lead ? lead.id : null,
    title: text(input.title),
    description: text(input.description),
    status: ['todo', 'in_progress', 'blocked', 'done'].includes(input.status) ? input.status : 'todo',
    priority: ['low', 'medium', 'high'].includes(input.priority) ? input.priority : 'medium',
    assigneeId,
    ownerId: actor.dataScope ? actor.id : (assigneeId || null),
    assignedAgentId: actor.role === 'agent' ? actor.id : (lead?.assignedAgentId || project?.assignedAgentId || null),
    assignedSubAgentId: actor.role === 'sub_agent' ? actor.id : (lead?.assignedSubAgentId || project?.assignedSubAgentId || null),
    dueDate: dateValue(input.dueDate),
    createdAt: now,
    updatedAt: now,
  };
  const result = await db.collection('crm_tasks').insertOne(doc as never);
  if (project) await recordProjectActivity(db, project.id, 'task', `Task created: ${doc.title}.`, actor);
  await recordAudit(db, actor, 'project_task_created', `task:${result.insertedId}`, { projectId: project?.id || null, leadId: lead?.id || null });
  const created = await db.collection('crm_tasks').findOne({ _id: result.insertedId } as never) as Doc;
  return mapTask(created);
}

export async function updateTask(db: Db, id: string, input: Doc, actor: ActorInput) {
  const oid = objectId(id);
  if (!oid) throw error(404, 'NOT_FOUND', 'Task not found.');
  const existing = await db.collection('crm_tasks').findOne({ _id: oid } as never) as Doc | null;
  if (!existing || existing.deletedAt) throw error(404, 'NOT_FOUND', 'Task not found.');
  // Scope: via the linked project/lead when present, else the task itself.
  if (existing.projectId) await getProject(db, String(existing.projectId), actor);
  else if (existing.leadId) await getLead(db, String(existing.leadId), actor);
  else assertVisible(existing, actor);
  const allowed: Doc = {};
  for (const field of ['title', 'description']) {
    if (input[field] !== undefined) allowed[field] = text(input[field]);
  }
  if (input.status && ['todo', 'in_progress', 'blocked', 'done'].includes(input.status)) allowed.status = input.status;
  if (input.priority && ['low', 'medium', 'high'].includes(input.priority)) allowed.priority = input.priority;
  if (input.assigneeId !== undefined) allowed.assigneeId = input.assigneeId ? String(input.assigneeId) : null;
  if (input.dueDate !== undefined) allowed.dueDate = dateValue(input.dueDate);
  if (input.projectId !== undefined) {
    allowed.projectId = input.projectId ? (await getProject(db, String(input.projectId), actor)).id : null;
  }
  if (input.leadId !== undefined) {
    allowed.leadId = input.leadId ? (await getLead(db, String(input.leadId), actor)).id : null;
  }
  if (allowed.assigneeId) {
    const account = await db.collection('partner_accounts').findOne({ _id: objectId(allowed.assigneeId) } as never) as Doc | null;
    if (!account) throw error(400, 'VALIDATION_ERROR', 'Task assignee does not exist.');
    if (actor.dataScope && !actor.dataScope.agentIds.includes(String(allowed.assigneeId))
      && String(allowed.assigneeId) !== String(existing.assigneeId || '')) {
      throw error(403, 'PERMISSION_DENIED', 'Tasks can be assigned only within your own network.');
    }
  }
  await db.collection('crm_tasks').updateOne({ _id: oid } as never, { $set: { ...allowed, updatedAt: new Date() } } as never);
  const projectId = allowed.projectId !== undefined ? allowed.projectId : existing.projectId;
  if (projectId) await recordProjectActivity(db, String(projectId), 'task', `Task updated: ${allowed.title || existing.title}.`, actor);
  await recordAudit(db, actor, 'project_task_updated', `task:${id}`, {});
  const updated = await db.collection('crm_tasks').findOne({ _id: oid } as never) as Doc;
  return mapTask(updated);
}

export async function addProjectNote(db: Db, id: string, note: string, actor: ActorInput) {
  const project = await getProject(db, id, actor);
  await recordProjectActivity(db, project.id, 'note', note, actor);
  await recordAudit(db, actor, 'project_note_added', `project:${project.id}`, {});
  return { ok: true };
}

export async function listProjectActivity(db: Db, id: string, actor: ActorInput) {
  const project = await getProject(db, id, actor);
  const docs = await db.collection('crm_project_activity').find({ projectId: project.id } as never).sort({ createdAt: -1 }).limit(100).toArray();
  return { items: (docs as Doc[]).map((item) => ({
    id: String(item._id),
    type: String(item.type || 'note'),
    message: String(item.message || ''),
    actorId: String(item.actorId || ''),
    actorName: String(item.actorName || 'Unknown'),
    createdAt: iso(item.createdAt) || new Date(0).toISOString(),
  })) };
}

export async function deleteProject(db: Db, id: string, actor: ActorInput) {
  await getProject(db, id, actor);
  await db.collection('crm_projects').updateOne({ _id: objectId(id) } as never, { $set: { status: 'cancelled', updatedAt: new Date(), deletedAt: new Date() } } as never);
  await recordAudit(db, actor, 'project_deleted', `project:${id}`, {});
  return { ok: true };
}

function proposalFilter(query: CrmListQuery, scope: Scope) {
  return makeFilter(query, scope, ['title', 'reference', 'projectName'], (filters) => {
    if (query.status && PROPOSAL_STATUSES.includes(query.status)) filters.push({ status: query.status });
    if (query.clientId && /^[a-f\d]{24}$/i.test(query.clientId)) filters.push({ clientId: query.clientId });
  });
}

export async function listProposals(db: Db, query: CrmListQuery, actor: ActorInput) {
  const { page, limit, skip } = pagination(query);
  const filter = proposalFilter(query, actor.dataScope ?? null);
  const collection = db.collection('crm_proposals');
  const total = await collection.countDocuments(filter as never);
  const docs = await collection.find(filter as never).sort({ updatedAt: -1 }).skip(skip).limit(limit).toArray();
  return listResult((docs as Doc[]).map(mapProposal), total, page, limit);
}

export async function getProposal(db: Db, id: string, actor: ActorInput): Promise<Proposal> {
  const oid = objectId(id);
  if (!oid) throw error(404, 'NOT_FOUND', 'Proposal not found.');
  const doc = await db.collection('crm_proposals').findOne({ _id: oid } as never) as Doc | null;
  if (!doc || doc.deletedAt) throw error(404, 'NOT_FOUND', 'Proposal not found.');
  assertVisible(doc, actor);
  return mapProposal(doc);
}

export async function createProposal(db: Db, input: Doc, actor: ActorInput) {
  const { agentId, subAgentId } = resolveAssignees(input, actor);
  assertAssignmentInScope(actor, agentId, subAgentId, 'proposals');
  await assertAssignedPartner(db, agentId, subAgentId);
  if (input.leadId) {
    const linkedLead = await db.collection('crm_leads').findOne({ _id: objectId(input.leadId) } as never) as Doc | null;
    if (!linkedLead || linkedLead.deletedAt) throw error(404, 'NOT_FOUND', 'Linked lead not found.');
    assertVisible(linkedLead, actor);
  }
  if (input.clientId) {
    const linkedClient = await db.collection('crm_clients').findOne({ _id: objectId(input.clientId) } as never) as Doc | null;
    if (!linkedClient || linkedClient.deletedAt) throw error(404, 'NOT_FOUND', 'Linked client not found.');
    assertVisible(linkedClient, actor);
  }
  const now = new Date();
  const doc = {
    reference: reference('QT'),
    title: text(input.title),
    leadId: input.leadId ? String(input.leadId) : null,
    clientId: input.clientId ? String(input.clientId) : null,
    projectName: text(input.projectName),
    description: text(input.description),
    amount: num(input.amount),
    currency: text(input.currency) || 'USD',
    status: PROPOSAL_STATUSES.includes(input.status) ? input.status : 'draft',
    validUntil: dateValue(input.validUntil),
    assignedAgentId: agentId,
    assignedSubAgentId: subAgentId,
    ownerId: subAgentId || agentId,
    internalNotes: text(input.internalNotes),
    createdAt: now,
    updatedAt: now,
  };
  const result = await db.collection('crm_proposals').insertOne(doc as never);
  await recordAudit(db, actor, 'proposal_created', `proposal:${result.insertedId}`, { reference: doc.reference });
  return getProposal(db, String(result.insertedId), actor);
}

export async function updateProposal(db: Db, id: string, input: Doc, actor: ActorInput) {
  const existing = await getProposal(db, id, actor);
  const allowed: Doc = {};
  for (const field of ['title', 'projectName', 'description', 'internalNotes', 'currency']) {
    if (input[field] !== undefined) allowed[field] = text(input[field]);
  }
  if (input.amount !== undefined) allowed.amount = num(input.amount);
  if (input.status && PROPOSAL_STATUSES.includes(input.status)) allowed.status = input.status;
  if (input.validUntil !== undefined) allowed.validUntil = dateValue(input.validUntil);
  if (input.assignedAgentId !== undefined || input.assignedSubAgentId !== undefined) {
    const agentId = input.assignedAgentId !== undefined
      ? (input.assignedAgentId ? String(input.assignedAgentId) : existing.assignedAgentId)
      : existing.assignedAgentId;
    const subAgentId = input.assignedSubAgentId !== undefined
      ? (input.assignedSubAgentId ? String(input.assignedSubAgentId) : existing.assignedSubAgentId)
      : existing.assignedSubAgentId;
    assertAssignmentInScope(actor, agentId, subAgentId, 'proposals', existing);
    await assertAssignedPartner(db, agentId, subAgentId);
    allowed.assignedAgentId = agentId;
    allowed.assignedSubAgentId = subAgentId;
    allowed.ownerId = subAgentId || agentId;
  }
  await db.collection('crm_proposals').updateOne({ _id: objectId(id) } as never, { $set: { ...allowed, updatedAt: new Date() } } as never);
  await recordAudit(db, actor, 'proposal_updated', `proposal:${id}`, {});
  return getProposal(db, id, actor);
}

export async function deleteProposal(db: Db, id: string, actor: ActorInput) {
  await getProposal(db, id, actor);
  await db.collection('crm_proposals').updateOne({ _id: objectId(id) } as never, { $set: { status: 'rejected', updatedAt: new Date(), deletedAt: new Date() } } as never);
  await recordAudit(db, actor, 'proposal_deleted', `proposal:${id}`, {});
  return { ok: true };
}

export async function getCrmOverview(db: Db, actor: ActorInput): Promise<CrmOverview> {
  const scope = actor.dataScope || null;
  const leads = db.collection('crm_leads');
  const clients = db.collection('crm_clients');
  const projects = db.collection('crm_projects');
  const monthStart = new Date();
  monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const now = new Date();
  const soon = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  const scoped = (extra: Doc = {}): Doc => ({ ...scopeFilter(scope), ...extra, deletedAt: { $exists: false } });
  const convertedFilter: Doc = {
    $and: [
      ...(scope ? [scopeFilter(scope)] : []),
      {
        $or: [
          { status: { $in: ['project_started', 'in_delivery', 'won'] } },
          { convertedClientId: { $exists: true, $ne: null } },
        ],
      },
      { ...NOT_DELETED },
    ],
  };
  const [
    totalLeads, newThisMonth, openLeads, wonLeads, lostLeads, convertedLeads,
    totalClients, activeClients, inactiveClients,
    totalProjects, activeProjects, completedProjects, overdueProjects,
    pipelineDocs, followUpDocs, recentLeadDocs, dueTasks,
  ] = await Promise.all([
    leads.countDocuments(scoped() as never),
    leads.countDocuments(scoped({ createdAt: { $gte: monthStart } }) as never),
    leads.countDocuments(scoped({ status: { $in: ACTIVE_STAGE_STORAGE_VALUES } }) as never),
    leads.countDocuments(scoped({ status: { $in: ['project_started', 'in_delivery', 'won'] } }) as never),
    leads.countDocuments(scoped({ status: 'lost' }) as never),
    leads.countDocuments(convertedFilter as never),
    clients.countDocuments(scoped() as never),
    clients.countDocuments(scoped({ status: 'active' }) as never),
    clients.countDocuments(scoped({ status: 'inactive' }) as never),
    projects.countDocuments(scoped() as never),
    projects.countDocuments(scoped({ status: 'active' }) as never),
    projects.countDocuments(scoped({ status: 'completed' }) as never),
    projects.countDocuments(scoped({ status: { $in: ['planning', 'active', 'on_hold'] }, endDate: { $lte: now } }) as never),
    leads.aggregate([
      { $match: { ...(scope ? { $or: scopeFilter(scope).$or } : {}), deletedAt: { $exists: false } } },
      { $group: { _id: '$status', count: { $sum: 1 }, value: { $sum: { $ifNull: ['$estimatedBudget', { $ifNull: ['$estimatedValue', 0] }] } } } },
    ] as never[]).toArray(),
    leads.find(scoped({
      nextFollowUpAt: { $lte: soon },
      status: { $in: ACTIVE_STAGE_STORAGE_VALUES },
    }) as never).sort({ nextFollowUpAt: 1 }).limit(2000).toArray(),
    leads.find(scoped() as never).sort({ createdAt: -1 }).limit(5).toArray(),
    openTasksDueBy(db, actor, endOfToday),
  ]);
  // Legacy stored stages (proposal/won) fold into their Phase 1 stage.
  const byStage = new Map<PipelineStage, { count: number; value: number }>();
  for (const item of pipelineDocs as Doc[]) {
    const stage = normalizeLeadStage(item._id);
    if (!stage) continue;
    const entry = byStage.get(stage) || { count: 0, value: 0 };
    entry.count += Number(item.count || 0);
    entry.value += num(item.value);
    byStage.set(stage, entry);
  }
  // $lte on a date also matches null nextFollowUpAt; keep real dates only.
  const followUps = (followUpDocs as Doc[]).filter((doc) => {
    const due = validDate(doc.nextFollowUpAt);
    return due && due.getTime() <= soon.getTime();
  });
  const overdueTaskCount = dueTasks.filter(({ task }) => validDate(task.dueDate)!.getTime() < now.getTime()).length;
  return {
    leads: {
      total: totalLeads,
      newThisMonth,
      open: openLeads,
      won: wonLeads,
      lost: lostLeads,
      followUpsDue: followUps.length,
      converted: convertedLeads,
      conversionRate: totalLeads ? Math.round((convertedLeads / totalLeads) * 1000) / 10 : 0,
    },
    clients: { total: totalClients, active: activeClients, inactive: inactiveClients },
    projects: { total: totalProjects, active: activeProjects, completed: completedProjects, overdue: overdueProjects },
    tasks: { due: dueTasks.length, overdue: overdueTaskCount },
    recentLeads: (recentLeadDocs as Doc[]).map((doc) => ({
      id: String(doc._id),
      name: leadDisplayName(doc),
      businessName: leadBusinessName(doc),
      stage: normalizeLeadStage(doc.status) || 'new',
      createdAt: iso(doc.createdAt) || new Date(0).toISOString(),
    })),
    pipeline: PIPELINE_STAGES.map((stage) => ({
      stage,
      label: PIPELINE_STAGE_LABELS[stage],
      count: byStage.get(stage)?.count || 0,
      value: byStage.get(stage)?.value || 0,
    })),
    upcomingFollowUps: followUps.slice(0, 5).map((doc) => ({
      id: String(doc._id),
      name: leadDisplayName(doc),
      nextFollowUpAt: validDate(doc.nextFollowUpAt)!.toISOString(),
      assignedAgentId: doc.assignedAgentId ? String(doc.assignedAgentId) : null,
      assignedSubAgentId: doc.assignedSubAgentId ? String(doc.assignedSubAgentId) : null,
    })),
  };
}

export async function listAssignees(db: Db, actor: ActorInput) {
  const filter: Doc = actor.dataScope
    ? { _id: { $in: actor.dataScope.agentIds.map((id) => objectId(id)).filter(Boolean) } }
    : { role: { $in: ['agent', 'sub_agent'] } };
  const docs = await db.collection('partner_accounts').find(filter as never, { projection: { name: 1, email: 1, role: 1, parentAgentId: 1, status: 1 } } as never).sort({ role: 1, name: 1 }).limit(500).toArray();
  return { items: (docs as Doc[]).map((doc) => ({
    id: String(doc._id),
    name: text(doc.name),
    email: text(doc.email),
    role: doc.role === 'sub_agent' ? 'sub_agent' : 'agent',
    parentAgentId: doc.parentAgentId ? String(doc.parentAgentId) : null,
    status: String(doc.status || 'active'),
  })) };
}

export function toActor(user: AuthUser, scope: { agentIds: string[] } | null): ActorInput {
  return { id: user.id, name: user.name, role: user.role, dataScope: scope };
}

