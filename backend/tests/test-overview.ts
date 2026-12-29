import { MockDb } from './tests/mock-db.js';
import { getDashboardOverview } from './src/services/admin-dashboard-service.js';

const db = new MockDb();
db.collection('partner_applications').docs.push({ _id: 'a1', status: 'pending_review', applicantType: 'individual', partnershipCategory: 'agency-referral', createdAt: new Date('2026-01-15'), updatedAt: new Date('2026-01-15') });
db.collection('partner_accounts').docs.push({ _id: 'ag1', role: 'agent', status: 'active' });
try {
  const result = await getDashboardOverview(db as any);
  console.log('SUCCESS:', JSON.stringify(result.metrics));
} catch (e) {
  console.error('ERROR:', e instanceof Error ? e.message : e);
  console.error(e instanceof Error ? e.stack : '');
}