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
const OTHER_SUB_ID = '555555555555555555555555';
const APPLICATION_ID = '666666666666666666666666';

beforeAll(async () => {
  app = createApp();
  db.collection('partnership_admin_users').docs.push({ _id: ADMIN_ID, name: 'Super Admin', email: 'super@example.com', normalizedEmail: 'super@example.com', role: 'super_admin', status: 'active', passwordHash: await hash('ValidPass123') });
  db.collection('partner_accounts').docs.push({ _id: AGENT_ID, name: 'Agent One', email: 'agent@example.com', normalizedEmail: 'agent@example.com', role: 'agent', status: 'active', passwordHash: await hash('AgentPass123'), accountReference: 'TS-AG-001', applicantType: 'individual', partnershipCategory: 'agency-referral', applicationId: APPLICATION_ID });
  db.collection('partner_accounts').docs.push({ _id: SUBAGENT_ID, name: 'Sub Agent One', email: 'sub@example.com', normalizedEmail: 'sub@example.com', role: 'sub_agent', status: 'active', passwordHash: await hash('SubPass123'), parentAgentId: AGENT_ID, accountReference: 'TS-SB-001', applicantType: 'individual', partnershipCategory: 'agency-referral' });
  db.collection('partner_accounts').docs.push({ _id: OTHER_AGENT_ID, name: 'Other Agent', email: 'other@example.com', normalizedEmail: 'other@example.com', role: 'agent', status: 'active', passwordHash: await hash('OtherPass123'), accountReference: 'TS-AG-002', applicantType: 'company', partnershipCategory: 'white-label' });
  db.collection('partner_accounts').docs.push({ _id: OTHER_SUB_ID, name: 'Other Sub', email: 'othersub@example.com', normalizedEmail: 'othersub@example.com', role: 'sub_agent', status: 'active', passwordHash: await hash('OtherSub123'), parentAgentId: OTHER_AGENT_ID, accountReference: 'TS-SB-002', applicantType: 'individual', partnershipCategory: 'white-label' });
  db.collection('partner_applications').docs.push({ _id: APPLICATION_ID, applicantName: 'Agent One', email: 'agent@example.com', status: 'approved', applicationReference: 'APP-001', createdAt: new Date() });
  // Generous overrides: scope rules must hold even when permissions are granted.
  db.collection('role_permissions').docs.push({ role: 'agent', overrides: { leads: { delete: true }, clients: { delete: true }, projects: { create: true, delete: true }, proposals: { delete: true }, services: { create: true, edit: true, delete: true } } });
  db.collection('role_permissions').docs.push({ role: 'sub_agent', overrides: { leads: { create: true, edit: true, delete: true }, clients: { create: true, edit: true }, projects: { create: true, edit: true }, proposals: { create: true, edit: true }, services: { create: true, edit: true, delete: true } } });
  setDatabaseOverride(db as unknown as any);
});

beforeEach(async () => {
  resetAuthRateLimit();
  for (const name of ['partnership_admin_sessions', 'partner_sessions', 'partnership_audit_events',
    'crm_leads', 'crm_lead_activity', 'crm_clients', 'crm_services', 'crm_projects',
    'crm_tasks', 'crm_project_activity', 'crm_proposals']) {
    db.collection(name).docs.length = 0;
  }
  db.collection('partner_accounts').docs.forEach((d) => { d.status = 'active'; d.permissionOverrides = undefined; });
});

async function login(email: string, password: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.headers['set-cookie'][0].split(';')[0];
}
const adminCookie = () => login('super@example.com', 'ValidPass123');
const agentCookie = () => login('agent@example.com', 'AgentPass123');
const subCookie = () => login('sub@example.com', 'SubPass123');
const otherCookie = () => login('other@example.com', 'OtherPass123');

const leadInput = { name: 'Test Lead', email: 'lead@example.com', company: 'Acme', country: 'US', source: 'website' };
const clientInput = { name: 'Test Client', email: 'client@example.com', company: 'Acme Corp', country: 'US', source: 'referral' };
const serviceInput = { name: 'SEO Retainer', category: 'Marketing', pricingModel: 'monthly', price: 1500, currency: 'USD' };
const proposalInput = { title: 'Website Proposal', amount: 8000, currency: 'USD', status: 'draft' };

