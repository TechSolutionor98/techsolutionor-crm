import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { authorizeAdmin, badRequestId, parseObjectId, readJson } from '@/lib/admin-api';
import { audit } from '@/lib/audit';
import { canTransitionAccountStatus, requiresStatusReason, ACCOUNT_STATUSES } from '@/lib/partnership-domain/account-policy';
import { isApplicantType, isPartnershipCategory } from '@/lib/partnership-domain/categories';
import { normalizeEmail } from '@/lib/security';

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { response } = await authorizeAdmin(request);
  if (response) return response;
  const { id } = await context.params; const objectId = parseObjectId(id);
  if (!objectId) return badRequestId();
  const db = await getDb(); const account = await db.collection('partner_accounts').findOne({ _id: objectId });
  if (!account) return badRequestId();
  const [notes, activity, parent, children, application] = await Promise.all([
    db.collection('partner_admin_notes').find({ targetType: 'account', targetId: id }).sort({ createdAt: -1 }).limit(50).toArray(),
    db.collection('partnership_audit_events').find({ target: `account:${id}` }).sort({ createdAt: -1 }).limit(30).toArray(),
    account.parentAgentId ? db.collection('partner_accounts').findOne({ _id: account.parentAgentId }, { projection: { name: 1, accountReference: 1, status: 1 } }) : null,
    account.role === 'agent' ? db.collection('partner_accounts').find({ parentAgentId: objectId, role: 'sub_agent' }, { projection: { name: 1, accountReference: 1, status: 1 } }).toArray() : [],
    account.applicationId ? db.collection('partner_applications').findOne({ _id: account.applicationId }, { projection: { applicationReference: 1, reference: 1, status: 1 } }) : null,
  ]);
  return NextResponse.json({ item: { ...account, id, parentAgent: parent ? { id: parent._id.toString(), name: parent.name, reference: parent.accountReference, status: parent.status } : null, subAgents: children.map((child) => ({ id: child._id.toString(), name: child.name, reference: child.accountReference, status: child.status })), application: application ? { id: application._id.toString(), reference: application.applicationReference || application.reference || application._id.toString().slice(-8).toUpperCase(), status: application.status } : null }, notes: notes.map((note) => ({ id: String(note._id), text: note.text, createdAt: note.createdAt, actorName: note.actorName })), activity: activity.map((event) => ({ id: String(event._id), action: event.action, createdAt: event.createdAt, details: event.details })) }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { admin, response } = await authorizeAdmin(request, true);
  if (response || !admin) return response!;
  const { id } = await context.params; const objectId = parseObjectId(id);
  if (!objectId) return badRequestId();
  const body = await readJson(request);
  const db = await getDb(); const accounts = db.collection('partner_accounts');
  const current = await accounts.findOne({ _id: objectId });
  if (!current) return badRequestId();
  const updates: Record<string, unknown> = {};
  const changes: Record<string, unknown> = {};
  if (typeof body?.name === 'string') {
    const name = body.name.trim().slice(0, 160);
    if (!name) return NextResponse.json({ error: 'Name cannot be blank.' }, { status: 400 });
    if (name !== current.name) { updates.name = name; changes.nameChanged = true; }
  }
  if (typeof body?.email === 'string') {
    const email = normalizeEmail(body.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
    if (email !== current.normalizedEmail) { updates.email = email; updates.normalizedEmail = email; changes.emailChanged = true; }
  }
  if (typeof body?.applicantType === 'string') {
    if (!isApplicantType(body.applicantType)) return NextResponse.json({ error: 'Choose a supported applicant type.' }, { status: 400 });
    if (body.applicantType !== current.applicantType) { updates.applicantType = body.applicantType; changes.applicantTypeChanged = true; }
  }
  if (typeof body?.partnershipCategory === 'string') {
    if (!isPartnershipCategory(body.partnershipCategory)) return NextResponse.json({ error: 'Choose a supported partnership category.' }, { status: 400 });
    if (body.partnershipCategory !== current.partnershipCategory) { updates.partnershipCategory = body.partnershipCategory; changes.categoryChanged = true; }
  }
  if (typeof body?.administrativeNote === 'string') updates.administrativeNote = body.administrativeNote.trim().slice(0, 2000);
  if (typeof body?.status === 'string') {
    const next = body.status;
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 1000) : '';
    if (!ACCOUNT_STATUSES.includes(next as typeof ACCOUNT_STATUSES[number]) || !canTransitionAccountStatus(current.status, next)) return NextResponse.json({ error: 'That account status transition is not allowed.' }, { status: 409 });
    if (requiresStatusReason(next) && !reason) return NextResponse.json({ error: 'Add an administrative reason for suspension or disabling.' }, { status: 400 });
    if (next !== current.status) {
      updates.status = next; updates.statusReason = reason; changes.status = { from: current.status, to: next, reason };
      updates.$push = { statusHistory: { from: current.status, to: next, actorId: admin.id, reason, createdAt: new Date() } };
    }
  }
  if (!Object.keys(updates).length) return NextResponse.json({ error: 'No account changes were provided.' }, { status: 400 });
  const push = updates.$push; delete updates.$push;
  const update: Record<string, unknown> = { $set: { ...updates, updatedAt: new Date() } };
  if (push) update.$push = push;
  try {
    const result = await accounts.updateOne({ _id: objectId, updatedAt: current.updatedAt }, update as never);
    if (!result.modifiedCount) return NextResponse.json({ error: 'This account changed during your edit. Refresh and try again.' }, { status: 409 });
    if (changes.status && ['suspended', 'disabled'].includes(String((changes.status as { to: string }).to))) {
      await db.collection('partner_sessions').updateMany({ accountId: objectId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date(), revokedReason: String((changes.status as { to: string }).to) } });
    }
    await audit(request, changes.status ? 'partner_account_status_changed' : 'partner_account_updated', admin.id, `account:${id}`, changes);
    return NextResponse.json({ item: await accounts.findOne({ _id: objectId }) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) return NextResponse.json({ error: 'That email address is already assigned to an account.' }, { status: 409 });
    return NextResponse.json({ error: 'Account update failed.' }, { status: 503 });
  }
}
