import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { authorizeAdmin, pagination } from '@/lib/admin-api';
import { audit } from '@/lib/audit';
import { escapeRegex, mapApplication } from '@/lib/partnership-domain/application-mapping';
import { APPLICANT_TYPES, PARTNERSHIP_CATEGORIES } from '@/lib/partnership-domain/categories';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { response } = await authorizeAdmin(request);
  if (response) return response;
  const params = request.nextUrl.searchParams;
  const { page, limit, skip } = pagination(request.nextUrl);
  const search = (params.get('q') || '').trim().slice(0, 120);
  const query: Record<string, unknown> = {};
  const status = params.get('status');
  const category = params.get('category');
  const type = params.get('type');
  if (status === 'pending_review') query.$or = [{ status: { $exists: false } }, { status: null }, { status: { $in: ['pending_review', 'pending', 'Pending review', 'Pending Review', 'submitted'] } }];
  else if (['approved', 'rejected', 'more_information'].includes(status || '')) query.status = { $in: status === 'approved' ? ['approved', 'Approved', 'accepted'] : status === 'rejected' ? ['rejected', 'Rejected', 'declined'] : ['more_information', 'information_requested', 'needs_information'] };
  if (category && PARTNERSHIP_CATEGORIES.some((item) => item.id === category)) query.partnershipCategory = { $in: [category, ...PARTNERSHIP_CATEGORIES.filter((item) => item.id === category).flatMap((item) => [item.title, item.model])] };
  if (type && APPLICANT_TYPES.includes(type as typeof APPLICANT_TYPES[number])) query.applicantType = type;
  const from = params.get('from'); const to = params.get('to');
  if (from || to) query.createdAt = { ...(from ? { $gte: new Date(`${from}T00:00:00.000Z`) } : {}), ...(to ? { $lte: new Date(`${to}T23:59:59.999Z`) } : {}) };
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    const searchFilter = { $or: ['applicantName', 'fullName', 'name', 'companyName', 'businessName', 'email', 'contact.email', 'applicationReference', 'reference'].map((field) => ({ [field]: regex })) };
    query.$and = query.$or ? [{ $or: query.$or as unknown[] }, searchFilter] : [searchFilter];
    delete query.$or;
  }
  const sortField = ['createdAt', 'updatedAt', 'status'].includes(params.get('sort') || '') ? params.get('sort')! : 'createdAt';
  const direction = params.get('direction') === 'asc' ? 1 : -1;
  try {
    const collection = (await getDb()).collection('partner_applications');
    const [total, docs] = await Promise.all([collection.countDocuments(query), collection.find(query).sort({ [sortField]: direction, _id: -1 }).skip(skip).limit(limit).toArray()]);
    return NextResponse.json({ items: docs.map(mapApplication), page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'Applications could not be loaded.' }, { status: 503 }); }
}
