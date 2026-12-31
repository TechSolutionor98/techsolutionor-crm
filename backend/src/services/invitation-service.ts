import type { Db } from 'mongodb';
import { ObjectId } from 'mongodb';
import { escapeRegex } from './application-mapping.js';
import { HttpError } from '../utils/http.js';
import { randomBytes, createHash } from 'node:crypto';
import { loadEnv } from '../config/env.js';
import { sendActivationEmail } from './mail-service.js';

const INVITATION_TTL_MS = 72 * 60 * 60 * 1000;

// Per-account invitation rate limit, shared in-memory (matches Phase 04.D.3 pattern).
const invitationBuckets = new Map<string, { count: number; resetAt: number }>();
export function resetInvitationRateLimits() { invitationBuckets.clear(); }
export function checkInvitationRateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const bucket = invitationBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) { invitationBuckets.set(key, { count: 1, resetAt: now + windowMs }); return { allowed: true, retryAfter: 0 }; }
  if (bucket.count >= limit) return { allowed: false, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) };
  bucket.count += 1;
  return { allowed: true, retryAfter: 0 };
}

// Read-only lifecycle classifications: expiry does not require a database write.
export async function listInvitations(db: Db, params: Record<string, string>) {
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page || '1', 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(params.limit || '20', 10) || 20));
  const now = new Date();
  const collection = db.collection('activation_invitations');
  const accountsCollection = db.collection('partner_accounts');
  const statuses: Record<string, Record<string, unknown>> = {
    pending: { status: 'pending', expiresAt: { $gt: now } },
    used: { status: { $in: ['used', 'activated'] } },
    activated: { status: 'activated' },
    revoked: { status: 'revoked' },
    expired: { $or: [{ status: 'expired' }, { status: 'pending', expiresAt: { $lte: now } }] },
  };
  const query: Record<string, unknown> = {};
  const status = params.status;
  if (status && Object.prototype.hasOwnProperty.call(statuses, status)) Object.assign(query, statuses[status]);
  const delivery = params.delivery;
  if (delivery === 'sent' || delivery === 'failed') query.deliveryStatus = delivery;
  if (delivery === 'not_sent') query.deliveryStatus = { $in: ['not_sent', 'not_sent_development_transport'] };
  const from = params.from && /^\d{4}-\d{2}-\d{2}$/.test(params.from) ? new Date(params.from + 'T00:00:00.000Z') : null;
  const to = params.to && /^\d{4}-\d{2}-\d{2}$/.test(params.to) ? new Date(params.to + 'T23:59:59.999Z') : null;
  if ((from && Number.isFinite(from.getTime())) || (to && Number.isFinite(to.getTime()))) {
    query.createdAt = { ...(from && Number.isFinite(from.getTime()) ? { $gte: from } : {}), ...(to && Number.isFinite(to.getTime()) ? { $lte: to } : {}) };
  }
  const search = params.q?.trim().slice(0, 100) || '';
  const role = params.role;
  const accountQuery: Record<string, unknown> = {};
  if (role === 'agent' || role === 'sub_agent') accountQuery.role = role;
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    accountQuery.$or = [{ name: regex }, { email: regex }, { accountReference: regex }];
  }
  if (Object.keys(accountQuery).length) {
    const matching = await accountsCollection.find(accountQuery as never, { projection: { _id: 1 } }).toArray();
    const ids = matching.map(account => account._id);
    query.accountId = { $in: [...ids, ...ids.map(id => id.toString())] };
  }
  const direction = params.direction === 'asc' ? 1 : -1;
  const sortField = params.sort === 'expiresAt' ? 'expiresAt' : 'createdAt';
  const statistics = params.stats === '1' ? Promise.all([
    collection.countDocuments({}),
    collection.countDocuments(statuses.pending as never),
    collection.countDocuments(statuses.used as never),
    collection.countDocuments(statuses.expired as never),
    collection.countDocuments(statuses.revoked as never),
    collection.countDocuments({ deliveryStatus: 'failed' }),
  ]).then(([total, pending, used, expired, revoked, failed]) => ({ total, pending, used, expired, revoked, failed })) : Promise.resolve(undefined);
  const [total, docs, stats] = await Promise.all([
    collection.countDocuments(query as never),
    collection.find(query as never).sort({ [sortField]: direction, _id: direction }).skip((page - 1) * limit).limit(limit).toArray(),
    statistics,
  ]);
  const accountIds = docs.flatMap(item => {
    const id = String(item.accountId || '');
    return item.accountId ? [item.accountId, ...(/^[a-f\d]{24}$/i.test(id) && typeof item.accountId === 'string' ? [new ObjectId(id)] : [])] : [];
  });
  const accounts = accountIds.length ? await accountsCollection.find({ _id: { $in: accountIds } } as never, { projection: { name: 1, email: 1, accountReference: 1, status: 1, role: 1 } }).toArray() : [];
  const map = new Map(accounts.map(account => [account._id.toString(), account]));
  const items = docs.map(({ tokenHash: _tokenHash, ...item }) => ({
    ...item,
    id: item._id.toString(),
    effectiveStatus: item.status === 'activated' ? 'used' : item.status === 'pending' && new Date(item.expiresAt).getTime() <= now.getTime() ? 'expired' : item.status,
    account: map.get(String(item.accountId || '')) || null,
  }));
  return { items, page, limit, total, pages: Math.max(1, Math.ceil(total / limit)), ...(stats ? { stats } : {}) };
}

