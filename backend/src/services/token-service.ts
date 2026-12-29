import type { Db } from 'mongodb';

export const INVITATION_TTL_MS = 72 * 60 * 60 * 1000;
export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

export async function createActivationToken(db: Db, accountId: string, adminId: string): Promise<{ raw: string; invitationId: string; expiresAt: Date }> {
  const { randomToken, hashToken } = await import('../utils/tokens.js');
  const now = new Date();
  const invitations = db.collection('activation_invitations');
  await invitations.updateMany({ accountId, status: 'pending', expiresAt: { $lte: now } }, { $set: { status: 'expired', expiredAt: now, updatedAt: now } });
  await invitations.updateMany({ accountId, status: 'pending', expiresAt: { $gt: now } }, { $set: { status: 'revoked', revokedAt: now, updatedAt: now } });
  const raw = randomToken();
  const expiresAt = new Date(now.getTime() + INVITATION_TTL_MS);
  const doc = { accountId, tokenHash: hashToken(raw), status: 'pending', deliveryStatus: 'not_sent_development_transport', createdAt: now, expiresAt, createdBy: adminId, updatedAt: now, demoRecord: false };
  const inserted = await invitations.insertOne(doc);
  return { raw, invitationId: inserted.insertedId.toString(), expiresAt };
}

export async function consumeActivationToken(db: Db, rawToken: string): Promise<{ accountId: string } | null> {
  const { hashToken } = await import('../utils/tokens.js');
  const now = new Date();
  const invitations = db.collection('activation_invitations');
  const invitation = await invitations.findOne({ tokenHash: hashToken(rawToken) });
  if (!invitation) return null;
  if (invitation.status !== 'pending') return null;
  if (new Date(invitation.expiresAt).getTime() <= now.getTime()) {
    await invitations.updateOne({ _id: invitation._id, status: 'pending' }, { $set: { status: 'expired', expiredAt: now, updatedAt: now } });
    return null;
  }
  // Single-use: atomically claim the token so replay is impossible.
  const claimed = await invitations.updateOne({ _id: invitation._id, status: 'pending' }, { $set: { status: 'used', usedAt: now, updatedAt: now } });
  if (!claimed.modifiedCount) return null;
  return { accountId: invitation.accountId.toString() };
}

export async function createPasswordResetToken(db: Db, collection: string, subjectId: string, email: string): Promise<{ raw: string; expiresAt: Date } | null> {
  const { randomToken, hashResetToken } = await import('../utils/tokens.js');
  const now = new Date();
  const resets = db.collection(collection);
  await resets.updateMany({ subjectId, status: 'pending' }, { $set: { status: 'revoked', revokedAt: now, updatedAt: now } });
  const raw = randomToken();
  const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);
  await resets.insertOne({ subjectId, email, tokenHash: hashResetToken(raw), status: 'pending', createdAt: now, expiresAt, updatedAt: now });
  return { raw, expiresAt };
}

export async function consumePasswordResetToken(db: Db, collection: string, rawToken: string): Promise<{ subjectId: string } | null> {
  const { hashResetToken } = await import('../utils/tokens.js');
  const now = new Date();
  const resets = db.collection(collection);
  const doc = await resets.findOne({ tokenHash: hashResetToken(rawToken) });
  if (!doc) return null;
  if (doc.status !== 'pending') return null;
  if (new Date(doc.expiresAt).getTime() <= now.getTime()) {
    await resets.updateOne({ _id: doc._id, status: 'pending' }, { $set: { status: 'expired', expiredAt: now, updatedAt: now } });
    return null;
  }
  const claimed = await resets.updateOne({ _id: doc._id, status: 'pending' }, { $set: { status: 'used', usedAt: now, updatedAt: now } });
  if (!claimed.modifiedCount) return null;
  return { subjectId: doc.subjectId };
}