import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { createApp } from '../src/app.js';
import { setDatabaseOverride } from '../src/config/database.js';
import { MockDb } from './mock-db.js';
import './setup.js';
import { resetAuthRateLimit } from '../src/middlewares/rate-limit.js';

const scryptAsync = promisify(scrypt) as (password: string, salt: string, keylen: number, options: Record<string, number>) => Promise<Buffer>;
async function hash(password: string): Promise<string> {
  const salt = 'a'.repeat(32);
  const buf = await scryptAsync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 });
  return `scrypt$N=16384,r=8,p=1$${salt}$${buf.toString('hex')}`;
}

let app: ReturnType<typeof createApp>;
const db = new MockDb();
const ADMIN_ID = '111111111111111111111111';
const AGENT_ID = '222222222222222222222222';
const SUBAGENT_ID = '333333333333333333333333';
const OTHER_AGENT_ID = '444444444444444444444444';

beforeAll(async () => {
  app = createApp();
  db.collection('partnership_admin_users').docs.push({ _id: ADMIN_ID, name: 'Super Admin', email: 'super@example.com', normalizedEmail: 'super@example.com', role: 'super_admin', status: 'active', passwordHash: await hash('ValidPass123') });
  db.collection('partner_accounts').docs.push({ _id: AGENT_ID, name: 'Agent One', email: 'agent@example.com', normalizedEmail: 'agent@example.com', role: 'agent', status: 'active', passwordHash: await hash('AgentPass123'), accountReference: 'TS-AG-001', partnerCategory: 'agency-referral', applicantType: 'individual' });
  db.collection('partner_accounts').docs.push({ _id: SUBAGENT_ID, name: 'Sub Agent One', email: 'sub@example.com', normalizedEmail: 'sub@example.com', role: 'sub_agent', status: 'active', passwordHash: await hash('SubPass123'), parentAgentId: AGENT_ID, accountReference: 'TS-SB-001', partnerCategory: 'agency-referral', applicantType: 'individual' });
  db.collection('partner_accounts').docs.push({ _id: OTHER_AGENT_ID, name: 'Other Agent', email: 'other@example.com', normalizedEmail: 'other@example.com', role: 'agent', status: 'active', passwordHash: await hash('OtherPass123'), accountReference: 'TS-AG-002', partnerCategory: 'agency-referral', applicantType: 'individual' });
  setDatabaseOverride(db as unknown as any);
});

beforeEach(async () => {
  resetAuthRateLimit();
  db.collection('partnership_admin_sessions').docs.length = 0;
  db.collection('partner_sessions').docs.length = 0;
  db.collection('partnership_audit_events').docs.length = 0;
  db.collection('role_permissions').docs.length = 0;
  db.collection('partner_accounts').docs.forEach((d) => { d.status = 'active'; });
});

async function loginAdmin() {
  const res = await request(app).post('/api/auth/login').send({ email: 'super@example.com', password: 'ValidPass123' });
  expect(res.status).toBe(200);
  return res.headers['set-cookie'][0].split(';')[0];
}
async function loginPartner(email: string, password: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.headers['set-cookie'][0].split(';')[0];
}

describe('Roles and permissions API (mock DB)', () => {
  it('returns three roles with default permissions for Super Admin', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get('/api/admin/roles').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    const data = res.body.data;
    expect(data.roles).toHaveLength(3);
    expect(data.roles.map((r: any) => r.role)).toEqual(['super_admin', 'agent', 'sub_agent']);
    const agentRole = data.roles.find((r: any) => r.role === 'agent');
    expect(agentRole.permissions.applications).toContain('view');
    expect(agentRole.permissions.applications).not.toContain('approve');
  });

  it('rejects unauthenticated access to roles', async () => {
    const res = await request(app).get('/api/admin/roles');
    expect(res.status).toBe(401);
  });

  it('rejects partner session access to roles', async () => {
    const cookie = await loginPartner('agent@example.com', 'AgentPass123');
    const res = await request(app).get('/api/admin/roles').set('Cookie', cookie);
    expect(res.status).toBe(403);
  });

  it('blocks Super Admin permission changes', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).patch('/api/admin/roles/super_admin').set('Cookie', cookie).send({ overrides: { applications: { approve: false } } });
    expect(res.status).toBe(400);
  });

  it('updates agent permissions and denies disallowed actions', async () => {
    const cookie = await loginAdmin();
    const patch = await request(app).patch('/api/admin/roles/agent').set('Cookie', cookie).send({ overrides: { applications: { view: true, approve: false }, accounts: { view: false } } });
    expect(patch.status).toBe(200);
    const agentCookie = await loginPartner('agent@example.com', 'AgentPass123');
    const denied = await request(app).patch('/api/admin/applications/aaaaaaaaaaaaaaaaaaaaaaaa').set('Cookie', agentCookie).send({ status: 'approved' });
    expect(denied.status).toBe(403);
    const accountsDenied = await request(app).get('/api/admin/accounts').set('Cookie', agentCookie);
    expect(accountsDenied.status).toBe(403);
    const overviewAllowed = await request(app).get('/api/admin/overview').set('Cookie', agentCookie);
    expect(overviewAllowed.status).toBe(200);
  });

  it('restores default agent permissions after clearing overrides', async () => {
    const cookie = await loginAdmin();
    await request(app).patch('/api/admin/roles/agent').set('Cookie', cookie).send({ overrides: { accounts: { view: true } } });
    const agentCookie = await loginPartner('agent@example.com', 'AgentPass123');
    const allowed = await request(app).get('/api/admin/accounts').set('Cookie', agentCookie);
    expect(allowed.status).toBe(200);
  });
});

describe('Data isolation for partner sessions (mock DB)', () => {
  it('agent can only see own sub-agents, not other agents', async () => {
    const cookie = await loginPartner('agent@example.com', 'AgentPass123');
    const res = await request(app).get('/api/admin/accounts?role=sub_agent').set('Cookie', cookie);
    expect(res.status).toBe(200);
    const items = res.body.data.items;
    expect(items.length).toBe(1);
    expect(items[0].id).toBe(SUBAGENT_ID);
  });

  it('sub-agent cannot see other agents data', async () => {
    const cookie = await loginPartner('sub@example.com', 'SubPass123');
    const res = await request(app).get('/api/admin/accounts').set('Cookie', cookie);
    expect([200, 403]).toContain(res.status);
    if (res.status === 200) {
      const items = res.body.data.items;
      expect(items.every((item: any) => item.id === SUBAGENT_ID)).toBe(true);
    }
  });

  it('partner sessions cannot access Super Admin-only endpoints', async () => {
    const cookie = await loginPartner('agent@example.com', 'AgentPass123');
    const res = await request(app).get('/api/admin/roles').set('Cookie', cookie);
    expect(res.status).toBe(403);
  });

  it('Super Admin retains full management authority', async () => {
    const cookie = await loginAdmin();
    const overview = await request(app).get('/api/admin/overview').set('Cookie', cookie);
    expect(overview.status).toBe(200);
    const roles = await request(app).get('/api/admin/roles').set('Cookie', cookie);
    expect(roles.status).toBe(200);
    const accounts = await request(app).get('/api/admin/accounts').set('Cookie', cookie);
    expect(accounts.status).toBe(200);
  });
});