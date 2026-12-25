const { loadEnvConfig } = require('@next/env');
const { MongoClient } = require('mongodb');
loadEnvConfig(process.cwd());
(async () => {
  const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  const db = client.db(process.env.PARTNERSHIP_DB_NAME);
  const apps = await db.collection('partner_applications').find({}).limit(10).toArray();
  console.log('applications:', apps.length);
  apps.forEach(a => console.log(a._id.toString(), a.applicationReference, a.status, a.applicantType, a.partnershipCategory, a.email));
  const accounts = await db.collection('partner_accounts').find({}).limit(10).toArray();
  console.log('accounts:', accounts.length);
  accounts.forEach(a => console.log(a._id.toString(), a.accountReference, a.status, a.role, a.email));
  const invitations = await db.collection('activation_invitations').find({}).limit(10).toArray();
  console.log('invitations:', invitations.length);
  await client.close();
})().catch(e => { console.error(e.message); process.exit(1); });
