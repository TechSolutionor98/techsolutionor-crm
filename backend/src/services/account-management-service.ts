import type { Db } from 'mongodb';
import { ObjectId } from 'mongodb';
import { escapeRegex } from './application-mapping.js';
import { isApplicantType, isPartnershipCategory, isKnownPartnershipCategory } from './partnership-categories.js';
import { ACCOUNT_ROLES, ACCOUNT_STATUSES, canTransitionAccountStatus, requiresStatusReason } from './account-policy.js';
import { normalizeApplicationStatus, mapApplication } from './application-mapping.js';
import { normalizeEmail } from '../utils/password.js';
import { HttpError } from '../utils/http.js';
import { randomBytes } from 'node:crypto';
import { compensationOf, generateUniqueReferralCode, parseCompensationInput } from './referral-service.js';

// Fields that must never leave the backend in an account/admin document,
// however deeply nested. Stripping is recursive over plain objects/arrays;
// Date/ObjectId and other class instances pass through untouched.
const SENSITIVE_FIELDS = new Set([
  'passwordHash', 'permissionOverrides', 'tokenHash', 'password',
  'resetTokenHash', 'activationTokenHash', 'invitationTokenHash',
  'sessionTokenHash', 'mfaSecret', 'totpSecret', 'secretHash',
]);

export function stripSensitiveFields<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => stripSensitiveFields(item)) as T;
  if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return value;
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_FIELDS.has(key)) continue;
      out[key] = stripSensitiveFields(entry);
    }
    return out as T;
  }
  return value;
}

// An email may belong to only one identity across partner accounts and
// Super Admin users; login resolves admin first, so a cross-collection
// duplicate would shadow/confuse the partner account.
export async function assertEmailAvailable(
  db: Db,
  email: string,
  exclude: { partnerAccountId?: string; adminUserId?: string } = {},
): Promise<void> {
  const partner = await db.collection('partner_accounts').findOne({ normalizedEmail: email } as never);
  if (partner && String(partner._id) !== exclude.partnerAccountId) {
    throw new HttpError(409, 'DUPLICATE', 'An account already exists for this email.');
  }
  const admin = await db.collection('partnership_admin_users').findOne({ normalizedEmail: email } as never);
  if (admin && String(admin._id) !== exclude.adminUserId) {
    throw new HttpError(409, 'DUPLICATE', 'An account already exists for this email.');
  }
}

