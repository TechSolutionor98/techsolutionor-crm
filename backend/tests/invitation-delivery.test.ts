import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { scrypt } from 'node:crypto';
import { promisify } from 'node:util';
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
const ADMIN_ID = '111111111111111111111111';
const ACCOUNT_ID = '555555555555555555555555';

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
  db.collection('partner_accounts').docs = [{ _id: ACCOUNT_ID, name: 'Delivery Agent', email: 'delivery.agent@example.com', normalizedEmail: 'delivery.agent@example.com', role: 'agent', status: 'pending_activation', accountReference: 'TS-AG-TEST', applicantType: 'individual', partnershipCategory: 'agency-referral' }];
});

async function adminCookie() {
  const res = await request(app).post('/api/auth/login').send({ email: 'super@example.com', password: 'ValidPass123' });
  expect(res.status).toBe(200);
  return res.headers['set-cookie'][0].split(';')[0];
}

describe('CRM activation invitation SMTP delivery (mock DB)', () => {
  it('persists sent only when SMTP accepts and never exposes the raw token', async () => {
    const cookie = await adminCookie();
    const res = await request(app).post('/api/admin/invitations').set('Cookie', cookie).send({ accountId: ACCOUNT_ID });
    expect(res.status).toBe(201);
    expect(res.body.data.item.deliveryStatus).toBe('sent');
    expect(res.body.data.item.tokenHash).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/[a-f\d]{64}/);
    expect(sendActivationEmail).toHaveBeenCalledTimes(1);
    expect(sendActivationEmail.mock.calls[0][0]).toBe('delivery.agent@example.com');
    expect(sendActivationEmail.mock.calls[0][1]).toMatch(/^http:\/\/localhost:3010\/activate\?token=[a-f\d]{64}$/);
    const doc = db.collection('activation_invitations').docs.find((d) => d.status === 'pending');
    expect(doc?.deliveryStatus).toBe('sent');
    expect(doc?.tokenHash).toMatch(/^[a-f\d]{64}$/);
    expect(db.collection('partnership_audit_events').docs.some((e) => e.action === 'activation_invitation_initiated' && e.details?.deliveryStatus === 'sent')).toBe(true);

    const url = sendActivationEmail.mock.calls[0][1] as string;
    const token = new URL(url).searchParams.get('token')!;
    const activated = await request(app).post('/api/auth/activate').send({ token, password: 'AgentPass12345' });
    expect(activated.status).toBe(200);
    const replay = await request(app).post('/api/auth/activate').send({ token, password: 'AgentPass67890' });
    expect(replay.status).toBe(400);
    const login = await request(app).post('/api/auth/login').send({ email: 'delivery.agent@example.com', password: 'AgentPass12345' });
    expect(login.status).toBe(200);
  });

  it('persists failed on SMTP failure without mock-success fallback', async () => {
    sendActivationEmail.mockResolvedValue('failed');
    const cookie = await adminCookie();
    const res = await request(app).post('/api/admin/invitations').set('Cookie', cookie).send({ accountId: ACCOUNT_ID });
    expect(res.status).toBe(201);
    expect(res.body.data.item.deliveryStatus).toBe('failed');
    expect(JSON.stringify(res.body)).not.toMatch(/[a-f\d]{64}/);
    const doc = db.collection('activation_invitations').docs.find((d) => d.status === 'pending');
    expect(doc?.deliveryStatus).toBe('failed');
    expect(db.collection('partnership_audit_events').docs.some((e) => e.action === 'activation_invitation_initiated' && e.details?.deliveryStatus === 'failed')).toBe(true);
  });
});