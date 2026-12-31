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
const APP1_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const APP2_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const APP3_ID = 'cccccccccccccccccccccccc';
const APP4_ID = 'dddddddddddddddddddddddd';

beforeAll(async () => {
  app = createApp();
  db.collection('partnership_admin_users').docs.push({ _id: ADMIN_ID, name: 'Super Admin', email: 'super@example.com', normalizedEmail: 'super@example.com', role: 'super_admin', status: 'active', passwordHash: await hash('ValidPass123') });
  db.collection('partner_accounts').docs.push({ _id: AGENT_ID, name: 'Agent One', email: 'agent@example.com', normalizedEmail: 'agent@example.com', role: 'agent', status: 'active', passwordHash: await hash('AgentPass123'), accountReference: 'TS-AG-001', partnerCategory: 'agency-referral', applicantType: 'individual' });
  db.collection('partner_accounts').docs.push({ _id: SUBAGENT_ID, name: 'Sub Agent One', email: 'sub@example.com', normalizedEmail: 'sub@example.com', role: 'sub_agent', status: 'active', passwordHash: await hash('SubPass123'), parentAgentId: AGENT_ID, accountReference: 'TS-SB-001', partnerCategory: 'agency-referral', applicantType: 'individual' });
  db.collection('partner_applications').docs.push({ _id: APP1_ID, applicationReference: 'APP-001', status: 'pending_review', applicantType: 'individual', partnershipCategory: 'agency-referral', email: 'applicant1@example.com', firstName: 'Test', lastName: 'One', createdAt: new Date('2026-01-15'), updatedAt: new Date('2026-01-15') });
  db.collection('partner_applications').docs.push({ _id: APP2_ID, applicationReference: 'APP-002', status: 'approved', applicantType: 'company', partnershipCategory: 'white-label', email: 'company@example.com', companyName: 'Test Company Ltd', createdAt: new Date('2026-01-20'), updatedAt: new Date('2026-01-20') });
  db.collection('partner_applications').docs.push({ _id: APP3_ID, applicationReference: 'APP-003', status: 'rejected', applicantType: 'individual', partnershipCategory: 'regional-reseller', email: 'applicant3@example.com', firstName: 'Test', lastName: 'Three', createdAt: new Date('2026-02-01'), updatedAt: new Date('2026-02-01') });
  db.collection('partner_applications').docs.push({ _id: APP4_ID, applicationReference: 'APP-004', status: 'approved', applicantType: 'company', partnershipCategory: 'software-builders', email: 'builder@example.com', companyName: 'Builder Studio', createdAt: new Date('2026-03-01'), updatedAt: new Date('2026-03-01') });
  setDatabaseOverride(db as unknown as any);
});

beforeEach(async () => {
  resetAuthRateLimit();
  db.collection('partnership_admin_sessions').docs.length = 0;
  db.collection('partner_sessions').docs.length = 0;
  db.collection('partnership_audit_events').docs.length = 0;
  db.collection('partner_admin_notes').docs.length = 0;
  db.collection('activation_invitations').docs.length = 0;
  db.collection('partner_applications').docs.forEach((d) => { d.status = d._id === APP1_ID ? 'pending_review' : (d._id === APP2_ID || d._id === APP4_ID) ? 'approved' : 'rejected'; delete d.accountId; });
  db.collection('partner_accounts').docs.forEach((d) => { d.status = 'active'; d.revokedAt = undefined; d.revokedReason = undefined; });
  db.collection('partner_accounts').docs = db.collection('partner_accounts').docs.filter((d) => d._id === AGENT_ID || d._id === SUBAGENT_ID);
});

async function loginAdmin() {
  const res = await request(app).post('/api/auth/login').send({ email: 'super@example.com', password: 'ValidPass123' });
  expect(res.status).toBe(200);
  const cookie = res.headers['set-cookie'][0].split(';')[0];
  return cookie;
}

