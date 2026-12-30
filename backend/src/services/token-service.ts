import type { Db } from 'mongodb';
import { ObjectId } from 'mongodb';

export const INVITATION_TTL_MS = 72 * 60 * 60 * 1000;
export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

export async function consumeActivationToken(db: Db, rawToken: string): Promise<{ accountId: ObjectId; rollbackTokenClaim: () => Promise<void> } | null> {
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
  // This marks the invitation used but can be rolled back if account activation fails.
  const claimed = await invitations.updateOne({ _id: invitation._id, status: 'pending' }, { $set: { status: 'used', usedAt: now, updatedAt: now } });
  if (!claimed.modifiedCount) return null;
  const accountId = invitation.accountId instanceof ObjectId ? invitation.accountId : new ObjectId(String(invitation.accountId));
  return { accountId, rollbackTokenClaim: async () => {
    await invitations.updateOne({ _id: invitation._id, status: 'used' }, { $set: { status: 'pending', usedAt: undefined, updatedAt: now } } as never);
  } };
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