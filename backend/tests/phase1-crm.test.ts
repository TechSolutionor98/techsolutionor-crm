import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { createApp } from '../src/app.js';
import { setDatabaseOverride } from '../src/config/database.js';
import { MockDb } from './mock-db.js';
import './setup.js';
import { resetAuthRateLimit, resetPublicRateLimit } from '../src/middlewares/rate-limit.js';

const scryptAsync = promisify(scrypt) as (password: string, salt: string, keylen: number, options: Record<string, number>) => Promise<Buffer>;

async function hash(password: string): Promise<string> {
  const salt = 'b'.repeat(32);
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

beforeAll(async () => {
  app = createApp();
  db.collection('partnership_admin_users').docs.push({ _id: ADMIN_ID, name: 'Super Admin', email: 'super@example.com', normalizedEmail: 'super@example.com', role: 'super_admin', status: 'active', passwordHash: await hash('ValidPass123') });
  db.collection('partner_accounts').docs.push({ _id: AGENT_ID, name: 'Agent One', email: 'agent@example.com', normalizedEmail: 'agent@example.com', role: 'agent', status: 'active', passwordHash: await hash('AgentPass123'), accountReference: 'TS-AG-001', applicantType: 'individual', partnershipCategory: 'agents-and-companies' });
  db.collection('partner_accounts').docs.push({ _id: SUBAGENT_ID, name: 'Sub Agent One', email: 'sub@example.com', normalizedEmail: 'sub@example.com', role: 'sub_agent', status: 'active', passwordHash: await hash('SubPass123'), parentAgentId: AGENT_ID, accountReference: 'TS-SB-001', applicantType: 'individual', partnershipCategory: 'agents-and-companies' });
  db.collection('partner_accounts').docs.push({ _id: OTHER_AGENT_ID, name: 'Other Agent', email: 'other@example.com', normalizedEmail: 'other@example.com', role: 'agent', status: 'active', passwordHash: await hash('OtherPass123'), accountReference: 'TS-AG-002', applicantType: 'company', partnershipCategory: 'agents-and-companies' });
  db.collection('role_permissions').docs.push({ role: 'agent', overrides: { leads: { delete: true }, sub_agents: { create: true, edit: true } } });
  db.collection('role_permissions').docs.push({ role: 'sub_agent', overrides: { leads: { create: true, edit: true, delete: true } } });
  setDatabaseOverride(db as unknown as any);
});

beforeEach(() => {
  resetAuthRateLimit();
  resetPublicRateLimit();
  for (const name of [
    'partnership_admin_sessions', 'partner_sessions', 'partnership_audit_events',
    'crm_leads', 'crm_lead_activity', 'crm_soft_leads', 'crm_clients', 'crm_projects',
    'crm_tasks', 'crm_project_activity', 'crm_proposals',
  ]) db.collection(name).docs.length = 0;
  const accounts = db.collection('partner_accounts');
  accounts.docs = accounts.docs.filter((doc) => SEED_ACCOUNT_IDS.includes(String(doc._id)));
  accounts.docs.forEach((doc) => {
    doc.status = 'active';
    doc.permissionOverrides = undefined;
    delete doc.referralCode;
    delete doc.compensationModel;
    delete doc.commissionPercent;
  });
});

async function login(email: string, password: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.headers['set-cookie'][0].split(';')[0];
}
const adminCookie = () => login('super@example.com', 'ValidPass123');
const agentCookie = () => login('agent@example.com', 'AgentPass123');
const subAgentCookie = () => login('sub@example.com', 'SubPass123');
const otherAgentCookie = () => login('other@example.com', 'OtherPass123');

let seedCounter = 0;
function seedLead(overrides: Record<string, unknown> = {}) {
  seedCounter += 1;
  const doc = {
    _id: `aaaaaaaaaaaaaaaaaaaa${String(seedCounter).padStart(4, '0')}`,
    reference: `LD-SEED-${seedCounter}`,
    name: `Seed Lead ${seedCounter}`,
    email: `seed${seedCounter}@example.com`,
    phone: '', company: 'Seed Co', country: 'UK', source: 'manual', status: 'new',
    assignedAgentId: AGENT_ID, assignedSubAgentId: null, ownerId: AGENT_ID,
    estimatedValue: 1000, currency: 'USD', notes: '', nextFollowUpAt: null,
    createdAt: new Date(), updatedAt: new Date(),
    ...overrides,
  };
  db.collection('crm_leads').docs.push(doc);
  return doc;
}

describe('Phase 1 lead stages and fields', () => {
  it('reads legacy proposal/won stages back mapped and filters by mapped stage', async () => {
    seedLead({ status: 'proposal' });
    seedLead({ status: 'won' });
    seedLead({ status: 'negotiating' });
    const agent = await agentCookie();
    const list = await request(app).get('/api/crm/leads?limit=100').set('Cookie', agent);
    const stages = list.body.data.items.map((lead: any) => lead.stage).sort();
    expect(stages).toEqual(['negotiating', 'project_started', 'proposal_sent']);
    expect(list.body.data.items.every((lead: any) => lead.status === lead.stage)).toBe(true);
    const filtered = await request(app).get('/api/crm/leads?stage=proposal_sent').set('Cookie', agent);
    expect(filtered.body.data.total).toBe(1);
    const legacyFilter = await request(app).get('/api/crm/leads?stage=won').set('Cookie', agent);
    expect(legacyFilter.body.data.total).toBe(1);
    expect(legacyFilter.body.data.items[0].stage).toBe('project_started');
  });

  it('creates a lead with Phase 1 fields and legacy aliases populated', async () => {
    const agent = await agentCookie();
    const created = await request(app).post('/api/crm/leads').set('Cookie', agent).send({
      firstName: 'Ayesha', lastName: 'Khan', businessName: 'Khan Retail',
      email: 'ayesha@example.com', phone: '+441234', website: 'khanretail.example.com',
      country: 'UK', serviceInterest: ['SEO', 'Web Development'], estimatedBudget: 7500,
      notes: 'Referred by a client', source: 'referral',
    });
    expect(created.status).toBe(201);
    const lead = created.body.data;
    expect(lead.name).toBe('Ayesha Khan');
    expect(lead.company).toBe('Khan Retail');
    expect(lead.estimatedValue).toBe(7500);
    expect(lead.estimatedBudget).toBe(7500);
    expect(lead.serviceInterest).toEqual(['SEO', 'Web Development']);
    expect(lead.relationship).toBe('lead');
    expect(lead.stage).toBe('new');
    expect(lead.lastActivityAt).toBeTruthy();
    expect(lead.referralCode).toBeNull();
  });

  it('requires first+last name (or legacy name) and a valid email', async () => {
    const agent = await agentCookie();
    const noLast = await request(app).post('/api/crm/leads').set('Cookie', agent)
      .send({ firstName: 'Ayesha', email: 'ayesha@example.com' });
    expect(noLast.status).toBe(400);
    const badEmail = await request(app).post('/api/crm/leads').set('Cookie', agent)
      .send({ firstName: 'Ayesha', lastName: 'Khan', email: 'not-an-email' });
    expect(badEmail.status).toBe(400);
    const legacy = await request(app).post('/api/crm/leads').set('Cookie', agent)
      .send({ name: 'Legacy Person', email: 'legacy@example.com', company: 'Old Co', estimatedValue: 300, status: 'proposal' });
    expect(legacy.status).toBe(201);
    expect(legacy.body.data.firstName).toBe('Legacy');
    expect(legacy.body.data.lastName).toBe('Person');
    expect(legacy.body.data.businessName).toBe('Old Co');
    expect(legacy.body.data.estimatedBudget).toBe(300);
    expect(legacy.body.data.stage).toBe('proposal_sent');
    expect(legacy.body.data.relationship).toBe('prospect');
  });

  it('PATCH stage accepts {stage} and legacy values, updates lastActivityAt, rejects invalid', async () => {
    const seeded = seedLead({ status: 'qualified', lastActivityAt: new Date(Date.now() - 30 * DAY) });
    const agent = await agentCookie();
    const moved = await request(app).patch(`/api/crm/leads/${seeded._id}/stage`).set('Cookie', agent)
      .send({ stage: 'won' });
    expect(moved.status).toBe(200);
    expect(moved.body.data.stage).toBe('project_started');
    expect(moved.body.data.relationship).toBe('client');
    expect(new Date(moved.body.data.lastActivityAt).getTime()).toBeGreaterThan(Date.now() - DAY);
    const invalid = await request(app).patch(`/api/crm/leads/${seeded._id}/stage`).set('Cookie', agent)
      .send({ stage: 'archived' });
    expect(invalid.status).toBe(400);
  });

  it('partial PATCH does not wipe untouched fields and keeps aliases in sync', async () => {
    const agent = await agentCookie();
    const created = await request(app).post('/api/crm/leads').set('Cookie', agent).send({
      firstName: 'Bilal', lastName: 'Ahmed', email: 'bilal@example.com',
      phone: '+44999', notes: 'Keep me', businessName: 'Old Name',
    });
    const patched = await request(app).patch(`/api/crm/leads/${created.body.data.id}`).set('Cookie', agent)
      .send({ businessName: 'New Name', estimatedBudget: 1200 });
    expect(patched.status).toBe(200);
    expect(patched.body.data.phone).toBe('+44999');
    expect(patched.body.data.notes).toBe('Keep me');
    expect(patched.body.data.company).toBe('New Name');
    expect(patched.body.data.estimatedValue).toBe(1200);
    expect(patched.body.data.stage).toBe('new');
  });

  it('supports search, country and date range filters', async () => {
    seedLead({ name: 'Alpha One', businessName: 'Alpha Ltd', company: 'Alpha Ltd', country: 'UK', createdAt: new Date('2027-01-05T10:00:00Z') });
    seedLead({ name: 'Beta Two', businessName: 'Beta LLC', company: 'Beta LLC', country: 'US', createdAt: new Date('2027-01-20T10:00:00Z') });
    const agent = await agentCookie();
    expect((await request(app).get('/api/crm/leads?search=Alpha').set('Cookie', agent)).body.data.total).toBe(1);
    expect((await request(app).get('/api/crm/leads?country=us').set('Cookie', agent)).body.data.total).toBe(1);
    expect((await request(app).get('/api/crm/leads?dateFrom=2027-01-10&dateTo=2027-01-31').set('Cookie', agent)).body.data.total).toBe(1);
    expect((await request(app).get('/api/crm/leads?dateFrom=2027-01-01&dateTo=2027-01-05').set('Cookie', agent)).body.data.total).toBe(1);
  });

  it('derives prospect from an existing proposal and client from conversion', async () => {
    const agent = await agentCookie();
    const created = await request(app).post('/api/crm/leads').set('Cookie', agent)
      .send({ firstName: 'Chen', lastName: 'Wei', email: 'chen@example.com' });
    const leadId = created.body.data.id;
    const proposal = await request(app).post('/api/crm/proposals').set('Cookie', agent)
      .send({ title: 'Website proposal', leadId, amount: 5000 });
    expect(proposal.status).toBe(201);
    const afterProposal = await request(app).get(`/api/crm/leads/${leadId}`).set('Cookie', agent);
    expect(afterProposal.body.data.relationship).toBe('prospect');
    const converted = await request(app).post(`/api/crm/leads/${leadId}/convert`).set('Cookie', agent);
    expect(converted.body.data.lead.relationship).toBe('client');
    expect(converted.body.data.lead.stage).toBe('project_started');
  });

  it('sub-agent lead creation is assigned to self', async () => {
    const sub = await subAgentCookie();
    const created = await request(app).post('/api/crm/leads').set('Cookie', sub)
      .send({ firstName: 'Dana', lastName: 'Ali', email: 'dana@example.com' });
    expect(created.status).toBe(201);
    expect(created.body.data.assignedSubAgentId).toBe(SUBAGENT_ID);
  });
});

describe('Phase 1 CSV import', () => {
  it('imports valid rows, reports invalid rows with file row numbers, stays scoped', async () => {
    const agent = await agentCookie();
    const csv = [
      'firstName,lastName,businessName,email,phone,website,country,estimatedBudget,notes',
      'Fatima,Noor,"Noor, Sons & Co",fatima@example.com,+44123,noor.example.com,UK,4000,First row',
      'Bad,Email,Bad Co,not-an-email,,,,,',
      'OnlyFirst,,No Last Co,only@example.com,,,,,',
      'George,Hill,Hill Ltd,george@example.com,,,,2500,',
      '',
    ].join('\n');
    const res = await request(app).post('/api/crm/leads/import').set('Cookie', agent).send({ csv });
    expect(res.status).toBe(200);
    expect(res.body.data.created).toBe(2);
    expect(res.body.data.skipped).toBe(2);
    expect(res.body.data.errors.map((entry: any) => entry.row)).toEqual([3, 4]);
    const list = await request(app).get('/api/crm/leads?search=Noor').set('Cookie', agent);
    expect(list.body.data.total).toBe(1);
    expect(list.body.data.items[0].businessName).toBe('Noor, Sons & Co');
    expect(list.body.data.items[0].estimatedBudget).toBe(4000);
    const other = await otherAgentCookie();
    expect((await request(app).get('/api/crm/leads').set('Cookie', other)).body.data.total).toBe(0);
  });

  it('accepts a CSV larger than the general 64kb body limit and caps rows at 500', async () => {
    const agent = await agentCookie();
    const header = 'firstName,lastName,businessName,email,phone,website,country,estimatedBudget,notes';
    const rows = Array.from({ length: 150 }, (_, i) =>
      `Bulk${i},Row${i},Bulk Co ${i},bulk${i}@example.com,,,,,${'x'.repeat(500)}`);
    const csv = [header, ...rows].join('\n');
    expect(csv.length).toBeGreaterThan(64 * 1024);
    const res = await request(app).post('/api/crm/leads/import').set('Cookie', agent).send({ csv });
    expect(res.status).toBe(200);
    expect(res.body.data.created).toBe(150);
    const tooMany = [header, ...Array.from({ length: 501 }, () => 'A,B,Co,a@example.com,,,,,')].join('\n');
    const capped = await request(app).post('/api/crm/leads/import').set('Cookie', agent).send({ csv: tooMany });
    expect(capped.status).toBe(400);
  });

  it('rejects a CSV without the required headers', async () => {
    const agent = await agentCookie();
    const res = await request(app).post('/api/crm/leads/import').set('Cookie', agent)
      .send({ csv: 'name,email\nSomeone,someone@example.com' });
    expect(res.status).toBe(400);
  });
});

describe('Phase 1 soft leads', () => {
  it('creates, lists with stats, converts once, and soft-deletes', async () => {
    const agent = await agentCookie();
    const invalid = await request(app).post('/api/crm/soft-leads').set('Cookie', agent)
      .send({ name: 'No Contact' });
    expect(invalid.status).toBe(400);
    const first = await request(app).post('/api/crm/soft-leads').set('Cookie', agent)
      .send({ name: 'Hina Shah', email: 'hina@example.com', businessName: 'Shah Studio', source: 'event', note: 'Met at expo' });
    expect(first.status).toBe(201);
    expect(first.body.data.status).toBe('open');
    await request(app).post('/api/crm/soft-leads').set('Cookie', agent)
      .send({ name: 'Phone Only', phone: '+447777' });

    const converted = await request(app).post(`/api/crm/soft-leads/${first.body.data.id}/convert`).set('Cookie', agent);
    expect(converted.status).toBe(201);
    expect(converted.body.data.email).toBe('hina@example.com');
    expect(converted.body.data.businessName).toBe('Shah Studio');
    expect(converted.body.data.assignedAgentId).toBe(AGENT_ID);

    const again = await request(app).post(`/api/crm/soft-leads/${first.body.data.id}/convert`).set('Cookie', agent);
    expect(again.status).toBe(409);

    const list = await request(app).get('/api/crm/soft-leads').set('Cookie', agent);
    expect(list.body.data.total).toBe(2);
    expect(list.body.data.stats).toEqual({ total: 2, converted: 1, conversionRate: 50 });
    const convertedOnly = await request(app).get('/api/crm/soft-leads?status=converted').set('Cookie', agent);
    expect(convertedOnly.body.data.total).toBe(1);
    expect(convertedOnly.body.data.items[0].convertedLeadId).toBe(converted.body.data.id);

    const open = await request(app).get('/api/crm/soft-leads?status=open').set('Cookie', agent);
    const removed = await request(app).delete(`/api/crm/soft-leads/${open.body.data.items[0].id}`).set('Cookie', agent);
    expect(removed.status).toBe(200);
    expect((await request(app).get('/api/crm/soft-leads').set('Cookie', agent)).body.data.total).toBe(1);

    const other = await otherAgentCookie();
    expect((await request(app).get('/api/crm/soft-leads').set('Cookie', other)).body.data.total).toBe(0);
  });

  it('sub-agent soft lead converts assigned to the sub-agent', async () => {
    const sub = await subAgentCookie();
    const created = await request(app).post('/api/crm/soft-leads').set('Cookie', sub)
      .send({ name: 'Iqra Bibi', phone: '+448888' });
    expect(created.status).toBe(201);
    const converted = await request(app).post(`/api/crm/soft-leads/${created.body.data.id}/convert`).set('Cookie', sub);
    expect(converted.status).toBe(201);
    expect(converted.body.data.assignedSubAgentId).toBe(SUBAGENT_ID);
    expect(converted.body.data.email).toBe('');
  });
});

describe('Phase 1 today and overview', () => {
  function seedToday() {
    const now = Date.now();
    seedLead({ name: 'Due Follow', status: 'contacted', nextFollowUpAt: new Date(now - DAY) });
    seedLead({ name: 'Closed Follow', status: 'lost', nextFollowUpAt: new Date(now - DAY) });
    seedLead({ name: 'Future Follow', status: 'new', nextFollowUpAt: new Date(now + DAY) });
    seedLead({ name: 'No Follow', status: 'new', nextFollowUpAt: null });
    seedLead({ name: 'Stale One', status: 'qualified', lastActivityAt: new Date(now - 20 * DAY), updatedAt: new Date(now - 20 * DAY) });
    const fallback = seedLead({ name: 'Stale Fallback', status: 'new', updatedAt: new Date(now - 15 * DAY) });
    delete (fallback as any).lastActivityAt;
    seedLead({ name: 'Fresh One', status: 'new', lastActivityAt: new Date(now - DAY), updatedAt: new Date(now - DAY) });
    seedLead({ name: 'Stale Closed', status: 'dormant', lastActivityAt: new Date(now - 40 * DAY), updatedAt: new Date(now - 40 * DAY) });
    const projectId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
    db.collection('crm_projects').docs.push({
      _id: projectId, reference: 'PR-1', name: 'Website Build', clientId: 'cccccccccccccccccccccccc',
      status: 'active', assignedAgentId: AGENT_ID, assignedSubAgentId: null, ownerId: AGENT_ID,
      createdAt: new Date(), updatedAt: new Date(),
    });
    db.collection('crm_tasks').docs.push(
      { _id: 'ddddddddddddddddddddddd1', projectId, title: 'Overdue task', status: 'todo', dueDate: new Date(now - DAY), createdAt: new Date(), updatedAt: new Date() },
      { _id: 'ddddddddddddddddddddddd2', projectId, title: 'Done overdue', status: 'done', dueDate: new Date(now - DAY), createdAt: new Date(), updatedAt: new Date() },
      { _id: 'ddddddddddddddddddddddd3', projectId, title: 'Future task', status: 'todo', dueDate: new Date(now + 3 * DAY), createdAt: new Date(), updatedAt: new Date() },
    );
  }

  it('today returns due follow-ups, overdue tasks and stale leads, scoped', async () => {
    seedToday();
    const agent = await agentCookie();
    const res = await request(app).get('/api/crm/today').set('Cookie', agent);
    expect(res.status).toBe(200);
    expect(res.body.data.followUpsDue.count).toBe(1);
    expect(res.body.data.followUpsDue.items[0].name).toBe('Due Follow');
    expect(res.body.data.followUpsDue.items[0].stage).toBe('contacted');
    expect(res.body.data.overdueTasks.count).toBe(1);
    expect(res.body.data.overdueTasks.items[0].title).toBe('Overdue task');
    expect(res.body.data.overdueTasks.items[0].projectName).toBe('Website Build');
    expect(res.body.data.staleLeads.count).toBe(2);
    expect(res.body.data.staleLeads.items.map((item: any) => item.name)).toEqual(['Stale One', 'Stale Fallback']);
    const other = await otherAgentCookie();
    const otherToday = await request(app).get('/api/crm/today').set('Cookie', other);
    expect(otherToday.body.data.followUpsDue.count).toBe(0);
    expect(otherToday.body.data.overdueTasks.count).toBe(0);
    expect(otherToday.body.data.staleLeads.count).toBe(0);
    const admin = await adminCookie();
    const adminToday = await request(app).get('/api/crm/today').set('Cookie', admin);
    expect(adminToday.body.data.overdueTasks.count).toBe(1);
  });

  it('overview adds converted, conversionRate, tasks, recentLeads and 15-stage pipeline', async () => {
    seedToday();
    seedLead({ name: 'Converted Client', status: 'approved', convertedClientId: 'eeeeeeeeeeeeeeeeeeeeeeee', createdAt: new Date(Date.now() + 1000) });
    seedLead({ name: 'Started', status: 'project_started', createdAt: new Date(Date.now() + 2000) });
    seedLead({ name: 'Legacy Won', status: 'won', createdAt: new Date(Date.now() + 3000) });
    seedLead({ name: 'Legacy Proposal', status: 'proposal', createdAt: new Date(Date.now() + 4000) });
    const agent = await agentCookie();
    const res = await request(app).get('/api/crm/overview').set('Cookie', agent);
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.pipeline).toHaveLength(15);
    expect(data.pipeline.find((stage: any) => stage.stage === 'proposal_sent').count).toBe(1);
    expect(data.pipeline.find((stage: any) => stage.stage === 'project_started').count).toBe(2);
    expect(data.leads.converted).toBe(3);
    expect(data.leads.total).toBe(12);
    expect(data.leads.conversionRate).toBe(25);
    expect(data.leads.won).toBe(2);
    expect(data.tasks).toEqual({ due: 1, overdue: 1 });
    expect(data.recentLeads).toHaveLength(5);
    expect(data.recentLeads[0].name).toBe('Legacy Proposal');
    expect(data.recentLeads[0].stage).toBe('proposal_sent');
    expect(data.leads.followUpsDue).toBe(2); // due yesterday + due tomorrow, active stages
  });
});