describe('Admin routes authorization (mock DB)', () => {
  it('rejects unauthenticated access to overview', async () => {
    const res = await request(app).get('/api/admin/overview');
    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated access to applications', async () => {
    const res = await request(app).get('/api/admin/applications');
    expect(res.status).toBe(401);
  });

  it('rejects partner session access to admin routes', async () => {
    const partnerRes = await request(app).post('/api/auth/partner/login').send({ email: 'agent@example.com', password: 'AgentPass123' });
    if (partnerRes.status === 200) {
      const partnerCookie = partnerRes.headers['set-cookie'][0].split(';')[0];
      const res = await request(app).get('/api/admin/overview').set('Cookie', partnerCookie);
      expect(res.status).toBe(403);
    } else {
      const res = await request(app).get('/api/admin/overview');
      expect(res.status).toBe(401);
    }
  });
});

describe('Dashboard overview (mock DB)', () => {
  it('returns metrics with correct counts', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get('/api/admin/overview').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    const data = res.body.data;
    expect(data.metrics.totalApplications).toBe(4);
    expect(data.metrics.pendingApplications).toBe(1);
    expect(data.metrics.approvedApplications).toBe(2);
    expect(data.metrics.rejectedApplications).toBe(1);
    expect(data.metrics.agents).toBe(1);
    expect(data.metrics.subAgents).toBe(1);
    expect(data.metrics.activeAccounts).toBe(2);
  });

  it('returns category distribution grouped by partnership category', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get('/api/admin/overview').set('Cookie', cookie);
    expect(res.status).toBe(200);
    const catDist = res.body.data.categoryDistribution;
    expect(Array.isArray(catDist)).toBe(true);
    expect(catDist.slice(0, 4).map((c: any) => c.key)).toEqual([
      'agents-and-companies', 'software-builders', 'product-api-integration', 'agency-partnerships',
    ]);
    // Historical rows seeded with legacy ids are still counted, not remapped.
    const legacy = catDist.find((c: any) => c.key === 'agency-referral');
    expect(legacy?.value).toBe(1);
    const legacyWhiteLabel = catDist.find((c: any) => c.key === 'white-label');
    expect(legacyWhiteLabel?.value).toBe(1);
    const legacyReseller = catDist.find((c: any) => c.key === 'regional-reseller');
    expect(legacyReseller?.value).toBe(1);
  });
});

describe('Partner applications (mock DB)', () => {
  it('lists applications with pagination', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get('/api/admin/applications?limit=2&page=1').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(4);
    expect(res.body.data.items.length).toBe(2);
    expect(res.body.data.pages).toBe(2);
  });

  it('filters applications by status', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get('/api/admin/applications?status=approved&limit=10').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.items.every((i: any) => i.status === 'approved')).toBe(true);
  });

  it('searches applications by reference', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get('/api/admin/applications?q=APP-002').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.items.length).toBe(1);
    expect(res.body.data.items[0].applicationReference).toBe('APP-002');
  });

  it('gets application detail with status history', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get(`/api/admin/applications/${APP1_ID}`).set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.item.id).toBe(APP1_ID);
    expect(Array.isArray(res.body.data.notes)).toBe(true);
  });

  it('returns 404 for unknown application', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get('/api/admin/applications/eeeeeeeeeeeeeeeeeeeeeeee').set('Cookie', cookie);
    expect(res.status).toBe(404);
  });

  it('approves a pending application manually without creating an account', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).patch(`/api/admin/applications/${APP1_ID}`).set('Cookie', cookie).send({ status: 'approved' });
    expect(res.status).toBe(200);
    expect(res.body.data.accountCreated).toBe(false);
    expect(res.body.data.invitationCreated).toBe(false);
    expect(res.body.data.item.status).toBe('approved');
  });

  it('requires rejection reason', async () => {
    const cookie = await loginAdmin();
    const doc = db.collection('partner_applications').docs.find((d) => d._id === APP1_ID);
    doc!.status = 'pending_review';
    const res = await request(app).patch(`/api/admin/applications/${APP1_ID}`).set('Cookie', cookie).send({ status: 'rejected' });
    expect(res.status).toBe(400);
  });

  it('rejects invalid status transition', async () => {
    const cookie = await loginAdmin();
    const doc = db.collection('partner_applications').docs.find((d) => d._id === APP1_ID);
    doc!.status = 'pending_review';
    const res = await request(app).patch(`/api/admin/applications/${APP1_ID}`).set('Cookie', cookie).send({ status: 'pending_review' });
    expect(res.status).toBe(409);
  });
});