describe('Admin router is Super Admin only', () => {
  it('rejects agent and sub-agent sessions on every admin area', async () => {
    for (const cookie of [await agentCookie(), await subCookie()]) {
      for (const path of ['/api/admin/overview', '/api/admin/applications', '/api/admin/accounts',
        '/api/admin/invitations', '/api/admin/network', '/api/admin/activity', '/api/admin/settings']) {
        const res = await request(app).get(path).set('Cookie', cookie);
        expect(res.status, path).toBe(403);
      }
    }
  });

  it('still serves Super Admin', async () => {
    const admin = await adminCookie();
    expect((await request(app).get('/api/admin/overview').set('Cookie', admin)).status).toBe(200);
    expect((await request(app).get('/api/admin/accounts').set('Cookie', admin)).status).toBe(200);
  });

  it('partner applications resolve by ObjectId applicationId', async () => {
    const agent = await agentCookie();
    const res = await request(app).get('/api/partner/applications').set('Cookie', agent);
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(1);
    expect(res.body.data.items[0].id).toBe(APPLICATION_ID);
  });
});

describe('CRM overview scope', () => {
  it('scopes totals to the actor network; Super Admin stays global', async () => {
    const agent = await agentCookie();
    await request(app).post('/api/crm/leads').set('Cookie', agent).send(leadInput);
    await request(app).post('/api/crm/clients').set('Cookie', agent).send(clientInput);
    const other = await otherCookie();
    await request(app).post('/api/crm/leads').set('Cookie', other).send({ ...leadInput, email: 'other-lead@example.com' });

    const agentOverview = await request(app).get('/api/crm/overview').set('Cookie', agent);
    expect(agentOverview.body.data.leads.total).toBe(1);
    expect(agentOverview.body.data.clients.total).toBe(1);
    const otherOverview = await request(app).get('/api/crm/overview').set('Cookie', other);
    expect(otherOverview.body.data.leads.total).toBe(1);
    expect(otherOverview.body.data.clients.total).toBe(0);
    const adminOverview = await request(app).get('/api/crm/overview').set('Cookie', await adminCookie());
    expect(adminOverview.body.data.leads.total).toBe(2);
    expect(adminOverview.body.data.clients.total).toBe(1);
  });
});

describe('Service catalog writes are Super Admin only', () => {
  it('blocks partner writes even with services permission overrides', async () => {
    const admin = await adminCookie();
    const created = await request(app).post('/api/crm/services').set('Cookie', admin).send(serviceInput);
    expect(created.status).toBe(201);
    for (const cookie of [await agentCookie(), await subCookie()]) {
      expect((await request(app).get('/api/crm/services').set('Cookie', cookie)).status).toBe(200);
      expect((await request(app).post('/api/crm/services').set('Cookie', cookie).send(serviceInput)).status).toBe(403);
      expect((await request(app).patch(`/api/crm/services/${created.body.data.id}`).set('Cookie', cookie).send({ price: 1 })).status).toBe(403);
      expect((await request(app).delete(`/api/crm/services/${created.body.data.id}`).set('Cookie', cookie)).status).toBe(403);
    }
  });
});