describe('Phase 1 referral', () => {
  it('GET /partner/referral backfills a NAME-XXXX code with defaults and stays stable', async () => {
    const agent = await agentCookie();
    const res = await request(app).get('/api/partner/referral').set('Cookie', agent);
    expect(res.status).toBe(200);
    expect(res.body.data.code).toMatch(/^AGENT-[A-Z0-9]{4}$/);
    expect(res.body.data.clientPath).toBe(`/referral/${res.body.data.code}`);
    expect(res.body.data.subAgentPath).toBe(`/join/${res.body.data.code}`);
    expect(res.body.data.compensationModel).toBe('revenue_share');
    expect(res.body.data.commissionPercent).toBe(50);
    const again = await request(app).get('/api/partner/referral').set('Cookie', agent);
    expect(again.body.data.code).toBe(res.body.data.code);
    const me = await request(app).get('/api/partner/me').set('Cookie', agent);
    expect(me.body.data.referralCode).toBe(res.body.data.code);
    expect(me.body.data.compensationModel).toBe('revenue_share');
  });

  it('admin account create generates a code and stores compensation; update validates it', async () => {
    const admin = await adminCookie();
    const created = await request(app).post('/api/admin/accounts').set('Cookie', admin).send({
      name: 'Zara Malik', email: 'zara@example.com', applicantType: 'individual',
      partnershipCategory: 'agents-and-companies', role: 'agent',
      compensationModel: 'flat_fee', commissionPercent: 25,
    });
    expect(created.status).toBe(201);
    expect(created.body.data.item.referralCode).toMatch(/^ZARA-[A-Z0-9]{4}$/);
    expect(created.body.data.item.compensationModel).toBe('flat_fee');
    expect(created.body.data.item.commissionPercent).toBe(25);
    expect(created.body.data.item.passwordHash).toBeUndefined();
    const id = created.body.data.item.id;
    const invalid = await request(app).patch(`/api/admin/accounts/${id}`).set('Cookie', admin)
      .send({ commissionPercent: 150 });
    expect(invalid.status).toBe(400);
    const updated = await request(app).patch(`/api/admin/accounts/${id}`).set('Cookie', admin)
      .send({ compensationModel: 'hybrid', commissionPercent: 30 });
    expect(updated.status).toBe(200);
    expect(updated.body.data.item.compensationModel).toBe('hybrid');
    expect(updated.body.data.item.commissionPercent).toBe(30);
    expect(updated.body.data.item.referralCode).toBe(created.body.data.item.referralCode);
  });

  it('partner sub-agent create accepts compensation and generates a code', async () => {
    const agent = await agentCookie();
    const created = await request(app).post('/api/partner/sub-agents').set('Cookie', agent).send({
      name: 'Omar Farooq', email: 'omar@example.com', applicantType: 'individual',
      partnershipCategory: 'agents-and-companies', compensationModel: 'basis_points', commissionPercent: 12.5,
    });
    expect(created.status).toBe(201);
    expect(created.body.data.item.referralCode).toMatch(/^OMAR-[A-Z0-9]{4}$/);
    expect(created.body.data.item.compensationModel).toBe('basis_points');
    expect(created.body.data.item.commissionPercent).toBe(12.5);
    const list = await request(app).get('/api/partner/sub-agents').set('Cookie', agent);
    const item = list.body.data.items.find((entry: any) => entry.email === 'omar@example.com');
    expect(item.referralCode).toBe(created.body.data.item.referralCode);
    expect(item.compensationModel).toBe('basis_points');
  });

  it('public referral lead is attributed to the agent owner', async () => {
    const agent = await agentCookie();
    const referral = await request(app).get('/api/partner/referral').set('Cookie', agent);
    const code = referral.body.data.code;
    const res = await request(app).post(`/api/public/referral/${code}/lead`).send({
      firstName: 'Public', lastName: 'Lead', businessName: 'Public Co',
      email: 'public@example.com', serviceInterest: ['Branding'], estimatedBudget: 2000,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.referralCode).toBe(code);
    const list = await request(app).get('/api/crm/leads?search=Public').set('Cookie', agent);
    expect(list.body.data.total).toBe(1);
    const lead = list.body.data.items[0];
    expect(lead.assignedAgentId).toBe(AGENT_ID);
    expect(lead.assignedSubAgentId).toBeNull();
    expect(lead.source).toBe('referral');
    expect(lead.referralCode).toBe(code);
    const other = await otherAgentCookie();
    expect((await request(app).get('/api/crm/leads').set('Cookie', other)).body.data.total).toBe(0);
  });

  it('public referral lead via a sub-agent code assigns sub-agent and parent agent', async () => {
    const subAccount = db.collection('partner_accounts').docs.find((doc) => String(doc._id) === SUBAGENT_ID)!;
    subAccount.referralCode = 'SUBAG-AB12';
    const res = await request(app).post('/api/public/referral/SUBAG-AB12/lead').send({
      firstName: 'Via', lastName: 'Sub', email: 'viasub@example.com',
    });
    expect(res.status).toBe(201);
    const agent = await agentCookie();
    const list = await request(app).get('/api/crm/leads?search=Via').set('Cookie', agent);
    expect(list.body.data.total).toBe(1);
    expect(list.body.data.items[0].assignedSubAgentId).toBe(SUBAGENT_ID);
    expect(list.body.data.items[0].assignedAgentId).toBe(AGENT_ID);
  });

  it('invalid referral code returns 404 and creates no lead; strict validation applies', async () => {
    const unknown = await request(app).post('/api/public/referral/ZZZZZ-9999/lead').send({
      firstName: 'No', lastName: 'Body', email: 'nobody@example.com',
    });
    expect(unknown.status).toBe(404);
    const malformed = await request(app).post('/api/public/referral/nope/lead').send({
      firstName: 'No', lastName: 'Body', email: 'nobody@example.com',
    });
    expect(malformed.status).toBe(404);
    expect(db.collection('crm_leads').docs).toHaveLength(0);
    const agent = await agentCookie();
    const code = (await request(app).get('/api/partner/referral').set('Cookie', agent)).body.data.code;
    const smuggled = await request(app).post(`/api/public/referral/${code}/lead`).send({
      firstName: 'Sneaky', lastName: 'Pete', email: 'sneaky@example.com', source: 'manual', assignedAgentId: OTHER_AGENT_ID,
    });
    expect(smuggled.status).toBe(400);
    expect(db.collection('crm_leads').docs).toHaveLength(0);
  });

  it('public sub-agent join creates a pending account under the agent; duplicate email is 409', async () => {
    const agent = await agentCookie();
    const code = (await request(app).get('/api/partner/referral').set('Cookie', agent)).body.data.code;
    const res = await request(app).post(`/api/public/referral/${code}/sub-agent`).send({
      firstName: 'Joining', lastName: 'Person', email: 'joining@example.com', businessName: 'Join Co',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('pending_activation');
    const account = db.collection('partner_accounts').docs.find((doc) => doc.email === 'joining@example.com')!;
    expect(account.role).toBe('sub_agent');
    expect(account.status).toBe('pending_activation');
    expect(String(account.parentAgentId)).toBe(AGENT_ID);
    expect(account.passwordHash).toBeUndefined();
    expect(account.referralCode).toMatch(/^JOININ-[A-Z0-9]{4}$/);
    const duplicate = await request(app).post(`/api/public/referral/${code}/sub-agent`).send({
      firstName: 'Joining', lastName: 'Person', email: 'joining@example.com',
    });
    expect(duplicate.status).toBe(409);
  });

  it('public sub-agent join via a sub-agent code is rejected with a clear message', async () => {
    const subAccount = db.collection('partner_accounts').docs.find((doc) => String(doc._id) === SUBAGENT_ID)!;
    subAccount.referralCode = 'SUBAG-AB12';
    const res = await request(app).post('/api/public/referral/SUBAG-AB12/sub-agent').send({
      firstName: 'Want', lastName: 'Join', email: 'wantjoin@example.com',
    });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/Sub-Agent/);
    expect(db.collection('partner_accounts').docs.some((doc) => doc.email === 'wantjoin@example.com')).toBe(false);
  });
});
