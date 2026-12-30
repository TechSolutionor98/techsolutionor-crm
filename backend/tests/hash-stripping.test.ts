import { describe, expect, it } from 'vitest';
import { ObjectId } from 'mongodb';
import {
  stripSensitiveFields,
  listPartnerAccounts,
  getAccountDetail,
  updatePartnerAccount,
} from '../src/services/account-management-service.js';
import { ensureIndexes } from '../src/config/indexes.js';
import { MockDb } from './mock-db.js';

const AGENT_ID = '222222222222222222222222';
const ADMIN_ID = '111111111111111111111111';

function seededDb() {
  const db = new MockDb();
  db.collection('partnership_admin_users').docs.push({
    _id: ADMIN_ID, name: 'Super Admin', email: 'super@example.com',
    normalizedEmail: 'super@example.com', role: 'super_admin', status: 'active',
    passwordHash: 'scrypt$admin-secret-hash',
  });
  db.collection('partner_accounts').docs.push({
    _id: AGENT_ID, name: 'Agent One', email: 'agent@example.com',
    normalizedEmail: 'agent@example.com', role: 'agent', status: 'active',
    passwordHash: 'scrypt$agent-secret-hash',
    permissionOverrides: { accounts: ['delete'] },
    tokenHash: 'deadbeef'.repeat(8),
    accountReference: 'TS-AG-001', createdAt: new Date(), updatedAt: new Date(),
  });
  return db;
}

describe('hash stripping (mock DB)', () => {
  it('stripSensitiveFields removes sensitive keys recursively, keeps Dates/ObjectIds', () => {
    const when = new Date();
    const oid = new ObjectId(AGENT_ID);
    const out = stripSensitiveFields({
      name: 'Agent', passwordHash: 'x', when, oid,
      nested: { tokenHash: 'y', permissionOverrides: { a: 1 }, keep: 1 },
      list: [{ passwordHash: 'z', keep: 2 }],
    }) as Record<string, any>;
    expect(out.passwordHash).toBeUndefined();
    expect(out.nested.tokenHash).toBeUndefined();
    expect(out.nested.permissionOverrides).toBeUndefined();
    expect(out.nested.keep).toBe(1);
    expect(out.list[0].passwordHash).toBeUndefined();
    expect(out.list[0].keep).toBe(2);
    expect(out.when).toBe(when);
    expect(out.oid).toBe(oid);
  });

  it('list and detail never return passwordHash/permissionOverrides/tokenHash', async () => {
    const db = seededDb();
    const list = await listPartnerAccounts(db as never, {});
    expect(list.items).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain('secret-hash');
    expect(JSON.stringify(list)).not.toContain('permissionOverrides');
    expect(JSON.stringify(list)).not.toContain('tokenHash');

    const detail = await getAccountDetail(db as never, AGENT_ID);
    expect(detail?.item.email).toBe('agent@example.com');
    expect(JSON.stringify(detail)).not.toContain('secret-hash');
    expect(JSON.stringify(detail)).not.toContain('permissionOverrides');
  });

  it('email change to an admin email is rejected cross-collection and keeps sessions', async () => {
    const db = seededDb();
    db.collection('partner_sessions').docs.push({ _id: 's1', accountId: AGENT_ID, tokenHash: 't' });
    await expect(
      updatePartnerAccount(db as never, AGENT_ID, { email: 'super@example.com' }, ADMIN_ID),
    ).rejects.toMatchObject({ status: 409, code: 'DUPLICATE' });
    expect(db.collection('partner_accounts').docs[0].email).toBe('agent@example.com');
    expect(db.collection('partner_sessions').docs[0].revokedAt).toBeUndefined();
  });

  it('email change succeeds, strips hashes from the return and revokes sessions', async () => {
    const db = seededDb();
    db.collection('partner_sessions').docs.push({ _id: 's1', accountId: AGENT_ID, tokenHash: 't' });
    const result = await updatePartnerAccount(
      db as never, AGENT_ID, { email: 'agent.new@example.com' }, ADMIN_ID,
    );
    expect((result.item as Record<string, unknown>).email).toBe('agent.new@example.com');
    expect(JSON.stringify(result.item)).not.toContain('secret-hash');
    expect(JSON.stringify(result.item)).not.toContain('permissionOverrides');
    const session = db.collection('partner_sessions').docs[0];
    expect(session.revokedAt).toBeInstanceOf(Date);
    expect(session.revokedReason).toBe('email_changed');
  });
});

describe('ensureIndexes fault tolerance', () => {
  it('logs and continues when a unique index fails on duplicate data', async () => {
    const warnings: string[] = [];
    const fakeDb = {
      collection(name: string) {
        return {
          async createIndex(_keys: unknown, options: { name?: string }) {
            if (name === 'partner_accounts' && options.name === 'partnership_account_email_unique') {
              throw new Error('E11000 duplicate key error');
            }
            return options.name;
          },
        };
      },
    };
    const summary = await ensureIndexes(fakeDb as never, (m) => warnings.push(m));
    expect(summary.failed).toContain('partner_accounts.partnership_account_email_unique');
    expect(summary.created.length).toBeGreaterThan(20);
    expect(warnings.some((w) => w.includes('partnership_account_email_unique'))).toBe(true);
  });
});
