import type { NextRequest } from 'next/server';
import { getDb } from './db';

export async function audit(request: NextRequest | Request | null, action: string, actorId: string | null, target: string, details: Record<string, unknown> = {}) {
  const db = await getDb();
  const ip = request?.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request?.headers.get('x-real-ip') || null;
  await db.collection('partnership_audit_events').insertOne({ action, actorId, target, details, ipAddress: ip, createdAt: new Date() });
}
