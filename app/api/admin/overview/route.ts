import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { authorizeAdmin } from '@/lib/admin-api';
import { mapApplication } from '@/lib/partnership-domain/application-mapping';
import { PARTNERSHIP_CATEGORIES } from '@/lib/partnership-domain/categories';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { response } = await authorizeAdmin(request);
  if (response) return response;
  try {
    const db = await getDb();
    const apps = db.collection('partner_applications');
    const accounts = db.collection('partner_accounts');
    const [totalApplications, pendingApplications, approvedApplications, rejectedApplications, moreInformation, agents, subAgents, activeAccounts, pendingActivations, suspendedAccounts, rawRecent, recentActivity, categoryCounts, monthlyCounts] = await Promise.all([
      apps.countDocuments({}),
      apps.countDocuments({ $or: [{ status: { $exists: false } }, { status: null }, { status: { $in: ['pending_review', 'pending', 'Pending review', 'Pending Review', 'submitted'] } }] }),
      apps.countDocuments({ status: { $in: ['approved', 'Approved', 'accepted'] } }),
      apps.countDocuments({ status: { $in: ['rejected', 'Rejected', 'declined'] } }),
      apps.countDocuments({ status: { $in: ['more_information', 'information_requested', 'needs_information'] } }),
      accounts.countDocuments({ role: 'agent' }),
      accounts.countDocuments({ role: 'sub_agent' }),
      accounts.countDocuments({ status: 'active' }),
      accounts.countDocuments({ status: 'pending_activation' }),
      accounts.countDocuments({ status: 'suspended' }),
      apps.find({}).sort({ createdAt: -1 }).limit(6).toArray(),
      db.collection('partnership_audit_events').find({}).sort({ createdAt: -1 }).limit(6).toArray(),
      apps.aggregate([{ $group: { _id: { $ifNull: ['$partnershipCategory', { $ifNull: ['$partnershipType', '$category'] }] }, count: { $sum: 1 } } }]).toArray(),
      apps.aggregate([{ $match: { createdAt: { $gte: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000) } } }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray(),
    ]);
    const byCategory = new Map(categoryCounts.map((item) => [String(item._id), Number(item.count)]));
    const statusDistribution = [
      { key: 'pending_review', label: 'Pending', value: pendingApplications },
      { key: 'approved', label: 'Approved', value: approvedApplications },
      { key: 'rejected', label: 'Rejected', value: rejectedApplications },
      { key: 'more_information', label: 'More information', value: moreInformation },
    ];
    return NextResponse.json({
      metrics: { totalApplications, pendingApplications, approvedApplications, rejectedApplications, agents, subAgents, activeAccounts, pendingActivations, suspendedAccounts },
      recentApplications: rawRecent.map(mapApplication),
      recentActivity: recentActivity.map((event) => ({ id: String(event._id), action: String(event.action || 'activity'), target: String(event.target || ''), createdAt: event.createdAt instanceof Date ? event.createdAt.toISOString() : null })),
      statusDistribution,
      categoryDistribution: PARTNERSHIP_CATEGORIES.map((category) => ({ key: category.id, label: category.title, value: byCategory.get(category.id) || byCategory.get(category.title) || byCategory.get(category.model) || 0 })),
      monthlyApplications: monthlyCounts.map((item) => ({ month: String(item._id), value: Number(item.count) })),
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({ error: 'Dashboard data is temporarily unavailable.' }, { status: 503 });
  }
}