export async function initiateInvitation(db: Db, body: Record<string, unknown>, actorId: string) {
  const accountIdText = typeof body.accountId === 'string' ? body.accountId : '';
  const accountId = /^[a-f\d]{24}$/i.test(accountIdText) ? new ObjectId(accountIdText) : null;
  if (!accountId) throw new HttpError(400, 'VALIDATION_ERROR', 'Choose a valid partner account.');
  const rate = checkInvitationRateLimit(`admin-invitation:${actorId}:${accountIdText}`, 4, 60 * 60 * 1000);
  if (!rate.allowed) throw new HttpError(429, 'RATE_LIMITED', 'Invitation actions are temporarily rate limited.');
  const account = await db.collection('partner_accounts').findOne({ _id: accountId } as never);
  if (!account) throw new HttpError(404, 'NOT_FOUND', 'Partner account not found.');
  if (account.status !== 'pending_activation') throw new HttpError(409, 'INVALID_STATUS_TRANSITION', 'Invitations can only be initiated for accounts awaiting activation.');
  const now = new Date();
  const invitations = db.collection('activation_invitations');
  await invitations.updateMany({ accountId, status: 'pending', expiresAt: { $lte: now } } as never, { $set: { status: 'expired', expiredAt: now, updatedAt: now } } as never);
  const current = await invitations.findOne({ accountId, status: 'pending', expiresAt: { $gt: now } } as never);
  const rawToken = randomBytes(32).toString('hex');
  const expiresAt = new Date(now.getTime() + INVITATION_TTL_MS);
  const doc = { accountId, tokenHash: createHash('sha256').update(rawToken).digest('hex'), status: 'pending', deliveryStatus: 'failed' as const, createdAt: now, expiresAt, createdBy: actorId, updatedAt: now, demoRecord: false };
  try {
    if (current) await invitations.updateOne({ _id: current._id, status: 'pending' } as never, { $set: { status: 'revoked', revokedAt: now, updatedAt: now } } as never);
    const inserted = await invitations.insertOne(doc as never);
    const activationUrl = `${loadEnv().CRM_FRONTEND_ORIGIN.replace(/\/+$/, '')}/activate?token=${rawToken}`;
    const deliveryStatus = await sendActivationEmail(String(account.email || ''), activationUrl, expiresAt);
    if (deliveryStatus === 'sent') {
      await invitations.updateOne({ _id: inserted.insertedId } as never, { $set: { deliveryStatus: 'sent', updatedAt: new Date() } } as never);
    }
    return { item: { id: inserted.insertedId.toString(), accountId: accountIdText, status: 'pending', deliveryStatus, createdAt: now, expiresAt }, notice: deliveryStatus === 'sent' ? 'Invitation email sent. The recipient can use the secure activation link in the email to set a password.' : 'Invitation recorded but email delivery failed. Check SMTP configuration and resend the invitation.', auditAction: current ? 'activation_invitation_resent' : 'activation_invitation_initiated', auditTarget: `invitation:${inserted.insertedId}`, auditDetails: { accountId: accountIdText, deliveryStatus, previousInvitationRevoked: Boolean(current) } };
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) throw new HttpError(409, 'DUPLICATE', 'An invitation was just created for this account. Refresh before trying again.');
    throw new HttpError(503, 'STORAGE_ERROR', 'Invitation could not be recorded.');
  }
}

