import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { authorizeAdmin, badRequestId, parseObjectId, readJson } from '@/lib/admin-api';
import { audit } from '@/lib/audit';

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { admin, response } = await authorizeAdmin(request, true);
  if (response || !admin) return response!;
  const { id } = await context.params;
  const objectId = parseObjectId(id);
  if (!objectId) return badRequestId();
  const body = await readJson(request);
  if (body?.action !== 'revoke') return NextResponse.json({ error: 'Only pending invitation revocation is available in this phase.' }, { status: 400 });
  const db = await getDb(); const invitations = db.collection('activation_invitations');
  const invitation = await invitations.findOne({ _id: objectId });
  if (!invitation) return badRequestId();
  if (invitation.status !== 'pending') return NextResponse.json({ error: 'Only pending invitations can be revoked.' }, { status: 409 });
  const now = new Date();
  const result = await invitations.updateOne({ _id: objectId, status: 'pending' }, { $set: { status: 'revoked', revokedAt: now, updatedAt: now } });
  if (!result.modifiedCount) return NextResponse.json({ error: 'Invitation changed while you were updating it.' }, { status: 409 });
  await audit(request, 'activation_invitation_revoked', admin.id, `invitation:${id}`, { accountId: invitation.accountId?.toString() || '' });
  return NextResponse.json({ ok: true, status: 'revoked' });
}
