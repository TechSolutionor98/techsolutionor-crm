import { ObjectId, type Db } from 'mongodb';
import {
  hasPermission,
  PERMISSION_RESOURCES,
  sanitizeOverrides,
  type PermissionMatrix,
  type PermissionOverrides,
  type PartnerProfile,
  type PartnerOverview,
  type PartnerSubAgent,
  type PartnerApplicationList,
  type PartnerActivityList,
  type PartnerSettings,
} from '../../../shared/index.js';
import type { AuthUser } from '../middlewares/auth.js';
import { HttpError } from '../utils/http.js';
import { getPartnerAccountPermissions, getEffectivePartnerPermissions } from './permission-service.js';
import { canTransitionAccountStatus, requiresStatusReason, ACCOUNT_STATUSES } from './account-policy.js';
import { createPartnerAccount } from './account-management-service.js';
import { compensationOf, ensureReferralCode } from './referral-service.js';
import { initiateInvitation } from './invitation-service.js';
import { escapeRegex, mapApplication, normalizeApplicationStatus } from './application-mapping.js';

type Doc = Record<string, any>;

function toObjectId(value: string): ObjectId {
  if (!/^[a-f\d]{24}$/i.test(value)) throw new HttpError(404, 'NOT_FOUND', 'Record not found.');
  return new ObjectId(value);
}
function pagination(params: Record<string, string>) {
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page || '1', 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(params.limit || '20', 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}
function iso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  return value ? new Date(String(value)).toISOString() : null;
}
async function loadAccount(db: Db, accountId: string) {
  const account = await db.collection('partner_accounts').findOne({ _id: toObjectId(accountId) } as never) as unknown as Doc | null;
  if (!account) throw new HttpError(404, 'NOT_FOUND', 'Partner account not found.');
  return account;
}
async function loadParent(db: Db, parentAgentId: unknown) {
  if (!parentAgentId) return null;
  const parent = await db.collection('partner_accounts').findOne({ _id: parentAgentId } as never, { projection: { name: 1, accountReference: 1 } } as never) as unknown as Doc | null;
  return parent ? { id: parent._id.toString(), name: parent.name, reference: parent.accountReference } : null;
}
function subAgentView(doc: Doc): PartnerSubAgent {
  return {
    id: String(doc._id),
    accountReference: doc.accountReference || '',
    name: doc.name || '',
    email: doc.email || '',
    status: doc.status,
    referralCode: typeof doc.referralCode === 'string' ? doc.referralCode : null,
    ...compensationOf(doc),
    createdAt: iso(doc.createdAt),
  };
}
export async function getPartnerProfile(db: Db, actor: AuthUser): Promise<PartnerProfile> {
  const account = await loadAccount(db, actor.kind === 'partner' ? actor.accountId : actor.id);
  // Backfill-on-read: legacy accounts get a referral code (and compensation
  // defaults) the first time they load their profile.
  const referralCode = await ensureReferralCode(db, account);
  const permissions = await getEffectivePartnerPermissions(db, account.role, account);
  const parent = await loadParent(db, account.parentAgentId);
  return {
    id: String(account._id),
    name: account.name || '',
    email: account.email || '',
    role: account.role,
    status: account.status,
    accountReference: account.accountReference,
    referralCode,
    ...compensationOf(account),
    parentAgent: parent,
    permissions,
  };
}
async function scopedAccountIds(db: Db, actor: AuthUser): Promise<string[]> {
  if (actor.kind !== 'partner') return [];
  if (actor.role === 'sub_agent') return [actor.accountId];
  const children = await db.collection('partner_accounts').find({ parentAgentId: toObjectId(actor.accountId), role: 'sub_agent' } as never, { projection: { _id: 1 } } as never).toArray() as unknown as Doc[];
  return [actor.accountId, ...children.map((c) => String(c._id))];
}
async function scopedApplicationIds(db: Db, actor: AuthUser): Promise<string[]> {
  const ids = await scopedAccountIds(db, actor);
  if (!ids.length) return [];
  const accounts = await db.collection('partner_accounts').find({ _id: { $in: ids.map((id) => toObjectId(id)) } } as never, { projection: { applicationId: 1 } } as never).toArray() as unknown as Doc[];
  return [...new Set(accounts.map((a) => String(a.applicationId)).filter((v) => /^[a-f\d]{24}$/i.test(v)))];
}
export async function listPartnerApplications(db: Db, actor: AuthUser, params: Record<string, string>): Promise<PartnerApplicationList> {
  const { page, limit, skip } = pagination(params);
  const appIds = await scopedApplicationIds(db, actor);
  if (!appIds.length) return { items: [], page, limit, total: 0, pages: 1 };
  const query: Record<string, unknown> = { _id: { $in: appIds.map((id) => new ObjectId(id)) } };
  if (params.status) {
    if (params.status === 'pending_review') query.$or = [{ status: null }, { status: { $in: ['pending_review', 'pending', 'Pending review', 'Pending Review', 'submitted'] } }];
    else if (params.status === 'approved') query.status = { $in: ['approved', 'Approved', 'accepted'] };
    else if (params.status === 'rejected') query.status = { $in: ['rejected', 'Rejected', 'declined'] };
    else if (params.status === 'more_information') query.status = { $in: ['more_information', 'information_requested', 'needs_information'] };
  }
  if (params.q) {
    const regex = new RegExp(escapeRegex(params.q.trim().slice(0, 120)), 'i');
    query.$and = [{ $or: [{ applicantName: regex }, { companyName: regex }, { email: regex }, { applicationReference: regex }] }];
  }
  const collection = db.collection('partner_applications');
  const total = await collection.countDocuments(query as never);
  const docs = await collection.find(query as never).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray() as unknown as Doc[];
  return { items: docs.map((d) => mapApplication(d)), page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) };
}
export async function getPartnerOverview(db: Db, actor: AuthUser): Promise<PartnerOverview> {
  const acc = db.collection('partner_accounts');
  const subFilter = actor.kind === 'partner' && actor.role === 'agent' ? { parentAgentId: toObjectId(actor.accountId), role: 'sub_agent' } : null;
  const subAgents = subFilter ? await acc.find(subFilter as never).sort({ createdAt: -1 }).limit(50).toArray() as unknown as Doc[] : [];
  const appIds = await scopedApplicationIds(db, actor);
  const appsCol = db.collection('partner_applications');
  const applications = appIds.length
    ? await appsCol.find({ _id: { $in: appIds.map((id) => new ObjectId(id)) } } as never).sort({ createdAt: -1 }).toArray() as unknown as Doc[]
    : [];
  const pending = applications.filter((a) => normalizeApplicationStatus(a.status) === 'pending_review').length;
  const recentAudit = await db.collection('partnership_audit_events').find({ actorId: actor.id } as never).sort({ createdAt: -1 }).limit(10).toArray() as unknown as Doc[];
  return {
    metrics: {
      subAgents: subAgents.length,
      activeSubAgents: subAgents.filter((s) => s.status === 'active').length,
      suspendedSubAgents: subAgents.filter((s) => s.status === 'suspended').length,
      pendingSubAgents: subAgents.filter((s) => s.status === 'pending_activation').length,
      applications: applications.length,
      pendingApplications: pending,
      recentActivity: recentAudit.length,
    },
    subAgents: subAgents.map(subAgentView),
    recentApplications: applications.slice(0, 10).map((app) => {
      const mapped = mapApplication(app);
      return {
        id: mapped.id,
        reference: mapped.reference,
        applicantName: mapped.applicantName,
        companyName: mapped.companyName,
        categoryLabel: mapped.categoryLabel,
        statusLabel: mapped.statusLabel,
        submittedAt: mapped.submittedAt,
      };
    }),
    recentActivity: recentAudit.slice(0, 10).map((e) => ({
      id: String(e._id),
      action: String(e.action || 'activity'),
      target: String(e.target || ''),
      createdAt: iso(e.createdAt),
    })),
    generatedAt: new Date().toISOString(),
  };
}
export async function listOwnedSubAgents(db: Db, actor: AuthUser, params: Record<string, string>): Promise<{ items: PartnerSubAgent[]; page: number; limit: number; total: number; pages: number }> {
  if (actor.kind !== 'partner' || actor.role !== 'agent') throw new HttpError(403, 'FORBIDDEN', 'Only Agents can manage Sub-Agents.');
  const { page, limit, skip } = pagination(params);
  const query: Record<string, unknown> = { parentAgentId: toObjectId(actor.accountId), role: 'sub_agent' };
  if (params.status && ACCOUNT_STATUSES.includes(params.status as any)) query.status = params.status;
  if (params.q) {
    const regex = new RegExp(escapeRegex(params.q.trim().slice(0, 120)), 'i');
    query.$or = [{ name: regex }, { email: regex }, { accountReference: regex }];
  }
  const collection = db.collection('partner_accounts');
  const total = await collection.countDocuments(query as never);
  const docs = await collection.find(query as never).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray() as unknown as Doc[];
  return { items: docs.map(subAgentView), page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) };
}
export async function getOwnedSubAgent(db: Db, agent: AuthUser, subId: string): Promise<{ item: PartnerSubAgent; permissions: PermissionMatrix; recentActivity: Array<{ id: string; action: string; createdAt: string | null }> }> {
  if (agent.kind !== 'partner' || agent.role !== 'agent') throw new HttpError(403, 'FORBIDDEN', 'Only Agents can manage Sub-Agents.');
  const sub = await loadAccount(db, subId);
  if (String(sub.parentAgentId) !== agent.accountId || sub.role !== 'sub_agent') throw new HttpError(404, 'NOT_FOUND', 'Sub-Agent not found.');
  const permissions = await getEffectivePartnerPermissions(db, 'sub_agent', sub);
  const activity = await db.collection('partnership_audit_events').find({ target: `account:${subId}` } as never).sort({ createdAt: -1 }).limit(20).toArray() as unknown as Doc[];
  return {
    item: subAgentView(sub),
    permissions,
    recentActivity: activity.map((e) => ({ id: String(e._id), action: String(e.action || 'activity'), createdAt: iso(e.createdAt) })),
  };
}
export async function createOwnedSubAgent(db: Db, agent: AuthUser, body: { name: string; email: string; applicantType: string; partnershipCategory: string; compensationModel?: string; commissionPercent?: number }) {
  if (agent.kind !== 'partner' || agent.role !== 'agent') throw new HttpError(403, 'FORBIDDEN', 'Only Agents can create Sub-Agents.');
  return createPartnerAccount(db, { ...body, role: 'sub_agent', parentAgentId: agent.accountId }, agent.accountId);
}
export async function updateOwnedSubAgent(db: Db, agent: AuthUser, subId: string, body: { name?: string; status?: string; reason?: string }) {
  if (agent.kind !== 'partner' || agent.role !== 'agent') throw new HttpError(403, 'FORBIDDEN', 'Only Agents can manage Sub-Agents.');
  const sub = await loadAccount(db, subId);
  if (String(sub.parentAgentId) !== agent.accountId || sub.role !== 'sub_agent') throw new HttpError(404, 'NOT_FOUND', 'Sub-Agent not found.');
  const updates: Record<string, unknown> = {};
  if (typeof body.name === 'string') {
    const name = body.name.trim().slice(0, 160);
    if (!name) throw new HttpError(400, 'VALIDATION_ERROR', 'Name cannot be blank.');
    updates.name = name;
  }
  if (typeof body.status === 'string' && body.status) {
    const next = body.status;
    const reason = (body.reason || '').trim().slice(0, 1000);
    if (sub.status === 'pending_activation' && next === 'active') {
      throw new HttpError(409, 'INVALID_STATUS_TRANSITION', 'Accounts are activated only through the invitation and activation flow.');
    }
    if (!ACCOUNT_STATUSES.includes(next as any) || !canTransitionAccountStatus(sub.status, next)) {
      throw new HttpError(409, 'INVALID_STATUS_TRANSITION', 'That account status transition is not allowed.');
    }
    if (requiresStatusReason(next) && !reason) throw new HttpError(400, 'VALIDATION_ERROR', 'Add a reason for suspension or disabling.');
    if (next !== sub.status) {
      updates.status = next;
      updates.statusReason = reason;
      updates.$pushStatusHistory = { from: sub.status, to: next, actorId: agent.accountId, reason, createdAt: new Date() };
    }
  }
  if (!Object.keys(updates).length) throw new HttpError(400, 'VALIDATION_ERROR', 'No changes were provided.');
  const push = updates.$pushStatusHistory as Record<string, unknown> | undefined;
  delete updates.$pushStatusHistory;
  const update: Record<string, unknown> = { $set: { ...updates, updatedAt: new Date() } };
  if (push) update.$push = { statusHistory: push };
  const result = await db.collection('partner_accounts').updateOne({ _id: toObjectId(subId), updatedAt: sub.updatedAt } as never, update as never);
  if (!result.modifiedCount) throw new HttpError(409, 'CONCURRENT_UPDATE', 'This account changed during your edit. Refresh and try again.');
  if (updates.status === 'suspended' || updates.status === 'disabled') {
    await db.collection('partner_sessions').updateMany({ accountId: subId, revokedAt: { $exists: false } } as never, { $set: { revokedAt: new Date(), revokedReason: String(updates.status) } } as never);
  }
  const updated = await loadAccount(db, subId);
  return { item: subAgentView(updated) };
}
export async function updateOwnedSubAgentPermissions(db: Db, agent: AuthUser, subId: string, input: Record<string, Record<string, boolean>>) {
  if (agent.kind !== 'partner' || agent.role !== 'agent') throw new HttpError(403, 'FORBIDDEN', 'Only Agents can manage Sub-Agent permissions.');
  const sub = await loadAccount(db, subId);
  if (String(sub.parentAgentId) !== agent.accountId || sub.role !== 'sub_agent') throw new HttpError(404, 'NOT_FOUND', 'Sub-Agent not found.');
  const agentPerms = await getPartnerAccountPermissions(db, agent.accountId);
  if (!agentPerms) throw new HttpError(401, 'UNAUTHENTICATED', 'Authentication required.');
  if (input.roles) throw new HttpError(403, 'PERMISSION_DENIED', 'Agents cannot grant role administration permissions.');
  for (const [resource, actions] of Object.entries(input)) {
    if (!PERMISSION_RESOURCES.includes(resource as any)) continue;
    for (const [action, granted] of Object.entries(actions)) {
      if (granted && !hasPermission(agentPerms, resource as any, action as any)) {
        throw new HttpError(403, 'PERMISSION_DENIED', 'Agents can grant only permissions they hold.');
      }
    }
  }
  const clean = sanitizeOverrides(input) as PermissionOverrides;
  if (clean.roles) throw new HttpError(403, 'PERMISSION_DENIED', 'Agents cannot grant role administration permissions.');
  await db.collection('partner_accounts').updateOne({ _id: toObjectId(subId) } as never, { $set: { permissionOverrides: clean, updatedAt: new Date() } } as never);
  const effective = await getEffectivePartnerPermissions(db, 'sub_agent', { permissionOverrides: clean });
  return { permissions: effective };
}
export async function initiateOwnedSubAgentInvitation(db: Db, agent: AuthUser, accountId: string) {
  if (agent.kind !== 'partner' || agent.role !== 'agent') throw new HttpError(403, 'FORBIDDEN', 'Only Agents can send Sub-Agent invitations.');
  const account = await loadAccount(db, accountId);
  if (String(account.parentAgentId) !== agent.accountId || account.role !== 'sub_agent') throw new HttpError(404, 'NOT_FOUND', 'Sub-Agent not found.');
  return initiateInvitation(db, { accountId }, agent.accountId);
}
export async function listPartnerActivity(db: Db, actor: AuthUser, params: Record<string, string>): Promise<PartnerActivityList> {
  const { page, limit, skip } = pagination(params);
  const search = params.q?.trim().slice(0, 120) || '';
  const action = params.action?.trim().slice(0, 80) || '';
  const query: Record<string, unknown> = { actorId: actor.id };
  if (action) query.action = action;
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ action: regex }, { target: regex }];
  }
  const collection = db.collection('partnership_audit_events');
  const total = await collection.countDocuments(query as never);
  const docs = await collection.find(query as never).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).toArray() as unknown as Doc[];
  return {
    items: docs.map((e) => ({
      id: String(e._id),
      action: String(e.action || 'activity'),
      target: String(e.target || ''),
      details: e.details && typeof e.details === 'object' ? e.details : undefined,
      createdAt: iso(e.createdAt),
    })),
    page, limit, total, pages: Math.max(1, Math.ceil(total / limit)),
  };
}
export async function getPartnerSettings(db: Db, actor: AuthUser): Promise<PartnerSettings> {
  const accountId = actor.kind === 'partner' ? actor.accountId : actor.id;
  const account = await loadAccount(db, accountId);
  const sessions = await db.collection('partner_sessions').find({ accountId: accountId, expiresAt: { $gt: new Date() }, revokedAt: { $exists: false } } as never, { projection: { createdAt: 1, lastUsedAt: 1, expiresAt: 1, userAgent: 1 } } as never).sort({ lastUsedAt: -1 }).limit(20).toArray() as unknown as Doc[];
  return {
    profile: { id: String(account._id), name: account.name || '', email: account.email || '', role: account.role, accountReference: account.accountReference },
    sessions: sessions.map((s) => ({
      id: String(s._id),
      current: String(s._id) === actor.sessionId,
      createdAt: iso(s.createdAt),
      lastUsedAt: iso(s.lastUsedAt || s.createdAt),
      expiresAt: iso(s.expiresAt),
      device: s.userAgent || 'Unknown browser',
    })),
    configuration: { invitationMode: 'Development recording only � no email is sent', passwordChangesRequireCurrentPassword: true },
  };
}
export async function updatePartnerProfile(db: Db, accountId: string, nameInput: string) {
  const account = await loadAccount(db, accountId);
  const name = nameInput.trim().slice(0, 160);
  if (!name) throw new HttpError(400, 'VALIDATION_ERROR', 'Enter a display name.');
  const result = await db.collection('partner_accounts').updateOne({ _id: toObjectId(accountId), updatedAt: account.updatedAt } as never, { $set: { name, updatedAt: new Date() } } as never);
  if (!result.modifiedCount) throw new HttpError(409, 'CONCURRENT_UPDATE', 'This account changed during your edit. Refresh and try again.');
  return { id: accountId, name };
}
export async function revokeOwnPartnerSession(db: Db, accountId: string, sessionId: string) {
  const oid = toObjectId(sessionId);
  const result = await db.collection('partner_sessions').updateOne({ _id: oid, accountId: accountId, revokedAt: { $exists: false } } as never, { $set: { revokedAt: new Date(), revokedReason: 'revoked_by_owner' } } as never);
  if (!result.modifiedCount) throw new HttpError(404, 'NOT_FOUND', 'Session not found.');
  return { revoked: true };
}
export async function getPartnerNetwork(db: Db, actor: AuthUser) {
  if (actor.kind === 'partner' && actor.role === 'agent') {
    const children = await db.collection('partner_accounts').find({ parentAgentId: toObjectId(actor.accountId), role: 'sub_agent' } as never).sort({ name: 1 }).toArray() as unknown as Doc[];
    const account = await loadAccount(db, actor.accountId);
    return {
      items: [{
        id: String(account._id),
        reference: account.accountReference,
        name: account.name,
        email: account.email,
        status: account.status,
        subAgents: children.map((child) => ({ id: String(child._id), reference: child.accountReference, name: child.name, email: child.email, status: child.status, createdAt: iso(child.createdAt) })),
      }],
      page: 1, limit: Math.max(20, children.length), total: 1, pages: 1,
    };
  }
  const self = actor.kind === 'partner' ? await loadAccount(db, actor.accountId) : null;
  return {
    items: self ? [{ id: String(self._id), reference: self.accountReference, name: self.name, email: self.email, status: self.status, subAgents: [] }] : [],
    page: 1, limit: 20, total: self ? 1 : 0, pages: 1,
  };
}
