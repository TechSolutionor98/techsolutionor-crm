import type { Db } from 'mongodb';
import { getDb } from '../config/database.js';

export async function recordAudit(input: { action: string; actorId: string | null; target: string; details?: Record<string, unknown>; ipAddress?: string | null; requestId?: string }) {
  const db: Db = await getDb();
  const now = new Date();
  await db.collection('partnership_audit_events').insertOne({
    action: input.action,
    actorId: input.actorId,
    target: input.target,
    details: input.details || {},
    ipAddress: input.ipAddress || null,
    createdAt: now,
    ...(input.requestId ? { requestId: input.requestId } : {}),
  });
}
