import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createHash, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { createApp } from '../src/app.js';
import { setDatabaseOverride } from '../src/config/database.js';
import { MockDb } from './mock-db.js';
import './setup.js';
import { resetAuthRateLimit, resetPublicRateLimit } from '../src/middlewares/rate-limit.js';

const scryptAsync = promisify(scrypt) as (
  password: string, salt: string, keylen: number, options: Record<string, number>,
) => Promise<Buffer>;

async function hash(password: string): Promise<string> {
  const salt = 'c'.repeat(32);
  const buf = await scryptAsync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 });
  return `scrypt$N=16384,r=8,p=1$${salt}$${buf.toString('hex')}`;
}

let app: ReturnType<typeof createApp>;
const db = new MockDb();
const ADMIN_ID = '111111111111111111111111';
const AGENT_ID = '222222222222222222222222';
const SUBAGENT_ID = '333333333333333333333333';
const OTHER_AGENT_ID = '444444444444444444444444';
const SEED_ACCOUNT_IDS = [AGENT_ID, SUBAGENT_ID, OTHER_AGENT_ID];
const DAY = 24 * 60 * 60 * 1000;
const today = () => new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  app = createApp();
  db.collection('partnership_admin_users').docs.push({
    _id: ADMIN_ID, name: 'Super Admin', email: 'super@example.com',
    normalizedEmail: 'super@example.com', role: 'super_admin', status: 'active',
    passwordHash: await hash('ValidPass123'),
  });
  db.collection('partner_accounts').docs.push({
    _id: AGENT_ID, name: 'Agent One', email: 'agent@example.com',
    normalizedEmail: 'agent@example.com', role: 'agent', status: 'active',
    passwordHash: await hash('AgentPass123'), accountReference: 'TS-AG-001',
    applicantType: 'individual', partnershipCategory: 'agents-and-companies',
    commissionPercent: 50,
  });
  db.collection('partner_accounts').docs.push({
    _id: SUBAGENT_ID, name: 'Sub Agent One', email: 'sub@example.com',
    normalizedEmail: 'sub@example.com', role: 'sub_agent', status: 'active',
    passwordHash: await hash('SubPass123'), parentAgentId: AGENT_ID,
    accountReference: 'TS-SB-001', applicantType: 'individual',
    partnershipCategory: 'agents-and-companies', commissionPercent: 30,
  });
  db.collection('partner_accounts').docs.push({
    _id: OTHER_AGENT_ID, name: 'Other Agent', email: 'other@example.com',
    normalizedEmail: 'other@example.com', role: 'agent', status: 'active',
    passwordHash: await hash('OtherPass123'), accountReference: 'TS-AG-002',
    applicantType: 'company', partnershipCategory: 'agents-and-companies',
    commissionPercent: 40,
  });
  setDatabaseOverride(db as unknown as any);
});

beforeEach(() => {
  resetAuthRateLimit();
  resetPublicRateLimit();
  for (const name of [
    'partnership_admin_sessions', 'partner_sessions', 'partnership_audit_events',
    'crm_leads', 'crm_lead_activity', 'crm_soft_leads', 'crm_clients', 'crm_projects',
    'crm_tasks', 'crm_project_activity', 'crm_proposals',
    'crm_invoices', 'crm_affiliates', 'crm_team_members', 'crm_salespeople',
  ]) db.collection(name).docs.length = 0;
  const accounts = db.collection('partner_accounts');
  accounts.docs = accounts.docs.filter((doc) => SEED_ACCOUNT_IDS.includes(String(doc._id)));
  for (const doc of accounts.docs) {
    doc.status = 'active';
    delete doc.referralCode;
  }
  const byId = (id: string) => accounts.docs.find((doc) => String(doc._id) === id)!;
  byId(AGENT_ID).commissionPercent = 50;
  byId(SUBAGENT_ID).commissionPercent = 30;
  byId(OTHER_AGENT_ID).commissionPercent = 40;
});

async function login(email: string, password: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.headers['set-cookie'][0].split(';')[0];
}
const agentCookie = () => login('agent@example.com', 'AgentPass123');
const otherAgentCookie = () => login('other@example.com', 'OtherPass123');

