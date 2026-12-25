import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { authorizeAdmin, badRequestId, parseObjectId, readJson } from '@/lib/admin-api';
import { audit } from '@/lib/audit';
import { mapApplication, normalizeApplicationStatus, type ApplicationStatus } from '@/lib/partnership-domain/application-mapping';

const allowed = new Set<ApplicationStatus>(['pending_review', 'approved', 'rejected', 'more_information']);

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { response } = await authorizeAdmin(request);
  if (response) return response;
  const { id } = await context.params;
  const objectId = parseObjectId(id);
  if (!objectId) return badRequestId();
  const db = await getDb();
  const doc = await db.collection('partner_applications').findOne({ _id: objectId });
  if (!doc) return badRequestId();
  const notes = await db.collection('partner_admin_notes').find({ targetType: 'application', targetId: id }).sort({ createdAt: -1 }).limit(50).toArray();
  return NextResponse.json({ item: mapApplication(doc), statusHistory: Array.isArray(doc.statusHistory) ? doc.statusHistory : [], notes: notes.map((note) => ({ id: String(note._id), text: note.text, createdAt: note.createdAt, actorName: note.actorName })) }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { admin, response } = await authorizeAdmin(request, true);
  if (response || !admin) return response!;
  const { id } = await context.params;
  const objectId = parseObjectId(id);
  if (!objectId) return badRequestId();
  const body = await readJson(request);
  const status = typeof body?.status === 'string' ? body.status as ApplicationStatus : null;
  const reason = typeof body?.rejectionReason === 'string' ? body.rejectionReason.trim().slice(0, 1000) : '';
  if (!status || !allowed.has(status)) return NextResponse.json({ error: 'Choose a valid application status.' }, { status: 400 });
  if (status === 'rejected' && !reason) return NextResponse.json({ error: 'Add a rejection reason before rejecting this application.' }, { status: 400 });
  const db = await getDb();
  const collection = db.collection('partner_applications');
  const current = await collection.findOne({ _id: objectId });
  if (!current) return badRequestId();
  const from = normalizeApplicationStatus(current.status);
  if (from !== 'pending_review' || !['approved', 'rejected', 'more_information'].includes(status)) return NextResponse.json({ error: 'Only pending applications can be approved, rejected, or returned for more information.' }, { status: 409 });
  const now = new Date();
  const result = await collection.updateOne({ _id: objectId, updatedAt: current.updatedAt }, {
    $set: { status, updatedAt: now, ...(status === 'rejected' ? { rejectionReason: reason } : {}) },
    $push: { statusHistory: { from, to: status, actorId: admin.id, createdAt: now, reason: status === 'rejected' ? reason : '' } } as never,
  });
  if (!result.modifiedCount) return NextResponse.json({ error: 'This application changed while you were reviewing it. Refresh and try again.' }, { status: 409 });
  await audit(request, `application_${status}`, admin.id, `application:${id}`, { from, to: status, reason: status === 'rejected' ? reason : '' });
  const updated = await collection.findOne({ _id: objectId });
  return NextResponse.json({ item: mapApplication(updated!), accountCreated: false, invitationCreated: false });
}