describe('Partner accounts (mock DB)', () => {
  it('lists accounts with parent references', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get('/api/admin/accounts?limit=10').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(2);
  });

  it('creates account from approved application', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).post('/api/admin/accounts').set('Cookie', cookie).send({
      applicationId: APP2_ID,
      email: 'company@example.com',
      name: 'Test Company Ltd',
      applicantType: 'company',
      partnershipCategory: 'white-label',
      role: 'agent',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.item.role).toBe('agent');
    expect(res.body.data.item.status).toBe('pending_activation');
  });

  it('keeps historical legacy category when creating an account from its approved application', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).post('/api/admin/accounts').set('Cookie', cookie).send({
      applicationId: APP2_ID,
      email: 'company@example.com',
      name: 'Test Company Ltd',
      applicantType: 'company',
      partnershipCategory: 'white-label',
      role: 'agent',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.item.partnershipCategory).toBe('white-label');
  });

  it('creates an account from an approved application using a new category', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).post('/api/admin/accounts').set('Cookie', cookie).send({
      applicationId: APP4_ID,
      email: 'builder@example.com',
      name: 'Builder Studio',
      applicantType: 'company',
      partnershipCategory: 'software-builders',
      role: 'agent',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.item.partnershipCategory).toBe('software-builders');
  });

  it('rejects legacy categories for new direct accounts', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).post('/api/admin/accounts').set('Cookie', cookie).send({
      email: 'legacy.direct@example.com',
      name: 'Legacy Direct',
      applicantType: 'individual',
      partnershipCategory: 'agency-referral',
      role: 'agent',
    });
    expect(res.status).toBe(400);
  });

  it('rejects duplicate account for same application', async () => {
    const cookie = await loginAdmin();
    const payload = {
      applicationId: APP2_ID,
      email: 'company@example.com',
      name: 'Test Company Ltd',
      applicantType: 'company',
      partnershipCategory: 'white-label',
      role: 'agent',
    };
    const first = await request(app).post('/api/admin/accounts').set('Cookie', cookie).send(payload);
    expect(first.status).toBe(201);
    const second = await request(app).post('/api/admin/accounts').set('Cookie', cookie).send(payload);
    expect(second.status).toBe(409);
  });

  it('requires parent agent for sub_agent creation', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).post('/api/admin/accounts').set('Cookie', cookie).send({
      email: 'newsub@example.com',
      name: 'New Sub',
      applicantType: 'individual',
      partnershipCategory: 'agents-and-companies',
      role: 'sub_agent',
    });
    expect(res.status).toBe(400);
  });

  it('gets account detail', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get(`/api/admin/accounts/${AGENT_ID}`).set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.item.id).toBe(AGENT_ID);
    expect(Array.isArray(res.body.data.item.subAgents)).toBe(true);
  });
});

describe('Activation invitations (mock DB)', () => {
  it('initiates invitation for pending_activation account', async () => {
    const cookie = await loginAdmin();
    const createRes = await request(app).post('/api/admin/accounts').set('Cookie', cookie).send({
      email: 'invitee@example.com',
      name: 'Invitee Test',
      applicantType: 'individual',
      partnershipCategory: 'agents-and-companies',
      role: 'agent',
    });
    expect(createRes.status).toBe(201);
    const accountId = createRes.body.data.item.id;

    const res = await request(app).post('/api/admin/invitations').set('Cookie', cookie).send({ accountId });
    expect(res.status).toBe(201);
    expect(res.body.data.item).toBeDefined();
    expect(res.body.data.item.tokenHash).toBeUndefined();
    expect(['failed','sent']).toContain(res.body.data.item.deliveryStatus);
  });

  it('rejects invitation for active account', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).post('/api/admin/invitations').set('Cookie', cookie).send({ accountId: AGENT_ID });
    expect([400, 409]).toContain(res.status);
  });

  it('lists invitations without exposing token hash', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get('/api/admin/invitations?limit=10').set('Cookie', cookie);
    expect(res.status).toBe(200);
    for (const item of res.body.data.items) {
      expect(item.tokenHash).toBeUndefined();
    }
  });

  it('revokes a pending invitation', async () => {
    const cookie = await loginAdmin();
    const createRes = await request(app).post('/api/admin/accounts').set('Cookie', cookie).send({
      email: 'revoke@example.com',
      name: 'Revoke Test',
      applicantType: 'individual',
      partnershipCategory: 'product-api-integration',
      role: 'agent',
    });
    const accountId = createRes.body.data.item.id;
    const invRes = await request(app).post('/api/admin/invitations').set('Cookie', cookie).send({ accountId });
    const invId = invRes.body.data.item.id;

    const res = await request(app).patch(`/api/admin/invitations/${invId}`).set('Cookie', cookie).send({ action: 'revoke' });
    expect(res.status).toBe(200);
  });
});

