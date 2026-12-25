import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { authorizeAdmin, pagination, parseObjectId, readJson } from '@/lib/admin-api';
import { audit } from '@/lib/audit';
import { checkRateLimit } from '@/lib/rate-limit';

const INVITATION_TTL_MS = 72 * 60 * 60 * 1000;

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { response } = await authorizeAdmin(request);
  if (response) return response;
  const { page, limit, skip } = pagination(request.nextUrl);
  const status = request.nextUrl.searchParams.get('status');
  const query: Record<string, unknown> = status && ['pending', 'activated', 'revoked', 'expired'].includes(status) ? { status } : {};
  try {
    const collection = (await getDb()).collection('activation_invitations');
    const [total, docs] = await Promise.all([collection.countDocuments(query), collection.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray()]);
    const accountIds = docs.map((item) => item.accountId).filter(Boolean);
    const accounts = accountIds.length ? await (await getDb()).collection('partner_accounts').find({ _id: { $in: accountIds } }, { projection: { name: 1, email: 1, accountReference: 1, status: 1 } }).toArray() : [];
    const map = new Map(accounts.map((account) => [account._id.toString(), account]));
    const items = docs.map(({ tokenHash: _tokenHash, ...item }) => ({ ...item, id: item._id.toString(), account: map.get(item.accountId?.toString()) || null }));
    return NextResponse.json({ items, page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'Invitations could not be loaded.' }, { status: 503 }); }
}

export async function POST(request: NextRequest) {
  const { admin, response } = await authorizeAdmin(request, true);
  if (response || !admin) return response!;
  const body = await readJson(request);
  const accountIdText = typeof body?.accountId === 'string' ? body.accountId : '';
  const accountId = parseObjectId(accountIdText);
  if (!accountId) return NextResponse.json({ error: 'Choose a valid partner account.' }, { status: 400 });
  const rate = checkRateLimit(`admin-invitation:${admin.id}:${accountIdText}`, 4, 60 * 60 * 1000);
  if (!rate.allowed) return NextResponse.json({ error: 'Invitation actions are temporarily rate limited.' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfter) } });
  const db = await getDb();
  const account = await db.collection('partner_accounts').findOne({ _id: accountId });
  if (!account) return NextResponse.json({ error: 'Partner account not found.' }, { status: 404 });
  if (account.status !== 'pending_activation') return NextResponse.json({ error: 'Invitations can only be initiated for accounts awaiting activation.' }, { status: 409 });
  const now = new Date();
  const invitations = db.collection('activation_invitations');
  await invitations.updateMany({ accountId, status: 'pending', expiresAt: { $lte: now } }, { $set: { status: 'expired', expiredAt: now, updatedAt: now } });
  const current = await invitations.findOne({ accountId, status: 'pending', expiresAt: { $gt: now } });
  const rawToken = crypto.randomBytes(32).toString('hex');
  const doc = { accountId, tokenHash: crypto.createHash('sha256').update(rawToken).digest('hex'), status: 'pending', deliveryStatus: 'not_sent_development_transport', createdAt: now, expiresAt: new Date(now.getTime() + INVITATION_TTL_MS), createdBy: admin.id, updatedAt: now, demoRecord: false };
  try {
    if (current) await invitations.updateOne({ _id: current._id, status: 'pending' }, { $set: { status: 'revoked', revokedAt: now, updatedAt: now } });
    const inserted = await invitations.insertOne(doc);
    await audit(request, current ? 'activation_invitation_resent' : 'activation_invitation_initiated', admin.id, `invitation:${inserted.insertedId}`, { accountId: accountIdText, deliveryStatus: doc.deliveryStatus, previousInvitationRevoked: Boolean(current) });
    return NextResponse.json({ item: { id: inserted.insertedId.toString(), accountId: accountIdText, status: 'pending', deliveryStatus: doc.deliveryStatus, createdAt: now, expiresAt: doc.expiresAt }, notice: 'Invitation recorded in development mode. No email was sent and no activation link was exposed.' }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) return NextResponse.json({ error: 'An invitation was just created for this account. Refresh before trying again.' }, { status: 409 });
    return NextResponse.json({ error: 'Invitation could not be recorded.' }, { status: 503 });
  }
}
