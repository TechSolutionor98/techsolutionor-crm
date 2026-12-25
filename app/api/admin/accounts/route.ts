import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { authorizeAdmin, pagination, parseObjectId, readJson } from '@/lib/admin-api';
import { audit } from '@/lib/audit';
import { isApplicantType, isPartnershipCategory } from '@/lib/partnership-domain/categories';
import { ACCOUNT_ROLES } from '@/lib/partnership-domain/account-policy';
import { mapApplication, normalizeApplicationStatus, escapeRegex } from '@/lib/partnership-domain/application-mapping';
import { normalizeEmail } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { response } = await authorizeAdmin(request);
  if (response) return response;
  const { page, limit, skip } = pagination(request.nextUrl);
  const params = request.nextUrl.searchParams;
  const query: Record<string, unknown> = {};
  const role = params.get('role'); const status = params.get('status');
  if (role && ACCOUNT_ROLES.includes(role as typeof ACCOUNT_ROLES[number])) query.role = role;
  if (status && ['pending_activation', 'active', 'suspended', 'disabled'].includes(status)) query.status = status;
  if (params.get('q')) {
    const regex = new RegExp(escapeRegex(params.get('q')!.trim().slice(0, 120)), 'i');
    query.$or = [{ name: regex }, { email: regex }, { accountReference: regex }, { companyName: regex }];
  }
  try {
    const collection = (await getDb()).collection('partner_accounts');
    const [total, docs] = await Promise.all([collection.countDocuments(query), collection.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray()]);
    const parentIds = [...new Set(docs.map((item) => item.parentAgentId).filter((value) => value && value.toString).map((value) => value.toString()))].map((value) => parseObjectId(value)).filter((value): value is import('mongodb').ObjectId => value !== null);
    const parents = parentIds.length ? await collection.find({ _id: { $in: parentIds } }, { projection: { name: 1, accountReference: 1 } }).toArray() : [];
    const parentMap = new Map(parents.map((parent) => [parent._id.toString(), { id: parent._id.toString(), name: parent.name, reference: parent.accountReference }]));
    const applicationIds = docs.map((item) => item.applicationId).filter(Boolean);
    const applications = applicationIds.length ? await (await getDb()).collection('partner_applications').find({ _id: { $in: applicationIds } }, { projection: { applicationReference: 1, reference: 1 } }).toArray() : [];
    const appMap = new Map(applications.map((app) => [app._id.toString(), app.applicationReference || app.reference || app._id.toString().slice(-8).toUpperCase()]));
    return NextResponse.json({ items: docs.map((item) => ({ ...item, id: item._id.toString(), parentAgent: item.parentAgentId ? parentMap.get(item.parentAgentId.toString()) || null : null, applicationReference: item.applicationId ? appMap.get(item.applicationId.toString()) || '' : '' })), page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'Partner accounts could not be loaded.' }, { status: 503 }); }
}

export async function POST(request: NextRequest) {
  const { admin, response } = await authorizeAdmin(request, true);
  if (response || !admin) return response!;
  const body = await readJson(request);
  const applicationId = typeof body?.applicationId === 'string' && body.applicationId ? parseObjectId(body.applicationId) : null;
  const email = typeof body?.email === 'string' ? normalizeEmail(body.email) : '';
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 160) : '';
  const applicantType = typeof body?.applicantType === 'string' ? body.applicantType : '';
  const category = typeof body?.partnershipCategory === 'string' ? body.partnershipCategory : '';
  const role = typeof body?.role === 'string' ? body.role : '';
  const parentIdText = typeof body?.parentAgentId === 'string' ? body.parentAgentId : '';
  const parentAgentId = parentIdText ? parseObjectId(parentIdText) : null;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: 'Enter a valid account email.' }, { status: 400 });
  if (!name) return NextResponse.json({ error: 'Enter the account holder name.' }, { status: 400 });
  if (!isApplicantType(applicantType)) return NextResponse.json({ error: 'Choose Individual or Company as the applicant type.' }, { status: 400 });
  if (!isPartnershipCategory(category)) return NextResponse.json({ error: 'Choose a supported partnership category.' }, { status: 400 });
  if (!ACCOUNT_ROLES.includes(role as typeof ACCOUNT_ROLES[number])) return NextResponse.json({ error: 'Choose Agent or Sub-Agent as the account role.' }, { status: 400 });
  if (role === 'sub_agent' && !parentAgentId) return NextResponse.json({ error: 'Choose a valid parent Agent for this Sub-Agent.' }, { status: 400 });
  if (role === 'agent' && parentIdText) return NextResponse.json({ error: 'Agent accounts cannot be assigned a parent.' }, { status: 400 });
  try {
    const db = await getDb(); const accounts = db.collection('partner_accounts');
    let application: ReturnType<typeof mapApplication> | null = null;
    if (typeof body?.applicationId === 'string' && !applicationId) return NextResponse.json({ error: 'Application reference is invalid.' }, { status: 400 });
    if (applicationId) {
      const source = await db.collection('partner_applications').findOne({ _id: applicationId });
      if (!source) return NextResponse.json({ error: 'Application not found.' }, { status: 404 });
      if (normalizeApplicationStatus(source.status) !== 'approved') return NextResponse.json({ error: 'Only an approved application can be linked to a CRM account.' }, { status: 409 });
      application = mapApplication(source);
      if (application.email && normalizeEmail(application.email) !== email) return NextResponse.json({ error: 'Confirm the account email to match the approved application or review the change before continuing.' }, { status: 409 });
      if (await accounts.findOne({ applicationId })) return NextResponse.json({ error: 'A CRM account has already been created for this application.' }, { status: 409 });
    }
    if (await accounts.findOne({ normalizedEmail: email })) return NextResponse.json({ error: 'An account already exists for this email.' }, { status: 409 });
    if (role === 'sub_agent') {
      const parent = await accounts.findOne({ _id: parentAgentId!, role: 'agent', status: 'active' });
      if (!parent) return NextResponse.json({ error: 'The selected parent must be an active Agent.' }, { status: 400 });
    }
    const now = new Date();
    const account = { accountReference: `TS-${crypto.randomBytes(5).toString('hex').toUpperCase()}`, name, email, normalizedEmail: email, applicantType, partnershipCategory: category, role, status: 'pending_activation', ...(applicationId ? { applicationId } : {}), ...(parentAgentId ? { parentAgentId } : {}), companyName: application?.companyName || '', createdAt: now, updatedAt: now, createdBy: admin.id, statusHistory: [{ from: null, to: 'pending_activation', actorId: admin.id, createdAt: now }], demoRecord: false };
    const inserted = await accounts.insertOne(account);
    await audit(request, 'partner_account_created', admin.id, `account:${inserted.insertedId}`, { role, applicantType, category, applicationId: applicationId?.toString() || null });
    return NextResponse.json({ item: { ...account, id: inserted.insertedId.toString() }, invitationCreated: false }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) return NextResponse.json({ error: 'An account with this email, application, or reference already exists.' }, { status: 409 });
    return NextResponse.json({ error: 'Account creation failed. Check the information and try again.' }, { status: 503 });
  }
}
