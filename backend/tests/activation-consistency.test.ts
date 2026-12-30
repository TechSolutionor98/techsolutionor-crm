import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { ObjectId } from 'mongodb';
import { createApp } from '../src/app.js';
import { setDatabaseOverride } from '../src/config/database.js';
import { MockDb } from './mock-db.js';
import './setup.js';
import { resetAuthRateLimit } from '../src/middlewares/rate-limit.js';
import { resetInvitationRateLimits } from '../src/services/invitation-service.js';

const sendActivationEmail = vi.fn(async () => 'sent' as const);
vi.mock('../src/services/mail-service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/mail-service.js')>();
  return { ...actual, sendActivationEmail: (...args: Parameters<typeof actual.sendActivationEmail>) => sendActivationEmail(...args) };
});

const scryptAsync = promisify(scrypt) as (password: string, salt: string, keylen: number, options: Record<string, number>) => Promise<Buffer>;
async function hash(password: string): Promise<string> {
  const salt = 'a'.repeat(32);
  const buf = await scryptAsync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 });
  return `scrypt$N=16384,r=8,p=1$${salt}$${buf.toString('hex')}`;
}

let app: ReturnType<typeof createApp>;
const db = new MockDb();
const ADMIN_ID = new ObjectId('111111111111111111111111');
const ACCOUNT_ID = new ObjectId('666666666666666666666666');

beforeAll(async () => {
  app = createApp();
  db.collection('partnership_admin_users').docs.push({ _id: ADMIN_ID, name: 'Super Admin', email: 'super@example.com', normalizedEmail: 'super@example.com', role: 'super_admin', status: 'active', passwordHash: await hash('ValidPass123') });
  setDatabaseOverride(db as unknown as any);
});

beforeEach(async () => {
  sendActivationEmail.mockReset();
  sendActivationEmail.mockResolvedValue('sent');
  resetAuthRateLimit();
  resetInvitationRateLimits();
  db.collection('partnership_admin_sessions').docs.length = 0;
  db.collection('partner_sessions').docs.length = 0;
  db.collection('partnership_audit_events').docs.length = 0;
  db.collection('activation_invitations').docs.length = 0;
  db.collection('partner_accounts').docs = [{ _id: ACCOUNT_ID, name: 'QA Agent', email: 'qa.agent@example.test', normalizedEmail: 'qa.agent@example.test', role: 'agent', status: 'pending_activation', accountReference: 'TS-TEST-001', applicantType: 'individual', partnershipCategory: 'agency-referral' }];
});

async function adminCookie() {
  const res = await request(app).post('/api/auth/login').send({ email: 'super@example.com', password: 'ValidPass123' });
  expect(res.status).toBe(200);
  return res.headers['set-cookie'][0].split(';')[0];
}

async function issueToken() {
  const cookie = await adminCookie();
  const res = await request(app).post('/api/admin/invitations').set('Cookie', cookie).send({ accountId: ACCOUNT_ID.toString() });
  expect(res.status).toBe(201);
  expect(sendActivationEmail).toHaveBeenCalledTimes(1);
  const url = sendActivationEmail.mock.calls[0][1] as string;
  return { token: new URL(url).searchParams.get('token')!, item: res.body.data.item };
}

describe('Activation consistency regression (ObjectId fixtures)', () => {
  it('activates account, persists password, and enables Agent login', async () => {
    const { token } = await issueToken();
    const res = await request(app).post('/api/auth/activate').send({ token, password: 'AgentPass12345' });
    expect(res.status).toBe(200);
    const account = db.collection('partner_accounts').docs[0];
    expect(account.status).toBe('active');
    expect(account.passwordHash).toMatch(/^scrypt\$/);
    expect(db.collection('activation_invitations').docs[0].status).toBe('used');
    const login = await request(app).post('/api/auth/login').send({ email: 'qa.agent@example.test', password: 'AgentPass12345' });
    expect(login.status).toBe(200);
  });

  it('rolls back token claim when account update fails', async () => {
    const { token } = await issueToken();
    // Simulate a concurrent activation by flipping status before activation.
    db.collection('partner_accounts').docs[0].status = 'active';
    db.collection('partner_accounts').docs[0].passwordHash = 'existing';
    const res = await request(app).post('/api/auth/activate').send({ token, password: 'AgentPass12345' });
    expect(res.status).toBe(403);
    expect(db.collection('activation_invitations').docs[0].status).toBe('pending');
  });

  it('rejects replay and concurrent activation attempts', async () => {
    const { token } = await issueToken();
    const first = await request(app).post('/api/auth/activate').send({ token, password: 'AgentPass12345' });
    expect(first.status).toBe(200);
    const second = await request(app).post('/api/auth/activate').send({ token, password: 'AgentPass67890' });
    expect(second.status).toBe(400);
    const [a, b] = await Promise.all([
      request(app).post('/api/auth/activate').send({ token, password: 'AgentPass12345' }),
      request(app).post('/api/auth/activate').send({ token, password: 'AgentPass12345' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([400, 400]);
  });

  it('reissues invitation after rollback for the same pending_activation account', async () => {
    const { token } = await issueToken();
    db.collection('partner_accounts').docs[0].status = 'suspended';
    const blocked = await request(app).post('/api/auth/activate').send({ token, password: 'AgentPass12345' });
    expect(blocked.status).toBe(403);
    expect(db.collection('activation_invitations').docs[0].status).toBe('pending');
    db.collection('partner_accounts').docs[0].status = 'pending_activation';
    const retry = await request(app).post('/api/auth/activate').send({ token, password: 'AgentPass12345' });
    expect(retry.status).toBe(200);
    expect(db.collection('partner_accounts').docs[0].status).toBe('active');
  });
});