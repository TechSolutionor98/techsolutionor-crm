import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { authorizeAdmin, pagination } from '@/lib/admin-api';
import { escapeRegex } from '@/lib/partnership-domain/application-mapping';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { response } = await authorizeAdmin(request);
  if (response) return response;
  const { page, limit, skip } = pagination(request.nextUrl);
  const search = request.nextUrl.searchParams.get('q')?.trim().slice(0, 100) || '';
  const accounts = (await getDb()).collection('partner_accounts');
  const match: Record<string, unknown> = { role: 'agent' };
  let childParentIds: unknown[] = [];
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    const matchedChildren = await accounts.find({ role: 'sub_agent', $or: [{ name: regex }, { email: regex }, { accountReference: regex }] }, { projection: { parentAgentId: 1 } }).limit(500).toArray();
    childParentIds = matchedChildren.map((item) => item.parentAgentId).filter(Boolean);
    match.$or = [{ name: regex }, { email: regex }, { accountReference: regex }, { _id: { $in: childParentIds } }];
  }
  const [total, agents] = await Promise.all([accounts.countDocuments(match), accounts.find(match).sort({ name: 1 }).skip(skip).limit(limit).toArray()]);
  const ids = agents.map((agent) => agent._id);
  const children = ids.length ? await accounts.find({ role: 'sub_agent', parentAgentId: { $in: ids } }).sort({ name: 1 }).toArray() : [];
  const byParent = new Map<string, typeof children>();
  for (const child of children) {
    const key = child.parentAgentId?.toString();
    if (key) byParent.set(key, [...(byParent.get(key) || []), child]);
  }
  return NextResponse.json({ items: agents.map((agent) => ({ id: agent._id.toString(), reference: agent.accountReference, name: agent.name, email: agent.email, status: agent.status, applicantType: agent.applicantType, partnershipCategory: agent.partnershipCategory, createdAt: agent.createdAt, subAgentCount: byParent.get(agent._id.toString())?.length || 0, subAgents: (byParent.get(agent._id.toString()) || []).map((child) => ({ id: child._id.toString(), reference: child.accountReference, name: child.name, email: child.email, status: child.status, createdAt: child.createdAt })) })), page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) }, { headers: { 'Cache-Control': 'private, no-store' } });
}
