import crypto from 'node:crypto';
import { loadEnvConfig } from '@next/env';
import { MongoClient } from 'mongodb';

loadEnvConfig(process.cwd());
const DB_NAME = 'techsolutionor_partnership_dev';
const demoKey = 'phase04b-demo-v1';
const mode = process.argv[2] || 'seed';

async function main() {
  if (process.env.PARTNERSHIP_DB_NAME !== DB_NAME) throw new Error(`Demo data is limited to ${DB_NAME}.`);
  const client = new MongoClient(process.env.MONGODB_URI!, { serverSelectionTimeoutMS: 8000 });
  await client.connect(); const db = client.db(DB_NAME);
  try {
    if (mode === 'cleanup') {
      const collections = ['partner_applications', 'partner_accounts', 'activation_invitations', 'partnership_audit_events', 'partner_admin_notes'];
      const removed = await Promise.all(collections.map(async (name) => (await db.collection(name).deleteMany({ demoKey })).deletedCount));
      console.log(`Removed ${removed.reduce((sum, count) => sum + count, 0)} Phase 04.B demo records from the isolated development database.`);
      return;
    }
    if (mode !== 'seed') throw new Error('Use seed or cleanup.');
    await Promise.all(['partner_applications', 'partner_accounts', 'activation_invitations', 'partnership_audit_events', 'partner_admin_notes'].map((name) => db.collection(name).deleteMany({ demoKey })));
    const now = new Date();
    const applications = [
      { applicationReference: 'DEMO-APP-IND-001', applicantName: 'Amina Rahman', firstName: 'Amina', lastName: 'Rahman', email: 'amina.demo@example.invalid', applicantType: 'individual', partnershipCategory: 'agents-and-companies', status: 'pending_review', createdAt: new Date(now.getTime() - 2 * 86400000), country: 'Pakistan', businessDescription: 'Synthetic individual referral partner for development review.', demoKey },
      { applicationReference: 'DEMO-APP-CMP-002', applicantName: 'Northstar Systems', companyName: 'Northstar Systems', email: 'northstar.demo@example.invalid', applicantType: 'company', partnershipCategory: 'product-api-integration', status: 'approved', createdAt: new Date(now.getTime() - 6 * 86400000), country: 'United States', businessDescription: 'Synthetic cloud integration company.', demoKey },
      { applicationReference: 'DEMO-APP-WL-003', applicantName: 'Brightline Studio', companyName: 'Brightline Studio', email: 'brightline.demo@example.invalid', applicantType: 'company', partnershipCategory: 'agency-partnerships', status: 'rejected', rejectionReason: 'Synthetic record for rejected-state testing.', createdAt: new Date(now.getTime() - 12 * 86400000), country: 'United Kingdom', demoKey },
      { applicationReference: 'DEMO-APP-RR-004', applicantName: 'Diego Martins', firstName: 'Diego', lastName: 'Martins', email: 'diego.demo@example.invalid', applicantType: 'individual', partnershipCategory: 'software-builders', status: 'more_information', createdAt: new Date(now.getTime() - 15 * 86400000), country: 'Brazil', businessDescription: 'Synthetic reseller application awaiting information.', demoKey },
    ];
    const insertedApps = await db.collection('partner_applications').insertMany(applications);
    const agentId = new (await import('mongodb')).ObjectId(); const subAgentId = new (await import('mongodb')).ObjectId();
    const accounts = [
      { _id: agentId, accountReference: 'DEMO-AGENT-001', name: 'Summit Partners', email: 'summit.agent@example.invalid', normalizedEmail: 'summit.agent@example.invalid', applicantType: 'company', partnershipCategory: 'agents-and-companies', role: 'agent', status: 'active', createdAt: new Date(now.getTime() - 20 * 86400000), updatedAt: now, demoKey },
      { _id: subAgentId, accountReference: 'DEMO-SUB-001', name: 'Maya Chen', email: 'maya.sub@example.invalid', normalizedEmail: 'maya.sub@example.invalid', applicantType: 'individual', partnershipCategory: 'software-builders', role: 'sub_agent', parentAgentId: agentId, status: 'pending_activation', createdAt: new Date(now.getTime() - 4 * 86400000), updatedAt: now, demoKey },
      { accountReference: 'DEMO-AGENT-002', name: 'Harbor Commerce', email: 'harbor.agent@example.invalid', normalizedEmail: 'harbor.agent@example.invalid', applicantType: 'company', partnershipCategory: 'agency-partnerships', role: 'agent', status: 'suspended', createdAt: new Date(now.getTime() - 30 * 86400000), updatedAt: now, demoKey },
    ];
    const insertedAccounts = await db.collection('partner_accounts').insertMany(accounts);
    await db.collection('activation_invitations').insertOne({ accountId: subAgentId, tokenHash: crypto.createHash('sha256').update('demo-only-token').digest('hex'), status: 'pending', deliveryStatus: 'mock_not_sent', createdAt: now, expiresAt: new Date(now.getTime() + 3 * 86400000), demoKey });
    await db.collection('partnership_audit_events').insertMany([
      { action: 'demo_application_seeded', actorId: null, target: `application:${insertedApps.insertedIds[0].toString()}`, details: { demoKey }, createdAt: now, demoKey },
      { action: 'demo_account_seeded', actorId: null, target: `account:${agentId.toString()}`, details: { demoKey }, createdAt: now, demoKey },
      { action: 'demo_invitation_seeded', actorId: null, target: 'invitation:demo', details: { demoKey }, createdAt: now, demoKey },
    ]);
    console.log(`Seeded ${applications.length} synthetic applications, ${insertedAccounts.insertedCount} synthetic accounts, and one mock invitation in ${DB_NAME}.`);
  } finally { await client.close(); }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
