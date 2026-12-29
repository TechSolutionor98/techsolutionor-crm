import { getDb } from '../lib/db';
import { getEnv } from '../lib/env';
import { hashPassword, normalizeEmail } from '../lib/security';

const DEVELOPMENT_DATABASE = 'techsolutionor_partnership_dev';

function argument(name: string) { const index = process.argv.indexOf(`--${name}`); return index >= 0 ? process.argv[index + 1] || '' : ''; }

async function main() {
  const email = normalizeEmail(argument('email')); const name = argument('name') || 'Partnership Super Admin'; const password = process.env.PARTNERSHIP_ADMIN_INITIAL_PASSWORD || '';
  if (!email || !email.includes('@')) throw new Error('Provide --email with a valid address.');
  if (process.env.PARTNERSHIP_DB_NAME !== DEVELOPMENT_DATABASE) throw new Error(`Provisioning is limited to the isolated ${DEVELOPMENT_DATABASE} database.`);
  if (!password) throw new Error('Set PARTNERSHIP_ADMIN_INITIAL_PASSWORD in the shell. No default password exists.');
  const env = getEnv();
  if (env.dbName !== DEVELOPMENT_DATABASE) throw new Error(`Provisioning is limited to the isolated ${DEVELOPMENT_DATABASE} database.`);
  const db = await getDb();
  if (db.databaseName !== DEVELOPMENT_DATABASE) throw new Error('Connected database does not match the isolated development database.');
  console.log(`Confirmed isolated development database: ${db.databaseName}.`);
  const existing = await db.collection('partnership_admin_users').findOne({ normalizedEmail: email });
  if (existing) throw new Error('An administrator with this email already exists.');
  const now = new Date(); const passwordHash = await hashPassword(password); const result = await db.collection('partnership_admin_users').insertOne({ name: name.slice(0, 120), email, normalizedEmail: email, role: 'super_admin', status: 'active', passwordHash, mfaRequired: true, createdAt: now, updatedAt: now });
  console.log(`Provisioned administrator ${result.insertedId.toString()} for ${email}. MFA remains required before production use.`);
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
