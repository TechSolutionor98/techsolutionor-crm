import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { authorizeAdmin, parseObjectId, readJson } from '@/lib/admin-api';
import { audit } from '@/lib/audit';

export async function POST(request: NextRequest) {
  const { admin, response } = await authorizeAdmin(request, true);
  if (response || !admin) return response!;
  const body = await readJson(request);
  const targetType = body?.targetType;
  const targetId = typeof body?.targetId === 'string' ? body.targetId : '';
  const value = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!['application', 'account'].includes(String(targetType)) || !parseObjectId(targetId)) return NextResponse.json({ error: 'Choose a valid application or account.' }, { status: 400 });
  if (!value || value.length > 2000) return NextResponse.json({ error: 'Notes must contain 1 to 2,000 characters.' }, { status: 400 });
  const db = await getDb();
  const collection = targetType === 'application' ? 'partner_applications' : 'partner_accounts';
  const objectId = parseObjectId(targetId);
  if (!objectId || !await db.collection(collection).findOne({ _id: objectId }, { projection: { _id: 1 } })) return NextResponse.json({ error: 'Record not found.' }, { status: 404 });
  const now = new Date();
  const result = await db.collection('partner_admin_notes').insertOne({ targetType, targetId, text: value, actorId: admin.id, actorName: admin.name, createdAt: now, updatedAt: now });
  await audit(request, 'administrative_note_added', admin.id, `${targetType}:${targetId}`, { noteId: result.insertedId.toString() });
  return NextResponse.json({ item: { id: result.insertedId.toString(), targetType, targetId, text: value, actorName: admin.name, createdAt: now } }, { status: 201 });
}
