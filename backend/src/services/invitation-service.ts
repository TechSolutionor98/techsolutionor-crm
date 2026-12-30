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

export function listInvitations(db: Db, params: Record<string, string>) {
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page || '1', 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(params.limit || '20', 10) || 20));
  const skip = (page - 1) * limit;
  const status = params.status;
  const query: Record<string, unknown> = status && ['pending', 'activated', 'revoked', 'expired'].includes(status) ? { status } : {};
  const collection = db.collection('activation_invitations');
  return Promise.all([
    collection.countDocuments(query as never),
    collection.find(query as never).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
  ]).then(async ([total, docs]) => {
    const accountIds = docs.map((item) => item.accountId).filter(Boolean);
    const accounts = accountIds.length ? await db.collection('partner_accounts').find({ _id: { $in: accountIds } } as never, { projection: { name: 1, email: 1, accountReference: 1, status: 1 } } as never).toArray() : [];
    const map = new Map(accounts.map((account) => [account._id.toString(), account]));
    const items = docs.map(({ tokenHash: _tokenHash, ...item }) => ({ ...item, id: item._id.toString(), account: map.get(item.accountId?.toString()) || null }));
    return { items, page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) };
  });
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