function pagination(params: Record<string, string>) {
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page || '1', 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(params.limit || '20', 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

export function listPartnerAccounts(db: Db, params: Record<string, string>) {
  const { page, limit, skip } = pagination(params);
  const query: Record<string, unknown> = {};
  const role = params.role; const status = params.status;
  if (role && ACCOUNT_ROLES.includes(role as typeof ACCOUNT_ROLES[number])) query.role = role;
  if (status && ACCOUNT_STATUSES.includes(status as typeof ACCOUNT_STATUSES[number])) query.status = status;
  if (params.q) {
    const regex = new RegExp(escapeRegex(params.q.trim().slice(0, 120)), 'i');
    query.$or = [{ name: regex }, { email: regex }, { accountReference: regex }, { companyName: regex }];
  }
  const collection = db.collection('partner_accounts');
  return Promise.all([
    collection.countDocuments(query),
    collection.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
  ]).then(async ([total, docs]) => {
    const parentIds = [...new Set(docs.map((item) => item.parentAgentId).filter((value) => value && value.toString).map((value) => value.toString()))].filter((value) => /^[a-f\d]{24}$/i.test(value)).map((value) => new ObjectId(value));
    const parents = parentIds.length ? await collection.find({ _id: { $in: parentIds } } as never, { projection: { name: 1, accountReference: 1 } } as never).toArray() : [];
    const parentMap = new Map(parents.map((parent) => [parent._id.toString(), { id: parent._id.toString(), name: parent.name, reference: parent.accountReference }]));
    const applicationIds = docs.map((item) => item.applicationId).filter(Boolean);
    const applications = applicationIds.length ? await db.collection('partner_applications').find({ _id: { $in: applicationIds } } as never, { projection: { applicationReference: 1, reference: 1 } } as never).toArray() : [];
    const appMap = new Map(applications.map((app) => [app._id.toString(), app.applicationReference || app.reference || app._id.toString().slice(-8).toUpperCase()]));
    return { items: docs.map((item) => ({ ...stripSensitiveFields(item), id: item._id.toString(), referralCode: typeof item.referralCode === 'string' ? item.referralCode : null, ...compensationOf(item as Record<string, unknown>), parentAgent: item.parentAgentId ? parentMap.get(item.parentAgentId.toString()) || null : null, applicationReference: item.applicationId ? appMap.get(item.applicationId.toString()) || '' : '' })), page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) };
  });
}

export async function getAccountDetail(db: Db, id: string) {
  if (!/^[a-f\d]{24}$/i.test(id)) return null;
  const account = await db.collection('partner_accounts').findOne({ _id: new ObjectId(id) } as never);
  if (!account) return null;
  const [notes, activity, parent, children, application] = await Promise.all([
    db.collection('partner_admin_notes').find({ targetType: 'account', targetId: id }).sort({ createdAt: -1 }).limit(50).toArray(),
    db.collection('partnership_audit_events').find({ target: `account:${id}` }).sort({ createdAt: -1 }).limit(30).toArray(),
    account.parentAgentId ? db.collection('partner_accounts').findOne({ _id: account.parentAgentId } as never, { projection: { name: 1, accountReference: 1, status: 1 } } as never) : null,
    account.role === 'agent' ? db.collection('partner_accounts').find({ parentAgentId: new ObjectId(id), role: 'sub_agent' } as never, { projection: { name: 1, accountReference: 1, status: 1 } } as never).toArray() : [],
    account.applicationId ? db.collection('partner_applications').findOne({ _id: account.applicationId } as never, { projection: { applicationReference: 1, reference: 1, status: 1 } } as never) : null,
  ]);
  return {
    item: { ...stripSensitiveFields(account), id, referralCode: typeof account.referralCode === 'string' ? account.referralCode : null, ...compensationOf(account as Record<string, unknown>), parentAgent: parent ? { id: parent._id.toString(), name: parent.name, reference: parent.accountReference, status: parent.status } : null, subAgents: children.map((child) => ({ id: child._id.toString(), name: child.name, reference: child.accountReference, status: child.status })), application: application ? { id: application._id.toString(), reference: application.applicationReference || application.reference || application._id.toString().slice(-8).toUpperCase(), status: application.status } : null },
    notes: notes.map((note) => ({ id: String(note._id), text: note.text, createdAt: note.createdAt, actorName: note.actorName })),
    activity: activity.map((event) => ({ id: String(event._id), action: event.action, createdAt: event.createdAt, details: event.details })),
  };
}

export async function createPartnerAccount(db: Db, body: Record<string, unknown>, actorId: string) {
  const applicationId = typeof body.applicationId === 'string' && body.applicationId ? (/^[a-f\d]{24}$/i.test(body.applicationId) ? new ObjectId(body.applicationId) : 'invalid') : null;
  const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 160) : '';
  const applicantType = typeof body.applicantType === 'string' ? body.applicantType : '';
  const category = typeof body.partnershipCategory === 'string' ? body.partnershipCategory : '';
  const role = typeof body.role === 'string' ? body.role : '';
  const parentIdText = typeof body.parentAgentId === 'string' ? body.parentAgentId : '';
  const parentAgentId = parentIdText && /^[a-f\d]{24}$/i.test(parentIdText) ? new ObjectId(parentIdText) : null;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'VALIDATION_ERROR', 'Enter a valid account email.');
  if (!name) throw new HttpError(400, 'VALIDATION_ERROR', 'Enter the account holder name.');
  if (!isApplicantType(applicantType)) throw new HttpError(400, 'VALIDATION_ERROR', 'Choose Individual or Company as the applicant type.');
  if (!category || !isKnownPartnershipCategory(category)) throw new HttpError(400, 'VALIDATION_ERROR', 'Choose a supported partnership category.');
  if (!ACCOUNT_ROLES.includes(role as typeof ACCOUNT_ROLES[number])) throw new HttpError(400, 'VALIDATION_ERROR', 'Choose Agent or Sub-Agent as the account role.');
  if (role === 'sub_agent' && !parentAgentId) throw new HttpError(400, 'VALIDATION_ERROR', 'Choose a valid parent Agent for this Sub-Agent.');
  if (role === 'agent' && parentIdText) throw new HttpError(400, 'VALIDATION_ERROR', 'Agent accounts cannot be assigned a parent.');
  if (typeof body.applicationId === 'string' && body.applicationId && applicationId === 'invalid') throw new HttpError(400, 'VALIDATION_ERROR', 'Application reference is invalid.');
  const accounts = db.collection('partner_accounts');
  let application: ReturnType<typeof mapApplication> | null = null;
  if (applicationId && applicationId !== 'invalid') {
    const source = await db.collection('partner_applications').findOne({ _id: applicationId } as never);
    if (!source) throw new HttpError(404, 'NOT_FOUND', 'Application not found.');
    if (normalizeApplicationStatus(source.status) !== 'approved') throw new HttpError(409, 'INVALID_STATUS_TRANSITION', 'Only an approved application can be linked to a CRM account.');
    application = mapApplication(source as Record<string, unknown>);
    if (!application.email || normalizeEmail(application.email) !== email) throw new HttpError(409, 'VALIDATION_ERROR', 'Account email must match the approved application.');
    if (application.applicantName.trim().slice(0, 160) !== name || application.applicantType !== applicantType || application.category !== category) {
      throw new HttpError(409, 'VALIDATION_ERROR', 'Account name, applicant type and partnership category must match the approved application.');
    }
    // Historical applications keep their legacy category; only the linked application may use it.
    if (await accounts.findOne({ applicationId } as never)) throw new HttpError(409, 'DUPLICATE', 'A CRM account has already been created for this application.');
  } else if (!isPartnershipCategory(category)) {
    // New direct accounts must use one of the four current categories.
    throw new HttpError(400, 'VALIDATION_ERROR', 'Choose a supported partnership category.');
  }
  const compensation = { compensationModel: 'revenue_share' as const, commissionPercent: 50, ...parseCompensationInput(body) };
  await assertEmailAvailable(db, email);
  if (role === 'sub_agent') {
    const parent = await accounts.findOne({ _id: parentAgentId!, role: 'agent', status: 'active' } as never);
    if (!parent) throw new HttpError(400, 'VALIDATION_ERROR', 'The selected parent must be an active Agent.');
  }
  const now = new Date();
  const referralCode = await generateUniqueReferralCode(db, name);
  const account = { accountReference: `TS-${randomBytes(5).toString('hex').toUpperCase()}`, name, email, normalizedEmail: email, applicantType, partnershipCategory: category, role, status: 'pending_activation', referralCode, ...compensation, ...(applicationId && applicationId !== 'invalid' ? { applicationId } : {}), ...(parentAgentId ? { parentAgentId } : {}), companyName: application?.companyName || '', createdAt: now, updatedAt: now, createdBy: actorId, statusHistory: [{ from: null, to: 'pending_activation', actorId, createdAt: now }], demoRecord: false };
  const inserted = await accounts.insertOne(account as never);
  return { item: { ...stripSensitiveFields(account), id: inserted.insertedId.toString() }, invitationCreated: false, auditAction: 'partner_account_created', auditTarget: `account:${inserted.insertedId}`, auditDetails: { role, applicantType, category, applicationId: applicationId && applicationId !== 'invalid' ? applicationId.toString() : null } };
}