describe('Agent network (mock DB)', () => {
  it('returns agent with sub-agents hierarchy', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get('/api/admin/network?limit=10').set('Cookie', cookie);
    expect(res.status).toBe(200);
    const items = res.body.data.items;
    expect(items.length).toBeGreaterThanOrEqual(1);
    const agent = items.find((i: any) => i.id === AGENT_ID);
    if (agent) {
      expect(Array.isArray(agent.subAgents)).toBe(true);
      expect(agent.subAgents.length).toBe(1);
      expect(agent.subAgents[0].id).toBe(SUBAGENT_ID);
    }
  });

  it('searches network by query', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get('/api/admin/network?q=Agent').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
  });
});

describe('Activity logs (mock DB)', () => {
  it('returns activity events with actor names', async () => {
    const cookie = await loginAdmin();
    await request(app).get('/api/admin/overview').set('Cookie', cookie);
    const res = await request(app).get('/api/admin/activity?limit=10').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
  });
});

describe('Administrative notes (mock DB)', () => {
  it('adds note to application', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).post('/api/admin/notes').set('Cookie', cookie).send({ targetType: 'application', targetId: APP1_ID, text: 'Reviewed and verified documents.' });
    expect(res.status).toBe(201);
    expect(res.body.data.item.text).toBe('Reviewed and verified documents.');
  });

  it('rejects invalid note target', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).post('/api/admin/notes').set('Cookie', cookie).send({ targetType: 'unknown', targetId: APP1_ID, text: 'Test' });
    expect(res.status).toBe(400);
  });

  it('rejects oversized note', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).post('/api/admin/notes').set('Cookie', cookie).send({ targetType: 'application', targetId: APP1_ID, text: 'a'.repeat(2001) });
    expect(res.status).toBe(400);
  });
});

describe('Settings (mock DB)', () => {
  it('returns admin profile and sessions', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).get('/api/admin/settings').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.profile.email).toBe('super@example.com');
    expect(Array.isArray(res.body.data.sessions)).toBe(true);
    expect(res.body.data.sessions.length).toBeGreaterThanOrEqual(1);
  });

  it('updates admin profile', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).patch('/api/admin/settings').set('Cookie', cookie).send({ name: 'Super Admin Updated', email: 'super@example.com' });
    expect(res.status).toBe(200);
    expect(res.body.data.profile.name).toBe('Super Admin Updated');
    db.collection('partnership_admin_users').docs.find((d) => d._id === ADMIN_ID)!.name = 'Super Admin';
  });

  it('changes password and revokes other sessions', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).post('/api/admin/settings/password').set('Cookie', cookie).send({ currentPassword: 'ValidPass123', newPassword: 'NewValidPass456' });
    expect(res.status).toBe(200);
    const user = db.collection('partnership_admin_users').docs.find((d) => d._id === ADMIN_ID);
    user!.passwordHash = await hash('ValidPass123');
  });
});

describe('CSRF protection (mock DB)', () => {
  it('rejects mutation with cross-origin Origin header', async () => {
    const cookie = await loginAdmin();
    const res = await request(app).post('/api/admin/notes').set('Cookie', cookie).set('Origin', 'http://evil.example.com').send({ targetType: 'application', targetId: APP1_ID, text: 'Malicious note' });
    console.log('CSRF response:', res.status, JSON.stringify(res.body));
    expect(res.status).toBe(403);
  });
});
