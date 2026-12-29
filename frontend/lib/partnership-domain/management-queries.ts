import type { Db } from 'mongodb';
import { ACCOUNT_STATUSES } from './account-policy';

export async function getPartnershipCounts(db: Db) {
  const [applications, agents, subAgents, pendingApplications, activeAccounts] = await Promise.all([
    db.collection('partner_applications').countDocuments({}),
    db.collection('partner_accounts').countDocuments({ role: 'agent' }),
    db.collection('partner_accounts').countDocuments({ role: 'sub_agent' }),
    db.collection('partner_applications').countDocuments({ status: { $in: [null, 'Pending review'] } }),
    db.collection('partner_accounts').countDocuments({ status: 'active' }),
  ]);
  return { applications, agents, subAgents, pendingApplications, activeAccounts, supportedStatuses: [...ACCOUNT_STATUSES] };
}