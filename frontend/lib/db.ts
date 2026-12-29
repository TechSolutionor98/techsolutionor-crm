import { MongoClient, type Db } from 'mongodb';
import { getEnv } from './env';

declare global {
  // eslint-disable-next-line no-var
  var __partnershipMongoClient: MongoClient | undefined;
  // eslint-disable-next-line no-var
  var __partnershipMongoDb: Db | undefined;
}

export async function getDb(): Promise<Db> {
  if (global.__partnershipMongoDb) return global.__partnershipMongoDb;
  const env = getEnv();
  const client = global.__partnershipMongoClient || new MongoClient(env.mongodbUri, {
    connectTimeoutMS: 5000,
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 15000,
    maxPoolSize: 10,
  });
  if (!global.__partnershipMongoClient) {
    await client.connect();
    global.__partnershipMongoClient = client;
  }
  const db = client.db(env.dbName);
  global.__partnershipMongoDb = db;
  await ensureIndexes(db);
  return db;
}

export async function ensureIndexes(db: Db) {
  await Promise.all([
    db.collection('partnership_admin_users').createIndex({ normalizedEmail: 1 }, { unique: true, name: 'partnership_admin_email_unique' }),
    db.collection('partnership_admin_sessions').createIndex({ tokenHash: 1 }, { unique: true, name: 'partnership_admin_session_token_unique' }),
    db.collection('partnership_admin_sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'partnership_admin_session_ttl' }),
    db.collection('partnership_audit_events').createIndex({ createdAt: -1, action: 1 }, { name: 'partnership_audit_recent' }),
    db.collection('partnership_audit_events').createIndex({ actorId: 1, createdAt: -1 }, { name: 'partnership_audit_actor_recent' }),
    db.collection('partnership_audit_events').createIndex({ target: 1, createdAt: -1 }, { name: 'partnership_audit_target_recent' }),
    db.collection('partner_applications').createIndex({ status: 1, createdAt: -1 }, { name: 'partnership_applications_status_date' }),
    db.collection('partner_applications').createIndex({ applicantType: 1, partnershipCategory: 1, status: 1, createdAt: -1 }, { name: 'partnership_applications_filters' }),
    db.collection('partner_applications').createIndex({ applicationReference: 1 }, { unique: true, sparse: true, name: 'partnership_application_reference_unique' }),
    db.collection('partner_applications').createIndex({ sourceSystem: 1, sourceApplicationId: 1 }, { unique: true, partialFilterExpression: { sourceSystem: 'techsolutionor-website' }, name: 'website_application_idempotency' }),
    db.collection('partnership_integration_nonces').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'partnership_integration_nonce_ttl' }),
    db.collection('partner_accounts').createIndex({ role: 1, status: 1, createdAt: -1 }, { name: 'partnership_accounts_role_status_date' }),
    db.collection('partner_accounts').createIndex({ normalizedEmail: 1 }, { unique: true, sparse: true, name: 'partnership_account_email_unique' }),
    db.collection('partner_accounts').createIndex({ accountReference: 1 }, { unique: true, sparse: true, name: 'partnership_account_reference_unique' }),
    db.collection('partner_accounts').createIndex({ applicationId: 1 }, { unique: true, sparse: true, name: 'partnership_account_application_unique' }),
    db.collection('partner_accounts').createIndex({ parentAgentId: 1, status: 1, createdAt: -1 }, { name: 'partnership_account_parent_status' }),
    db.collection('activation_invitations').createIndex({ tokenHash: 1 }, { unique: true, name: 'partnership_invitation_token_unique' }),
    db.collection('activation_invitations').createIndex({ accountId: 1, status: 1, expiresAt: 1 }, { name: 'partnership_invitation_account_status' }),
    db.collection('activation_invitations').createIndex({ accountId: 1 }, { unique: true, partialFilterExpression: { status: 'pending' }, name: 'partnership_invitation_one_pending' }),
    db.collection('partner_admin_notes').createIndex({ targetType: 1, targetId: 1, createdAt: -1 }, { name: 'partnership_admin_notes_target' }),
    db.collection('partner_sessions').createIndex({ accountId: 1, expiresAt: 1, revokedAt: 1 }, { name: 'partnership_partner_sessions_account' }),
  ]);
}