export async function revokeInvitation(db: Db, id: string, actorId: string, action: unknown) {
  const objectId = /^[a-f\d]{24}$/i.test(id) ? new ObjectId(id) : null;
  if (!objectId) throw new HttpError(404, 'NOT_FOUND', 'Record not found.');
  if (action !== 'revoke') throw new HttpError(400, 'VALIDATION_ERROR', 'Only pending invitation revocation is available in this phase.');
  const invitations = db.collection('activation_invitations');
  const invitation = await invitations.findOne({ _id: objectId } as never);
  if (!invitation) throw new HttpError(404, 'NOT_FOUND', 'Record not found.');
  if (invitation.status !== 'pending') throw new HttpError(409, 'INVALID_STATUS_TRANSITION', 'Only pending invitations can be revoked.');
  const now = new Date();
  const result = await invitations.updateOne({ _id: objectId, status: 'pending' } as never, { $set: { status: 'revoked', revokedAt: now, updatedAt: now } } as never);
  if (!result.modifiedCount) throw new HttpError(409, 'CONCURRENT_UPDATE', 'Invitation changed while you were updating it.');
  return { ok: true, status: 'revoked', auditAction: 'activation_invitation_revoked', auditTarget: `invitation:${id}`, auditDetails: { accountId: invitation.accountId?.toString() || '' } };
}

export function searchNetworkAgents(db: Db, params: Record<string, string>) {
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page || '1', 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(params.limit || '20', 10) || 20));
  const skip = (page - 1) * limit;
  const search = params.q?.trim().slice(0, 100) || '';
  const accounts = db.collection('partner_accounts');
  const match: Record<string, unknown> = { role: 'agent' };
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    match.$or = [{ name: regex }, { email: regex }, { accountReference: regex }];
  }
  return Promise.all([
    accounts.countDocuments(match as never),
    accounts.find(match as never).sort({ name: 1 }).skip(skip).limit(limit).toArray(),
  ]).then(async ([total, agents]) => {
    const ids = agents.map((agent) => agent._id);
    const children = ids.length ? await accounts.find({ role: 'sub_agent', parentAgentId: { $in: ids } } as never).sort({ name: 1 }).toArray() : [];
    const byParent = new Map<string, typeof children>();
    for (const child of children) {
      const key = child.parentAgentId?.toString();
      if (key) byParent.set(key, [...(byParent.get(key) || []), child]);
    }
    return { items: agents.map((agent) => ({ id: agent._id.toString(), reference: agent.accountReference, name: agent.name, email: agent.email, status: agent.status, applicantType: agent.applicantType, partnershipCategory: agent.partnershipCategory, createdAt: agent.createdAt, subAgentCount: byParent.get(agent._id.toString())?.length || 0, subAgents: (byParent.get(agent._id.toString()) || []).map((child) => ({ id: child._id.toString(), reference: child.accountReference, name: child.name, email: child.email, status: child.status, createdAt: child.createdAt })) })), page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) };
  });
}