describe('CRM assignment IDOR', () => {
  it('agent cannot create client/project/proposal assigned to another agent', async () => {
    const agent = await agentCookie();
    const client = await request(app).post('/api/crm/clients').set('Cookie', agent).send(clientInput);
    expect(client.status).toBe(201);
    expect((await request(app).post('/api/crm/clients').set('Cookie', agent)
      .send({ ...clientInput, email: 'x@example.com', assignedAgentId: OTHER_AGENT_ID })).status).toBe(403);
    expect((await request(app).post('/api/crm/clients').set('Cookie', agent)
      .send({ ...clientInput, email: 'y@example.com', assignedSubAgentId: OTHER_SUB_ID })).status).toBe(403);
    expect((await request(app).post('/api/crm/projects').set('Cookie', agent)
      .send({ name: 'Project X', clientId: client.body.data.id, assignedAgentId: OTHER_AGENT_ID })).status).toBe(403);
    expect((await request(app).post('/api/crm/proposals').set('Cookie', agent)
      .send({ ...proposalInput, assignedAgentId: OTHER_AGENT_ID })).status).toBe(403);
    // Own network still works.
    expect((await request(app).post('/api/crm/proposals').set('Cookie', agent)
      .send({ ...proposalInput, assignedSubAgentId: SUBAGENT_ID })).status).toBe(201);
  });

  it('sub-agent cannot reassign a lead to another network, but can edit it unchanged', async () => {
    const agent = await agentCookie();
    const lead = await request(app).post('/api/crm/leads').set('Cookie', agent)
      .send({ ...leadInput, assignedSubAgentId: SUBAGENT_ID });
    expect(lead.status).toBe(201);
    const sub = await subCookie();
    expect((await request(app).patch(`/api/crm/leads/${lead.body.data.id}`).set('Cookie', sub)
      .send({ assignedAgentId: OTHER_AGENT_ID, assignedSubAgentId: SUBAGENT_ID })).status).toBe(403);
    expect((await request(app).post(`/api/crm/leads/${lead.body.data.id}/assign`).set('Cookie', sub)
      .send({ assignedAgentId: OTHER_AGENT_ID, assignedSubAgentId: null })).status).toBe(403);
    expect((await request(app).patch(`/api/crm/leads/${lead.body.data.id}`).set('Cookie', sub)
      .send({ company: 'New Co', assignedAgentId: AGENT_ID, assignedSubAgentId: SUBAGENT_ID })).status).toBe(200);
  });

  it('linked client/lead must be visible to the actor', async () => {
    const other = await otherCookie();
    const otherClient = await request(app).post('/api/crm/clients').set('Cookie', other).send(clientInput);
    const otherLead = await request(app).post('/api/crm/leads').set('Cookie', other).send(leadInput);
    const agent = await agentCookie();
    expect((await request(app).post('/api/crm/projects').set('Cookie', agent)
      .send({ name: 'Project X', clientId: otherClient.body.data.id })).status).toBe(404);
    expect((await request(app).post('/api/crm/proposals').set('Cookie', agent)
      .send({ ...proposalInput, clientId: otherClient.body.data.id })).status).toBe(404);
    expect((await request(app).post('/api/crm/proposals').set('Cookie', agent)
      .send({ ...proposalInput, leadId: otherLead.body.data.id })).status).toBe(404);
  });

  it('client detail leads-by-email are scoped', async () => {
    const agent = await agentCookie();
    const client = await request(app).post('/api/crm/clients').set('Cookie', agent).send(clientInput);
    await request(app).post('/api/crm/leads').set('Cookie', agent).send({ ...leadInput, email: clientInput.email });
    const other = await otherCookie();
    await request(app).post('/api/crm/leads').set('Cookie', other).send({ ...leadInput, email: clientInput.email, name: 'Other Lead' });
    const detail = await request(app).get(`/api/crm/clients/${client.body.data.id}/detail`).set('Cookie', agent);
    expect(detail.status).toBe(200);
    expect(detail.body.data.leads).toHaveLength(1);
    expect(detail.body.data.leads[0].name).toBe('Test Lead');
  });

  it('assignees are scoped to own network; Super Admin sees all', async () => {
    const agent = await agentCookie();
    const agentList = await request(app).get('/api/crm/assignees').set('Cookie', agent);
    expect(agentList.body.data.items.map((i: any) => i.id).sort()).toEqual([AGENT_ID, SUBAGENT_ID].sort());
    const sub = await subCookie();
    const subList = await request(app).get('/api/crm/assignees').set('Cookie', sub);
    expect(subList.body.data.items.map((i: any) => i.id)).toEqual([SUBAGENT_ID]);
    const adminList = await request(app).get('/api/crm/assignees').set('Cookie', await adminCookie());
    expect(adminList.body.data.items).toHaveLength(4);
  });

  it('task assignee must be inside the actor network', async () => {
    const agent = await agentCookie();
    const client = await request(app).post('/api/crm/clients').set('Cookie', agent).send(clientInput);
    const project = await request(app).post('/api/crm/projects').set('Cookie', agent)
      .send({ name: 'Project X', clientId: client.body.data.id });
    expect(project.status).toBe(201);
    expect((await request(app).post('/api/crm/tasks').set('Cookie', agent)
      .send({ projectId: project.body.data.id, title: 'Task X', assigneeId: OTHER_AGENT_ID })).status).toBe(403);
    expect((await request(app).post('/api/crm/tasks').set('Cookie', agent)
      .send({ projectId: project.body.data.id, title: 'Task X', assigneeId: SUBAGENT_ID })).status).toBe(201);
  });

  it('ownerId-only record is listable and gettable in scope, hidden outside', async () => {
    db.collection('crm_leads').docs.push({
      _id: '777777777777777777777777', reference: 'LD-OWNER', name: 'Owner Lead', email: 'owner@example.com',
      status: 'new', source: 'manual', assignedAgentId: null, assignedSubAgentId: null, ownerId: AGENT_ID,
      createdAt: new Date(), updatedAt: new Date(),
    });
    const agent = await agentCookie();
    const list = await request(app).get('/api/crm/leads').set('Cookie', agent);
    expect(list.body.data.total).toBe(1);
    expect((await request(app).get('/api/crm/leads/777777777777777777777777').set('Cookie', agent)).status).toBe(200);
    const other = await otherCookie();
    expect((await request(app).get('/api/crm/leads/777777777777777777777777').set('Cookie', other)).status).toBe(404);
  });
});

