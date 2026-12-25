import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db';
import { authorizeAdmin, pagination } from '@/lib/admin-api';
import { escapeRegex } from '@/lib/partnership-domain/application-mapping';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { response } = await authorizeAdmin(request);
  if (response) return response;
  const { page, limit, skip } = pagination(request.nextUrl);
  const search = request.nextUrl.searchParams.get('q')?.trim().slice(0, 120) || '';
  const action = request.nextUrl.searchParams.get('action')?.trim().slice(0, 80) || '';
  const query: Record<string, unknown> = {};
  if (action) query.action = action;
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ action: regex }, { target: regex }, { actorId: regex }];
  }
  const collection = (await getDb()).collection('partnership_audit_events');
  const [total, events] = await Promise.all([collection.countDocuments(query), collection.find(query).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).toArray()]);
  const actorIds = [...new Set(events.map((item) => item.actorId).filter((value) => typeof value === 'string'))];
  const actorObjectIds = actorIds.map((value) => /^[a-f\d]{24}$/i.test(value) ? new ObjectId(value) : null).filter((value): value is ObjectId => value !== null);
  const admins = actorObjectIds.length ? await (await getDb()).collection('partnership_admin_users').find({ _id: { $in: actorObjectIds } }, { projection: { name: 1, email: 1 } }).toArray() : [];
  const actors = new Map(admins.map((admin) => [admin._id.toString(), admin.name || admin.email || 'Administrator']));
  return NextResponse.json({ items: events.map((event) => ({ id: event._id.toString(), action: event.action, actorId: event.actorId, actorName: actors.get(String(event.actorId)) || (event.actorId ? 'Administrator' : 'System'), target: event.target, createdAt: event.createdAt, ipAddress: event.ipAddress || null })), page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) }, { headers: { 'Cache-Control': 'private, no-store' } });
}