export async function updatePartnerAccount(db: Db, id: string, body: Record<string, unknown>, actorId: string) {
  const objectId = /^[a-f\d]{24}$/i.test(id) ? new ObjectId(id) : null;
  if (!objectId) throw new HttpError(404, 'NOT_FOUND', 'Record not found.');
  const accounts = db.collection('partner_accounts');
  const current = await accounts.findOne({ _id: objectId } as never);
  if (!current) throw new HttpError(404, 'NOT_FOUND', 'Record not found.');
  const updates: Record<string, unknown> = {};
  const changes: Record<string, unknown> = {};
  if (typeof body.name === 'string') {
    const name = body.name.trim().slice(0, 160);
    if (!name) throw new HttpError(400, 'VALIDATION_ERROR', 'Name cannot be blank.');
    if (name !== current.name) { updates.name = name; changes.nameChanged = true; }
  }
  if (typeof body.email === 'string') {
    const email = normalizeEmail(body.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'VALIDATION_ERROR', 'Enter a valid email address.');
    if (email !== current.normalizedEmail) { updates.email = email; updates.normalizedEmail = email; changes.emailChanged = true; }
  }
  if (typeof body.applicantType === 'string') {
    if (!isApplicantType(body.applicantType)) throw new HttpError(400, 'VALIDATION_ERROR', 'Choose a supported applicant type.');
    if (body.applicantType !== current.applicantType) { updates.applicantType = body.applicantType; changes.applicantTypeChanged = true; }
  }
  if (typeof body.partnershipCategory === 'string') {
    if (!isPartnershipCategory(body.partnershipCategory)) throw new HttpError(400, 'VALIDATION_ERROR', 'Choose a supported partnership category.');
    if (body.partnershipCategory !== current.partnershipCategory) { updates.partnershipCategory = body.partnershipCategory; changes.categoryChanged = true; }
  }
  if (typeof body.administrativeNote === 'string') updates.administrativeNote = body.administrativeNote.trim().slice(0, 2000);
  const compensation = parseCompensationInput(body);
  if (compensation.compensationModel !== undefined && compensation.compensationModel !== current.compensationModel) {
    updates.compensationModel = compensation.compensationModel;
    changes.compensationModel = compensation.compensationModel;
  }
  if (compensation.commissionPercent !== undefined && compensation.commissionPercent !== current.commissionPercent) {
    updates.commissionPercent = compensation.commissionPercent;
    changes.commissionPercent = compensation.commissionPercent;
  }
  if (typeof body.status === 'string') {
    const next = body.status;
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 1000) : '';
    if (!ACCOUNT_STATUSES.includes(next as typeof ACCOUNT_STATUSES[number]) || !canTransitionAccountStatus(current.status, next)) throw new HttpError(409, 'INVALID_STATUS_TRANSITION', 'That account status transition is not allowed.');
    if (requiresStatusReason(next) && !reason) throw new HttpError(400, 'VALIDATION_ERROR', 'Add an administrative reason for suspension or disabling.');
    if (next !== current.status) {
      updates.status = next; updates.statusReason = reason; changes.status = { from: current.status, to: next, reason };
      updates.$push = { statusHistory: { from: current.status, to: next, actorId, reason, createdAt: new Date() } };
    }
  }
  if (changes.emailChanged) await assertEmailAvailable(db, String(updates.normalizedEmail), { partnerAccountId: id });
  if (!Object.keys(updates).length) throw new HttpError(400, 'VALIDATION_ERROR', 'No account changes were provided.');
  const push = updates.$push; delete updates.$push;
  const update: Record<string, unknown> = { $set: { ...updates, updatedAt: new Date() } };
  if (push) update.$push = push;
  const result = await accounts.updateOne({ _id: objectId, updatedAt: current.updatedAt } as never, update as never);
  if (!result.modifiedCount) throw new HttpError(409, 'CONCURRENT_UPDATE', 'This account changed during your edit. Refresh and try again.');
  const statusRevokes = changes.status && ['suspended', 'disabled'].includes(String((changes.status as { to: string }).to));
  if (statusRevokes || changes.emailChanged) {
    const revokedReason = statusRevokes ? String((changes.status as { to: string }).to) : 'email_changed';
    await db.collection('partner_sessions').updateMany({ accountId: id, revokedAt: { $exists: false } } as never, { $set: { revokedAt: new Date(), revokedReason } } as never);
  }
  const updated = await accounts.findOne({ _id: objectId } as never);
  return { item: updated ? { ...stripSensitiveFields(updated), id, referralCode: typeof updated.referralCode === 'string' ? updated.referralCode : null, ...compensationOf(updated as Record<string, unknown>) } : updated, auditAction: changes.status ? 'partner_account_status_changed' : 'partner_account_updated', auditTarget: `account:${id}`, auditDetails: changes };
}