describe('Soft-delete exclusion and double-convert guard', () => {
  it('deleted lead/client/service/project/proposal vanish from list, get, update, activity', async () => {
    const agent = await agentCookie();
    const admin = await adminCookie();
    const lead = await request(app).post('/api/crm/leads').set('Cookie', agent).send(leadInput);
    const client = await request(app).post('/api/crm/clients').set('Cookie', agent).send(clientInput);
    const project = await request(app).post('/api/crm/projects').set('Cookie', agent)
      .send({ name: 'Project X', clientId: client.body.data.id });
    const proposal = await request(app).post('/api/crm/proposals').set('Cookie', agent).send(proposalInput);
    const service = await request(app).post('/api/crm/services').set('Cookie', admin).send(serviceInput);

    expect((await request(app).delete(`/api/crm/leads/${lead.body.data.id}`).set('Cookie', agent)).status).toBe(200);
    expect((await request(app).get(`/api/crm/leads/${lead.body.data.id}`).set('Cookie', agent)).status).toBe(404);
    expect((await request(app).patch(`/api/crm/leads/${lead.body.data.id}`).set('Cookie', agent).send({ company: 'X' })).status).toBe(404);
    expect((await request(app).post(`/api/crm/leads/${lead.body.data.id}/convert`).set('Cookie', agent)).status).toBe(404);
    expect((await request(app).get('/api/crm/leads').set('Cookie', agent)).body.data.total).toBe(0);
    const overview = await request(app).get('/api/crm/overview').set('Cookie', agent);
    expect(overview.body.data.leads.total).toBe(0);
    expect(overview.body.data.leads.lost).toBe(0);

    expect((await request(app).delete(`/api/crm/projects/${project.body.data.id}`).set('Cookie', agent)).status).toBe(200);
    expect((await request(app).get(`/api/crm/projects/${project.body.data.id}`).set('Cookie', agent)).status).toBe(404);
    expect((await request(app).get(`/api/crm/projects/${project.body.data.id}/activity`).set('Cookie', agent)).status).toBe(404);
    expect((await request(app).get('/api/crm/projects').set('Cookie', agent)).body.data.total).toBe(0);

    expect((await request(app).delete(`/api/crm/proposals/${proposal.body.data.id}`).set('Cookie', agent)).status).toBe(200);
    expect((await request(app).get(`/api/crm/proposals/${proposal.body.data.id}`).set('Cookie', agent)).status).toBe(404);
    expect((await request(app).get('/api/crm/proposals').set('Cookie', agent)).body.data.total).toBe(0);

    expect((await request(app).delete(`/api/crm/clients/${client.body.data.id}`).set('Cookie', agent)).status).toBe(200);
    expect((await request(app).get(`/api/crm/clients/${client.body.data.id}`).set('Cookie', agent)).status).toBe(404);
    expect((await request(app).get('/api/crm/clients').set('Cookie', agent)).body.data.total).toBe(0);

    expect((await request(app).delete(`/api/crm/services/${service.body.data.id}`).set('Cookie', admin)).status).toBe(200);
    expect((await request(app).get(`/api/crm/services/${service.body.data.id}`).set('Cookie', admin)).status).toBe(404);
    expect((await request(app).get('/api/crm/services').set('Cookie', admin)).body.data.total).toBe(0);
  });

  it('converting twice does not duplicate the client', async () => {
    const agent = await agentCookie();
    const lead = await request(app).post('/api/crm/leads').set('Cookie', agent).send(leadInput);
    expect((await request(app).post(`/api/crm/leads/${lead.body.data.id}/convert`).set('Cookie', agent)).status).toBe(201);
    const again = await request(app).post(`/api/crm/leads/${lead.body.data.id}/convert`).set('Cookie', agent);
    expect(again.status).toBe(409);
    expect(db.collection('crm_clients').docs).toHaveLength(1);
  });
});