async function createClient(cookie: string, overrides: Record<string, unknown> = {}) {
  const res = await request(app).post('/api/crm/clients').set('Cookie', cookie).send({
    name: 'Client Person', email: `client-${Math.random()}@example.com`, company: 'Client Co',
    ...overrides,
  });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function createLead(cookie: string, overrides: Record<string, unknown> = {}) {
  const res = await request(app).post('/api/crm/leads').set('Cookie', cookie).send({
    firstName: 'Lead', lastName: 'Person',
    email: `lead-${Math.random()}@example.com`, businessName: 'Lead Co',
    ...overrides,
  });
  expect(res.status).toBe(201);
  return res.body.data;
}

describe('Phase 2 invoices, revenue and commission', () => {
  it('scopes invoices to the client owner and computes revenue + commission', async () => {
    const agent = await agentCookie();
    const direct = await createClient(agent, { name: 'Direct Client' });
    const subClient = await createClient(agent, {
      name: 'Sub Client', assignedAgentId: AGENT_ID, assignedSubAgentId: SUBAGENT_ID,
    });
    expect(subClient.assignedSubAgentId).toBe(SUBAGENT_ID);

    const addInvoice = async (body: Record<string, unknown>) => {
      const res = await request(app).post('/api/crm/invoices').set('Cookie', agent).send(body);
      expect(res.status).toBe(201);
      return res.body.data;
    };
    const directInvoice = await addInvoice({
      clientId: direct.id, amount: 1000, currency: 'USD', status: 'paid', paidAt: today(),
    });
    await addInvoice({ clientId: subClient.id, amount: 1000, currency: 'USD', status: 'paid', paidAt: today() });
    await addInvoice({ clientId: direct.id, amount: 500, currency: 'EUR', status: 'paid', paidAt: today() });
    await addInvoice({ clientId: direct.id, amount: 999, currency: 'USD', status: 'pending' });
    expect(directInvoice.ownerId).toBe(AGENT_ID);
    expect(directInvoice.clientName).toBe('Direct Client');

    // Validation: amount must be > 0, currency 3 letters.
    expect((await request(app).post('/api/crm/invoices').set('Cookie', agent)
      .send({ clientId: direct.id, amount: 0 })).status).toBe(400);
    expect((await request(app).post('/api/crm/invoices').set('Cookie', agent)
      .send({ clientId: direct.id, amount: 10, currency: 'US' })).status).toBe(400);

    // Another agent sees nothing and cannot touch the invoice or client.
    const other = await otherAgentCookie();
    const otherList = await request(app).get('/api/crm/invoices').set('Cookie', other);
    expect(otherList.body.data.total).toBe(0);
    expect((await request(app).patch(`/api/crm/invoices/${directInvoice.id}`).set('Cookie', other)
      .send({ status: 'paid' })).status).toBe(404);
    expect((await request(app).post('/api/crm/invoices').set('Cookie', other)
      .send({ clientId: direct.id, amount: 10 })).status).toBe(404);
    expect((await request(app).delete(`/api/crm/invoices/${directInvoice.id}`).set('Cookie', other)).status).toBe(404);

    const revenue = await request(app).get('/api/crm/revenue').set('Cookie', agent);
    expect(revenue.status).toBe(200);
    const data = revenue.body.data;
    expect(data.currency).toBe('USD');
    expect(data.cards).toEqual({ today: 2000, week: 2000, month: 2000, allTime: 2000 });
    expect(data.cardsByCurrency.EUR.allTime).toBe(500);
    expect(data.totalsByCurrency).toEqual({ USD: 2000, EUR: 500 });
    // Own: 1000 USD direct x 50% = 500. Override: 1000 x (50-30)% = 200.
    expect(data.commission).toEqual({
      ownEarned: 500, overrideEarned: 200, totalEarned: 700, commissionPercent: 50, currency: 'USD',
    });
    const directRow = data.perClient.find(
      (row: any) => row.clientId === direct.id && row.currency === 'USD',
    );
    expect(directRow).toMatchObject({ clientName: 'Direct Client', today: 1000, allTime: 1000 });

    // Clients list enrichment + relation filter.
    const clients = await request(app).get('/api/crm/clients?relation=all&limit=100').set('Cookie', agent);
    const directRowClient = clients.body.data.items.find((item: any) => item.id === direct.id);
    expect(directRowClient).toMatchObject({
      projectsCount: 0, revenueTotal: 1000, revenueCurrency: 'USD', relation: 'direct',
    });
    expect(directRowClient.revenueByCurrency).toEqual({ USD: 1000, EUR: 500 });
    const subOnly = await request(app).get('/api/crm/clients?relation=sub_agent').set('Cookie', agent);
    expect(subOnly.body.data.items.map((item: any) => item.id)).toEqual([subClient.id]);
    expect(subOnly.body.data.items[0].relation).toBe('sub_agent');

    // Mark pending paid, then soft-delete it: revenue follows.
    const pending = (await request(app).get('/api/crm/invoices?status=pending').set('Cookie', agent))
      .body.data.items[0];
    const paid = await request(app).patch(`/api/crm/invoices/${pending.id}`).set('Cookie', agent)
      .send({ status: 'paid', paidAt: today() });
    expect(paid.body.data.status).toBe('paid');
    expect((await request(app).get('/api/crm/revenue').set('Cookie', agent))
      .body.data.cards.allTime).toBe(2999);
    expect((await request(app).delete(`/api/crm/invoices/${pending.id}`).set('Cookie', agent)).status).toBe(200);
    expect((await request(app).get('/api/crm/revenue').set('Cookie', agent))
      .body.data.cards.allTime).toBe(2000);
  });
});

describe('Phase 2 affiliates and public attribution', () => {
  it('attributes public affiliate leads, converts with affiliateId, and 404s disabled codes', async () => {
    const agent = await agentCookie();
    const created = await request(app).post('/api/crm/affiliates').set('Cookie', agent)
      .send({ name: 'Affiliate One', email: 'aff@example.com', commissionPercent: 15 });
    expect(created.status).toBe(201);
    const affiliate = created.body.data;
    expect(affiliate.code).toMatch(/^AFF-[A-Z0-9]{6}$/);
    expect(affiliate).toMatchObject({ signups: 0, clients: 0, status: 'active', commissionPercent: 15 });

    const submitted = await request(app).post(`/api/public/referral/${affiliate.code}/lead`).send({
      firstName: 'Referred', lastName: 'Buyer', email: 'buyer@example.com', businessName: 'Buyer Co',
    });
    expect(submitted.status).toBe(201);
    expect(submitted.body.data.source).toBe('affiliate');
    const leadDoc = db.collection('crm_leads').docs[0];
    expect(String(leadDoc.affiliateId)).toBe(affiliate.id);
    expect(leadDoc.assignedAgentId).toBe(AGENT_ID);
    expect(leadDoc.source).toBe('affiliate');

    const converted = await request(app).post(`/api/crm/leads/${leadDoc._id}/convert`).set('Cookie', agent);
    expect(converted.status).toBe(201);
    expect(converted.body.data.client.affiliateId).toBe(affiliate.id);

    const list = await request(app).get('/api/crm/affiliates').set('Cookie', agent);
    expect(list.body.data.cards).toEqual({
      totalLinks: 1, activeLinks: 1, totalSignups: 1, totalClients: 1,
    });
    expect(list.body.data.items[0]).toMatchObject({ signups: 1, clients: 1 });

    const clients = await request(app).get('/api/crm/clients?relation=affiliate').set('Cookie', agent);
    expect(clients.body.data.total).toBe(1);
    expect(clients.body.data.items[0].relation).toBe('affiliate');

    // Disabled code and unknown code are plain 404s on the public landing.
    const disabled = await request(app).patch(`/api/crm/affiliates/${affiliate.id}`).set('Cookie', agent)
      .send({ status: 'disabled' });
    expect(disabled.body.data.status).toBe('disabled');
    expect((await request(app).post(`/api/public/referral/${affiliate.code}/lead`).send({
      firstName: 'Late', lastName: 'Buyer', email: 'late@example.com',
    })).status).toBe(404);
    expect((await request(app).post('/api/public/referral/AFF-ZZZZZZ/lead').send({
      firstName: 'No', lastName: 'Body', email: 'nobody@example.com',
    })).status).toBe(404);

    // Another agent cannot see or disable this affiliate.
    const other = await otherAgentCookie();
    expect((await request(app).get('/api/crm/affiliates').set('Cookie', other))
      .body.data.cards.totalLinks).toBe(0);
    expect((await request(app).patch(`/api/crm/affiliates/${affiliate.id}`).set('Cookie', other)
      .send({ status: 'active' })).status).toBe(404);
  });
});

describe('Phase 2 salespeople', () => {
  it('assigns leads, tracks conversion, and enforces scope', async () => {
    const agent = await agentCookie();
    const created = await request(app).post('/api/crm/salespeople').set('Cookie', agent).send({
      firstName: 'Sam', lastName: 'Seller', email: 'sam@example.com',
      phone: '+441234', commissionPercent: 5,
    });
    expect(created.status).toBe(201);
    const salesperson = created.body.data;
    expect(salesperson).toMatchObject({ leads: 0, converted: 0, status: 'active' });

    const leadOne = await createLead(agent, { salespersonId: salesperson.id });
    expect(leadOne.salespersonId).toBe(salesperson.id);
    const leadTwo = await createLead(agent);
    const assigned = await request(app).post(`/api/crm/leads/${leadTwo.id}/assign`).set('Cookie', agent)
      .send({ salespersonId: salesperson.id });
    expect(assigned.status).toBe(200);
    expect(assigned.body.data.salespersonId).toBe(salesperson.id);
    expect(assigned.body.data.assignedAgentId).toBe(AGENT_ID);

    await request(app).patch(`/api/crm/leads/${leadOne.id}/stage`).set('Cookie', agent)
      .send({ stage: 'project_started' });
    const list = await request(app).get('/api/crm/salespeople').set('Cookie', agent);
    expect(list.body.data.cards).toEqual({ total: 1, active: 1, leads: 2, converted: 1 });
    expect(list.body.data.items[0]).toMatchObject({ leads: 2, converted: 1, conversionRate: 50 });

    // A salesperson owned by another agent cannot be assigned.
    const other = await otherAgentCookie();
    const foreign = await request(app).post('/api/crm/salespeople').set('Cookie', other).send({
      firstName: 'Foreign', lastName: 'Seller', email: 'foreign@example.com',
    });
    expect(foreign.status).toBe(201);
    expect((await request(app).post('/api/crm/leads').set('Cookie', agent).send({
      firstName: 'Bad', lastName: 'Assign', email: 'bad@example.com',
      salespersonId: foreign.body.data.id,
    })).status).toBe(403);

    const patched = await request(app).patch(`/api/crm/salespeople/${salesperson.id}`).set('Cookie', agent)
      .send({ status: 'inactive' });
    expect(patched.body.data.status).toBe('inactive');
  });
});

describe('Phase 2 bulk lead operations', () => {
  it('only affects in-scope leads for stage, assign, export and email', async () => {
    const agent = await agentCookie();
    const other = await otherAgentCookie();
    const leadOne = await createLead(agent, { email: 'bulk1@example.com' });
    const leadTwo = await createLead(agent, { email: 'bulk2@example.com' });
    const foreignLead = await createLead(other, { email: 'foreign-lead@example.com' });

    const staged = await request(app).post('/api/crm/leads/bulk').set('Cookie', agent).send({
      action: 'stage', leadIds: [leadOne.id, leadTwo.id, foreignLead.id], stage: 'qualified',
    });
    expect(staged.status).toBe(200);
    expect(staged.body.data).toEqual({ updated: 2, skipped: 1 });
    const foreignAfter = await request(app).get(`/api/crm/leads/${foreignLead.id}`).set('Cookie', other);
    expect(foreignAfter.body.data.stage).toBe('new');

    const salesperson = (await request(app).post('/api/crm/salespeople').set('Cookie', agent).send({
      firstName: 'Bulk', lastName: 'Seller', email: 'bulk-seller@example.com',
    })).body.data;
    // Frontend alias for assign_salesperson.
    const assigned = await request(app).post('/api/crm/leads/bulk').set('Cookie', agent).send({
      action: 'assign', leadIds: [leadOne.id, foreignLead.id], salespersonId: salesperson.id,
    });
    expect(assigned.body.data).toEqual({ updated: 1, skipped: 1 });

    const exported = await request(app).post('/api/crm/leads/bulk').set('Cookie', agent).send({
      action: 'export', leadIds: [leadOne.id, leadTwo.id, foreignLead.id],
    });
    expect(exported.status).toBe(200);
    expect(exported.body.data.filename).toMatch(/^leads-export-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(exported.body.data.csv).toContain('bulk1@example.com');
    expect(exported.body.data.csv).toContain('qualified');
    expect(exported.body.data.csv).not.toContain('foreign-lead@example.com');

    // SMTP placeholder defaults count as not configured.
    const emailed = await request(app).post('/api/crm/leads/bulk').set('Cookie', agent).send({
      action: 'email', leadIds: [leadOne.id], subject: 'Hello', message: 'Bulk hello',
    });
    expect(emailed.status).toBe(503);
    expect(emailed.body.error.code).toBe('EMAIL_NOT_CONFIGURED');
  });
});

describe('Phase 2 team invite and activation', () => {
  it('hashes the token, activates a sub-agent account once, and removes cleanly', async () => {
    const agent = await agentCookie();
    const invited = await request(app).post('/api/crm/team/invite').set('Cookie', agent)
      .send({ email: 'teammate@example.com', role: 'Manager' });
    expect(invited.status).toBe(201);
    const { item, activationLink, emailSent, emailNote } = invited.body.data;
    expect(item).toMatchObject({ email: 'teammate@example.com', role: 'Manager', status: 'invited' });
    expect(emailSent).toBe(false);
    expect(emailNote).toContain('not configured');
    const token = new URL(activationLink).searchParams.get('token')!;
    expect(token).toMatch(/^[a-f\d]{64}$/);
    const memberDoc = db.collection('crm_team_members').docs[0];
    expect(memberDoc.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(memberDoc.tokenHash).not.toBe(token);
    expect(new Date(memberDoc.expiresAt).getTime()).toBeGreaterThan(Date.now() + 6 * DAY);

    // Duplicate pending invite and existing-account invite both conflict.
    expect((await request(app).post('/api/crm/team/invite').set('Cookie', agent)
      .send({ email: 'teammate@example.com', role: 'Member' })).status).toBe(409);
    expect((await request(app).post('/api/crm/team/invite').set('Cookie', agent)
      .send({ email: 'sub@example.com', role: 'Member' })).status).toBe(409);

    expect((await request(app).post('/api/public/team/activate')
      .send({ token: 'f'.repeat(64), password: 'TeamPass12345' })).status).toBe(400);
    expect((await request(app).post('/api/public/team/activate')
      .send({ token, password: 'weak' })).status).toBe(400);

    const activated = await request(app).post('/api/public/team/activate')
      .send({ token, password: 'TeamPass12345' });
    expect(activated.status).toBe(200);
    expect(activated.body.data).toEqual({ ok: true, loginPath: '/sub-agent/login' });
    const account = db.collection('partner_accounts').docs
      .find((doc) => doc.normalizedEmail === 'teammate@example.com')!;
    expect(account.role).toBe('sub_agent');
    expect(String(account.parentAgentId)).toBe(AGENT_ID);
    expect(account.teamRole).toBe('Manager');
    expect(account.status).toBe('active');
    // The new account can sign in, and the token cannot be reused.
    await login('teammate@example.com', 'TeamPass12345');
    expect((await request(app).post('/api/public/team/activate')
      .send({ token, password: 'TeamPass12345' })).status).toBe(400);

    const team = await request(app).get('/api/crm/team').set('Cookie', agent);
    expect(team.body.data.items).toHaveLength(1);
    expect(team.body.data.items[0].status).toBe('active');

    expect((await request(app).delete(`/api/crm/team/${item.id}`).set('Cookie', agent)).status).toBe(200);
    expect(account.status).toBe('disabled');
    expect((await request(app).get('/api/crm/team').set('Cookie', agent)).body.data.items).toHaveLength(0);
  });
});

describe('Phase 2 tasks, network and analytics', () => {
  it('lists scoped tasks by tab and returns network + analytics shapes', async () => {
    const agent = await agentCookie();
    const lead = await createLead(agent);
    const yesterday = new Date(Date.now() - DAY).toISOString().slice(0, 10);
    const task = await request(app).post('/api/crm/tasks').set('Cookie', agent).send({
      title: 'Call the lead', dueDate: yesterday, leadId: lead.id, priority: 'high',
    });
    expect(task.status).toBe(201);
    expect(task.body.data.leadId).toBe(lead.id);

    const overdue = await request(app).get('/api/crm/tasks?tab=overdue').set('Cookie', agent);
    expect(overdue.body.data.items).toHaveLength(1);
    expect(overdue.body.data.items[0]).toMatchObject({
      title: 'Call the lead', leadId: lead.id, projectId: null, completed: false,
    });
    expect(overdue.body.data.items[0].leadName).toBeTruthy();

    const other = await otherAgentCookie();
    expect((await request(app).get('/api/crm/tasks?tab=all').set('Cookie', other))
      .body.data.items).toHaveLength(0);

    const done = await request(app).patch(`/api/crm/tasks/${task.body.data.id}`).set('Cookie', agent)
      .send({ status: 'done' });
    expect(done.body.data.status).toBe('done');
    expect((await request(app).get('/api/crm/tasks?tab=completed').set('Cookie', agent))
      .body.data.items).toHaveLength(1);
    expect((await request(app).get('/api/crm/tasks?tab=overdue').set('Cookie', agent))
      .body.data.items).toHaveLength(0);

    // Network + analytics over one paid invoice and decided proposals.
    const client = await createClient(agent, { name: 'Analytics Client' });
    await request(app).post('/api/crm/invoices').set('Cookie', agent).send({
      clientId: client.id, amount: 2000, currency: 'USD', status: 'paid', paidAt: today(),
    });
    const refunded = await request(app).post('/api/crm/invoices').set('Cookie', agent).send({
      clientId: client.id, amount: 300, currency: 'USD', status: 'paid', paidAt: today(),
    });
    await request(app).patch(`/api/crm/invoices/${refunded.body.data.id}`).set('Cookie', agent)
      .send({ status: 'refunded' });
    await request(app).post('/api/crm/proposals').set('Cookie', agent).send({
      title: 'Won proposal', clientId: client.id, amount: 2000, status: 'accepted',
    });
    await request(app).post('/api/crm/proposals').set('Cookie', agent).send({
      title: 'Lost proposal', clientId: client.id, amount: 1000, status: 'rejected',
    });

    const network = await request(app).get('/api/crm/network?tab=all').set('Cookie', agent);
    expect(network.body.data.cards).toMatchObject({ clients: 1, subAgents: 1, affiliates: 0, total: 2 });
    const subOnly = await request(app).get('/api/crm/network?tab=sub_agents').set('Cookie', agent);
    expect(subOnly.body.data.items).toHaveLength(1);
    expect(subOnly.body.data.items[0].kind).toBe('sub_agent');
    expect(typeof subOnly.body.data.items[0].detail).toBe('string');

    const analytics = await request(app).get('/api/crm/overview/analytics?preset=30d').set('Cookie', agent);
    expect(analytics.status).toBe(200);
    const data = analytics.body.data;
    expect(data.kpis).toMatchObject({
      grossRevenue: 2000, netRevenue: 1700, invoices: 1, proposalWinRate: 50,
      avgDealSize: 2000, activeClients: 1, refunds: 300, writeOffs: 0, currency: 'USD',
    });
    expect(data.trend).toHaveLength(30);
    expect(data.trend[data.trend.length - 1].amount).toBe(2000);
    expect(data.breakdowns.byClient[0]).toMatchObject({ name: 'Analytics Client', amount: 2000, count: 1 });
    expect(data.breakdowns.byStatus).toEqual(expect.arrayContaining([
      { status: 'paid', amount: 2000, count: 1 },
      { status: 'refunded', amount: 300, count: 1 },
    ]));
  });
});
