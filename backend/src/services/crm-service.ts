import type { Db } from 'mongodb';
import { ObjectId } from 'mongodb';
import type { AuthUser } from '../middlewares/auth.js';
import { HttpError } from '../utils/http.js';
import { escapeRegex } from './application-mapping.js';
import {
  LEAD_SOURCES,
  PIPELINE_STAGES,
  PIPELINE_STAGE_LABELS,
  type Client,
  type CrmOverview,
  type Lead,
  type LeadActivity,
  type PipelineStage,
  type Project,
  type ProjectTask,
  type Proposal,
  type ServiceCatalogItem,
} from '../../../shared/index.js';

type Doc = Record<string, any>;
type Scope = { agentIds: string[] } | null;

export interface CrmListQuery {
  q?: string;
  status?: string;
  source?: string;
  stage?: string;
  clientId?: string;
  agentId?: string;
  page?: number;
  limit?: number;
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
const reference = (prefix: string) => `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
const error = (status: number, code: string, message: string) => new HttpError(status, code, message);

function scopeFilter(scope: Scope): Doc {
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

function mapLead(doc: Doc, activity: Doc[] = []): Lead {
  return {
    id: String(doc._id),
    reference: String(doc.reference || ''),
    name: text(doc.name),
    email: text(doc.email),
    phone: text(doc.phone),
    company: text(doc.company),
    country: text(doc.country),
    source: (LEAD_SOURCES as readonly string[]).includes(doc.source) ? doc.source : 'manual',
    status: PIPELINE_STAGES.includes(doc.status) ? doc.status : 'new',
    assignedAgentId: doc.assignedAgentId ? String(doc.assignedAgentId) : null,
    assignedSubAgentId: doc.assignedSubAgentId ? String(doc.assignedSubAgentId) : null,
    estimatedValue: num(doc.estimatedValue),
    currency: text(doc.currency) || 'USD',
    notes: text(doc.notes),
    nextFollowUpAt: iso(doc.nextFollowUpAt),
    createdAt: iso(doc.createdAt) || new Date(0).toISOString(),
    updatedAt: iso(doc.updatedAt) || iso(doc.createdAt) || new Date(0).toISOString(),
    activity: activity.map(mapActivity),
  };
}

function mapClient(doc: Doc): Client {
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

function mapTask(doc: Doc): ProjectTask {
  return {
    id: String(doc._id),
    projectId: String(doc.projectId || ''),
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
function assertVisible(doc: Doc, actor: ActorInput) {
  if (!actor.dataScope) return;
  const ids = [doc.assignedAgentId, doc.assignedSubAgentId, doc.ownerId].filter(Boolean).map(String);
  if (!ids.some((id) => actor.dataScope!.agentIds.includes(id))) {
    throw error(404, 'NOT_FOUND', 'Record not found.');
  }
}

function isVisible(doc: Doc, actor: ActorInput): boolean {
  if (!actor.dataScope) return true;
  return [doc.assignedAgentId, doc.assignedSubAgentId, doc.ownerId]
    .some((value) => actor.dataScope!.agentIds.includes(String(value || '')));
}

const NOT_DELETED: Doc = { deletedAt: { $exists: false } };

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

async function recordAudit(db: Db, actor: ActorInput, action: string, target: string, details: Doc = {}) {
  await db.collection('partnership_audit_events').insertOne({
    action, actorId: actor.id, target, details, createdAt: new Date(),
  } as never);
}

async function recordLeadActivity(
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

async function recordProjectActivity(db: Db, projectId: string, type: string, message: string, actor: ActorInput) {
  await db.collection('crm_project_activity').insertOne({
    projectId, type, message, actorId: actor.id, actorName: actor.name || 'CRM user', createdAt: new Date(),
  } as never);
}

function makeFilter(query: CrmListQuery, scope: Scope, fields: string[], extra?: (filters: Doc[]) => void) {
  const filters: Doc[] = [{ ...NOT_DELETED }];
  if (scope) filters.push(scopeFilter(scope));
  if (extra) extra(filters);
  if (query.agentId) filters.push({ $or: [{ assignedAgentId: query.agentId }, { assignedSubAgentId: query.agentId }] });
  const q = text(query.q);
  if (q) {
    const pattern = new RegExp(escapeRegex(q), 'i');
    filters.push({ $or: fields.map((field) => ({ [field]: pattern })) });
  }
  return filters.length ? { $and: filters } : {};
}

function leadFilter(query: CrmListQuery, scope: Scope) {
  return makeFilter(query, scope, ['name', 'email', 'phone', 'company', 'reference'], (filters) => {
    const status = query.status || query.stage;
    if (status && PIPELINE_STAGES.includes(status as PipelineStage)) filters.push({ status });
    if (query.source && (LEAD_SOURCES as readonly string[]).includes(query.source)) filters.push({ source: query.source });
  });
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
  return listResult(docs.map((d: Doc) => mapLead(d, grouped.get(String(d._id)) || [])), total, page, limit);
}

export async function getLead(db: Db, id: string, actor: ActorInput): Promise<Lead> {
  const oid = objectId(id);
  if (!oid) throw error(404, 'NOT_FOUND', 'Lead not found.');
  const doc = await db.collection('crm_leads').findOne({ _id: oid } as never) as Doc | null;
  if (!doc || doc.deletedAt) throw error(404, 'NOT_FOUND', 'Lead not found.');
  assertVisible(doc, actor);
  const activities = await db.collection('crm_lead_activity').find({ leadId: id } as never).sort({ createdAt: -1 }).toArray();
  return mapLead(doc, activities as Doc[]);
}

export async function createLead(db: Db, input: Doc, actor: ActorInput) {
  const { agentId, subAgentId } = resolveAssignees(input, actor);
  assertAssignmentInScope(actor, agentId, subAgentId, 'leads');
  await assertAssignedPartner(db, agentId, subAgentId);
  const now = new Date();
  const status = PIPELINE_STAGES.includes(input.status) ? input.status : 'new';
  const doc = {
    reference: reference('LD'),
    name: input.name,
    email: String(input.email).toLowerCase(),
    phone: text(input.phone),
    company: text(input.company),
    country: text(input.country),
    source: (LEAD_SOURCES as readonly string[]).includes(input.source) ? input.source : 'manual',
    status,
    assignedAgentId: agentId,
    assignedSubAgentId: subAgentId,
    ownerId: subAgentId || agentId,
    estimatedValue: num(input.estimatedValue),
    currency: text(input.currency) || 'USD',
    notes: text(input.notes),
    nextFollowUpAt: dateValue(input.nextFollowUpAt),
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
  for (const field of ['name', 'phone', 'company', 'country', 'notes', 'currency']) {
    if (input[field] !== undefined) allowed[field] = text(input[field]);
  }
  if (input.email) allowed.email = String(input.email).toLowerCase();
  if (input.source && (LEAD_SOURCES as readonly string[]).includes(input.source)) allowed.source = input.source;
  if (input.estimatedValue !== undefined) allowed.estimatedValue = num(input.estimatedValue);
  const nextStatus = input.pipelineStage || input.status;
  if (nextStatus && PIPELINE_STAGES.includes(nextStatus)) allowed.status = nextStatus;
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
  await db.collection('crm_leads').updateOne({ _id: objectId(id) } as never, { $set: { ...allowed, updatedAt: new Date() } } as never);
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

export async function assignLead(db: Db, id: string, input: { assignedAgentId: string | null; assignedSubAgentId?: string | null }, actor: ActorInput) {
  const existing = await getLead(db, id, actor);
  assertAssignmentInScope(actor, input.assignedAgentId, input.assignedSubAgentId || null, 'leads', existing);
  await assertAssignedPartner(db, input.assignedAgentId, input.assignedSubAgentId || null);
  await db.collection('crm_leads').updateOne({ _id: objectId(id) } as never, {
    $set: {
      assignedAgentId: input.assignedAgentId,
      assignedSubAgentId: input.assignedSubAgentId || null,
      ownerId: input.assignedSubAgentId || input.assignedAgentId,
      updatedAt: new Date(),
    },
  } as never);
  await recordLeadActivity(db, id, 'assignment', 'Lead assignment updated.', actor);
  await recordAudit(db, actor, 'lead_assigned', `lead:${id}`, {});
  return getLead(db, id, actor);
}

export async function moveLeadStage(db: Db, id: string, stage: PipelineStage, actor: ActorInput) {
  const existing = await getLead(db, id, actor);
  if (existing.status === stage) return existing;
  await db.collection('crm_leads').updateOne({ _id: objectId(id) } as never, { $set: { status: stage, updatedAt: new Date() } } as never);
  await recordLeadActivity(db, id, 'status', `Lead moved from ${PIPELINE_STAGE_LABELS[existing.status as PipelineStage]} to ${PIPELINE_STAGE_LABELS[stage]}.`, actor);
  await recordAudit(db, actor, 'lead_stage_changed', `lead:${id}`, { from: existing.status, to: stage });
  return getLead(db, id, actor);
}

export async function scheduleFollowUp(db: Db, id: string, dueAt: Date, note: string, actor: ActorInput) {
  await getLead(db, id, actor);
  await db.collection('crm_leads').updateOne({ _id: objectId(id) } as never, { $set: { nextFollowUpAt: dueAt, updatedAt: new Date() } } as never);
  await recordLeadActivity(db, id, 'follow_up', note || 'Follow-up scheduled.', actor, dueAt);
  await recordAudit(db, actor, 'lead_follow_up_scheduled', `lead:${id}`, {});
  return getLead(db, id, actor);
}

export async function convertLeadToClient(db: Db, id: string, actor: ActorInput) {
  const lead = await getLead(db, id, actor);
  const rawLead = await db.collection('crm_leads').findOne({ _id: objectId(id) } as never) as Doc | null;
  const alreadyConverted = lead.status === 'won'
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
    createdAt: now,
    updatedAt: now,
    convertedFromLeadId: id,
  };
  const result = await db.collection('crm_clients').insertOne(clientDoc as never);
  await db.collection('crm_leads').updateOne({ _id: objectId(id) } as never, { $set: { status: 'won', convertedClientId: String(result.insertedId), updatedAt: now } } as never);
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

export async function listClients(db: Db, query: CrmListQuery, actor: ActorInput) {
  const { page, limit, skip } = pagination(query);
  const filter = clientFilter(query, actor.dataScope ?? null);
  const collection = db.collection('crm_clients');
  const total = await collection.countDocuments(filter as never);
  const docs = await collection.find(filter as never).sort({ updatedAt: -1 }).skip(skip).limit(limit).toArray();
  return listResult(docs.map((d: Doc) => mapClient(d as Doc)), total, page, limit);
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
  return {
    client,
    projects: scopedProjects.map((p: Doc) => mapProject(p as Doc)),
    proposals: scopedProposals.map(mapProposal),
    leads: scopedLeads.map((l: Doc) => mapLead(l as Doc)),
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
  const q = text(query.q);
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

export async function createTask(db: Db, input: Doc, actor: ActorInput) {
  const project = await getProject(db, input.projectId, actor);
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
    projectId: project.id,
    title: text(input.title),
    description: text(input.description),
    status: ['todo', 'in_progress', 'blocked', 'done'].includes(input.status) ? input.status : 'todo',
    priority: ['low', 'medium', 'high'].includes(input.priority) ? input.priority : 'medium',
    assigneeId,
    dueDate: dateValue(input.dueDate),
    createdAt: now,
    updatedAt: now,
  };
  const result = await db.collection('crm_tasks').insertOne(doc as never);
  await recordProjectActivity(db, project.id, 'task', `Task created: ${doc.title}.`, actor);
  await recordAudit(db, actor, 'project_task_created', `task:${result.insertedId}`, { projectId: project.id });
  const created = await db.collection('crm_tasks').findOne({ _id: result.insertedId } as never) as Doc;
  return mapTask(created);
}

export async function updateTask(db: Db, id: string, input: Doc, actor: ActorInput) {
  const oid = objectId(id);
  if (!oid) throw error(404, 'NOT_FOUND', 'Task not found.');
  const existing = await db.collection('crm_tasks').findOne({ _id: oid } as never) as Doc | null;
  if (!existing || existing.deletedAt) throw error(404, 'NOT_FOUND', 'Task not found.');
  await getProject(db, String(existing.projectId), actor);
  const allowed: Doc = {};
  for (const field of ['title', 'description']) {
    if (input[field] !== undefined) allowed[field] = text(input[field]);
  }
  if (input.status && ['todo', 'in_progress', 'blocked', 'done'].includes(input.status)) allowed.status = input.status;
  if (input.priority && ['low', 'medium', 'high'].includes(input.priority)) allowed.priority = input.priority;
  if (input.assigneeId !== undefined) allowed.assigneeId = input.assigneeId ? String(input.assigneeId) : null;
  if (input.dueDate !== undefined) allowed.dueDate = dateValue(input.dueDate);
  if (allowed.assigneeId) {
    const account = await db.collection('partner_accounts').findOne({ _id: objectId(allowed.assigneeId) } as never) as Doc | null;
    if (!account) throw error(400, 'VALIDATION_ERROR', 'Task assignee does not exist.');
    if (actor.dataScope && !actor.dataScope.agentIds.includes(String(allowed.assigneeId))
      && String(allowed.assigneeId) !== String(existing.assigneeId || '')) {
      throw error(403, 'PERMISSION_DENIED', 'Tasks can be assigned only within your own network.');
    }
  }
  await db.collection('crm_tasks').updateOne({ _id: oid } as never, { $set: { ...allowed, updatedAt: new Date() } } as never);
  await recordProjectActivity(db, String(existing.projectId), 'task', `Task updated: ${allowed.title || existing.title}.`, actor);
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
  const soon = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const [
    totalLeads, newThisMonth, openLeads, wonLeads, lostLeads, followUpsDue,
    totalClients, activeClients, inactiveClients,
    totalProjects, activeProjects, completedProjects, overdueProjects,
    pipelineDocs, followUpDocs,
  ] = await Promise.all([
    leads.countDocuments({ ...scopeFilter(scope), deletedAt: { $exists: false } } as never),
    leads.countDocuments({ ...scopeFilter(scope), createdAt: { $gte: monthStart }, deletedAt: { $exists: false } } as never),
    leads.countDocuments({ ...scopeFilter(scope), status: { $in: ['new', 'contacted', 'qualified', 'proposal'] }, deletedAt: { $exists: false } } as never),
    leads.countDocuments({ ...scopeFilter(scope), status: 'won', deletedAt: { $exists: false } } as never),
    leads.countDocuments({ ...scopeFilter(scope), status: 'lost', deletedAt: { $exists: false } } as never),
    leads.countDocuments({ ...scopeFilter(scope), nextFollowUpAt: { $lte: soon }, status: { $in: ['new', 'contacted', 'qualified', 'proposal'] }, deletedAt: { $exists: false } } as never),
    clients.countDocuments({ ...scopeFilter(scope), deletedAt: { $exists: false } } as never),
    clients.countDocuments({ ...scopeFilter(scope), status: 'active', deletedAt: { $exists: false } } as never),
    clients.countDocuments({ ...scopeFilter(scope), status: 'inactive', deletedAt: { $exists: false } } as never),
    projects.countDocuments({ ...scopeFilter(scope), deletedAt: { $exists: false } } as never),
    projects.countDocuments({ ...scopeFilter(scope), status: 'active', deletedAt: { $exists: false } } as never),
    projects.countDocuments({ ...scopeFilter(scope), status: 'completed', deletedAt: { $exists: false } } as never),
    projects.countDocuments({ ...scopeFilter(scope), status: { $in: ['planning', 'active', 'on_hold'] }, endDate: { $lte: new Date() }, deletedAt: { $exists: false } } as never),
    leads.aggregate([
      { $match: { ...(scope ? { $or: scopeFilter(scope).$or } : {}), deletedAt: { $exists: false } } },
      { $group: { _id: '$status', count: { $sum: 1 }, value: { $sum: { $ifNull: ['$estimatedValue', 0] } } } },
    ] as never[]).toArray(),
    leads.find({
      ...scopeFilter(scope),
      nextFollowUpAt: { $lte: soon },
      status: { $in: ['new', 'contacted', 'qualified', 'proposal'] },
      deletedAt: { $exists: false },
    } as never).sort({ nextFollowUpAt: 1 }).limit(5).toArray(),
  ]);
  const byStage = new Map((pipelineDocs as Doc[]).map((item) => [String(item._id), item]));
  return {
    leads: { total: totalLeads, newThisMonth, open: openLeads, won: wonLeads, lost: lostLeads, followUpsDue },
    clients: { total: totalClients, active: activeClients, inactive: inactiveClients },
    projects: { total: totalProjects, active: activeProjects, completed: completedProjects, overdue: overdueProjects },
    pipeline: PIPELINE_STAGES.map((stage) => ({
      stage,
      label: PIPELINE_STAGE_LABELS[stage],
      count: Number((byStage.get(stage) as Doc | undefined)?.count || 0),
      value: num((byStage.get(stage) as Doc | undefined)?.value),
    })),
    upcomingFollowUps: (followUpDocs as Doc[]).map((doc) => ({
      id: String(doc._id),
      name: text(doc.name),
      nextFollowUpAt: iso(doc.nextFollowUpAt) || new Date(0).toISOString(),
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

