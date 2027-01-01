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
  db.collection('partner_accounts').docs.push({ _id: AGENT_ID, name: 'Agent One', email: 'agent@example.com', normalizedEmail: 'agent@example.com', role: 'agent', status: 'active', passwordHash: await hash('AgentPass123'), accountReference: 'TS-AG-001', applicantType: 'individual', partnershipCategory: 'agency-referral' });
  db.collection('partner_accounts').docs.push({ _id: SUBAGENT_ID, name: 'Sub Agent One', email: 'sub@example.com', normalizedEmail: 'sub@example.com', role: 'sub_agent', status: 'active', passwordHash: await hash('SubPass123'), parentAgentId: AGENT_ID, accountReference: 'TS-SB-001', applicantType: 'individual', partnershipCategory: 'agency-referral' });
  db.collection('partner_accounts').docs.push({ _id: OTHER_AGENT_ID, name: 'Other Agent', email: 'other@example.com', normalizedEmail: 'other@example.com', role: 'agent', status: 'active', passwordHash: await hash('OtherPass123'), accountReference: 'TS-AG-002', applicantType: 'company', partnershipCategory: 'white-label' });
  db.collection('role_permissions').docs.push({ role: 'agent', overrides: { leads: { delete: true }, clients: { delete: true }, projects: { create: true, delete: true }, proposals: { delete: true } } });

  setDatabaseOverride(db as unknown as any);
});

beforeEach(async () => {
  resetAuthRateLimit();
  db.collection('partnership_admin_sessions').docs.length = 0;
  db.collection('partner_sessions').docs.length = 0;
  db.collection('partnership_audit_events').docs.length = 0;
  db.collection('crm_leads').docs.length = 0;
  db.collection('crm_lead_activity').docs.length = 0;
  db.collection('crm_clients').docs.length = 0;
  db.collection('crm_services').docs.length = 0;
  db.collection('crm_projects').docs.length = 0;
  db.collection('crm_tasks').docs.length = 0;
  db.collection('crm_project_activity').docs.length = 0;
  db.collection('crm_proposals').docs.length = 0;
  db.collection('role_permissions').docs = db.collection('role_permissions').docs.filter((d) => d.role === 'sub_agent' || d.role === 'agent');
  db.collection('partner_accounts').docs.forEach((d) => { d.status = 'active'; d.permissionOverrides = undefined; });
});

async function login(email: string, password: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.headers['set-cookie'][0].split(';')[0];
}
function adminCookie() { return login('super@example.com', 'ValidPass123'); }
function agentCookie() { return login('agent@example.com', 'AgentPass123'); }
function subAgentCookie() { return login('sub@example.com', 'SubPass123'); }
function otherAgentCookie() { return login('other@example.com', 'OtherPass123'); }

const leadInput = { name: 'Test Lead', email: 'lead@example.com', phone: '+1234567890', company: 'Acme', country: 'US', source: 'website', estimatedValue: 5000, currency: 'USD' };
const clientInput = { name: 'Test Client', email: 'client@example.com', company: 'Acme Corp', country: 'US', address: '1 Main St', source: 'referral' };
const serviceInput = { name: 'SEO Retainer', description: 'Monthly SEO', category: 'Marketing', pricingModel: 'monthly', price: 1500, currency: 'USD' };
const projectInput = { name: 'Website Revamp', clientId: '', serviceIds: [], description: 'Rebuild', status: 'active', progress: 25, milestones: [{ name: 'Kickoff', status: 'completed', progress: 100 }] };
const proposalInput = { title: 'Website Proposal', amount: 8000, currency: 'USD', status: 'draft' };

describe('CRM Leads & Clients (mock DB)', () => {
  it('requires authentication for CRM endpoints', async () => {
    const res = await request(app).get('/api/crm/leads');
    expect(res.status).toBe(401);
  });

  it('super admin creates a lead and lists it with activity', async () => {
    const cookie = await adminCookie();
    const created = await request(app).post('/api/crm/leads').set('Cookie', cookie).send(leadInput);
    expect(created.status).toBe(201);
    expect(created.body.data.reference).toMatch(/^LD-/);
    expect(created.body.data.status).toBe('new');
    const list = await request(app).get('/api/crm/leads').set('Cookie', cookie);
    expect(list.status).toBe(200);
    expect(list.body.data.total).toBe(1);
    expect(list.body.data.items[0].activity[0].type).toBe('created');
  });

  it('agent creates an assigned lead; sub-agent sees only owned records', async () => {
    const agent = await agentCookie();
    const created = await request(app).post('/api/crm/leads').set('Cookie', agent).send({ ...leadInput, assignedSubAgentId: SUBAGENT_ID });
    expect(created.status).toBe(201);
    expect(created.body.data.assignedAgentId).toBe(AGENT_ID);
    const sub = await subAgentCookie();
    const list = await request(app).get('/api/crm/leads').set('Cookie', sub);
    expect(list.status).toBe(200);
    expect(list.body.data.total).toBe(1);
    const other = await otherAgentCookie();
    const otherList = await request(app).get('/api/crm/leads').set('Cookie', other);
    expect(otherList.body.data.total).toBe(0);
    const cross = await request(app).get(`/api/crm/leads/${created.body.data.id}`).set('Cookie', other);
    expect(cross.status).toBe(404);
  });

  it('agent cannot assign a lead to another agent', async () => {
    const agent = await agentCookie();
    const res = await request(app).post('/api/crm/leads').set('Cookie', agent).send({ ...leadInput, assignedAgentId: OTHER_AGENT_ID });
    expect(res.status).toBe(403);
  });

  it('moves pipeline stages and rejects an invalid stage', async () => {
    const agent = await agentCookie();
    const created = await request(app).post('/api/crm/leads').set('Cookie', agent).send(leadInput);
    const moved = await request(app).post(`/api/crm/leads/${created.body.data.id}/stage`).set('Cookie', agent).send({ from: 'new', to: 'qualified' });
    expect(moved.status).toBe(200);
    expect(moved.body.data.status).toBe('qualified');
    const invalid = await request(app).post(`/api/crm/leads/${created.body.data.id}/stage`).set('Cookie', agent).send({ from: 'new', to: 'archived' });
    expect(invalid.status).toBe(400);
  });

  it('schedules a follow-up and exposes it in overview', async () => {
    const agent = await agentCookie();
    const created = await request(app).post('/api/crm/leads').set('Cookie', agent).send(leadInput);
    const due = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const follow = await request(app).post(`/api/crm/leads/${created.body.data.id}/follow-up`).set('Cookie', agent).send({ dueAt: due, note: 'Call the client' });
    expect(follow.status).toBe(200);
    expect(follow.body.data.nextFollowUpAt).toBe(due);
    const overview = await request(app).get('/api/crm/overview').set('Cookie', agent);
    expect(overview.status).toBe(200);
    expect(overview.body.data.leads.followUpsDue).toBe(1);
    expect(overview.body.data.upcomingFollowUps).toHaveLength(1);
  });

  it('converts a lead into a client and marks the lead project_started', async () => {
    const agent = await agentCookie();
    const created = await request(app).post('/api/crm/leads').set('Cookie', agent).send(leadInput);
    const converted = await request(app).post(`/api/crm/leads/${created.body.data.id}/convert`).set('Cookie', agent);
    expect(converted.status).toBe(201);
    expect(converted.body.data.lead.status).toBe('project_started');
    expect(converted.body.data.client.email).toBe('lead@example.com');
    expect(db.collection('crm_clients').docs).toHaveLength(1);
    expect(db.collection('activation_invitations').docs).toHaveLength(0);
  });

  it('deactivates a lead (delete) and hides it from the active pipeline count', async () => {
    const agent = await agentCookie();
    const created = await request(app).post('/api/crm/leads').set('Cookie', agent).send(leadInput);
    const removed = await request(app).delete(`/api/crm/leads/${created.body.data.id}`).set('Cookie', agent);
    expect(removed.status).toBe(200);
    const overview = await request(app).get('/api/crm/overview').set('Cookie', agent);
    expect(overview.body.data.leads.open).toBe(0);
  });

  it('creates, updates, and deactivates a client with ownership isolation', async () => {
    const agent = await agentCookie();
    const created = await request(app).post('/api/crm/clients').set('Cookie', agent).send(clientInput);
    expect(created.status).toBe(201);
    const patched = await request(app).patch(`/api/crm/clients/${created.body.data.id}`).set('Cookie', agent).send({ company: 'Acme International' });
    expect(patched.status).toBe(200);
    expect(patched.body.data.company).toBe('Acme International');
    const detail = await request(app).get(`/api/crm/clients/${created.body.data.id}/detail`).set('Cookie', agent);
    expect(detail.status).toBe(200);
    expect(detail.body.data.projects).toEqual([]);
    const other = await otherAgentCookie();
    const cross = await request(app).get(`/api/crm/clients/${created.body.data.id}`).set('Cookie', other);
    expect(cross.status).toBe(404);
    const removed = await request(app).delete(`/api/crm/clients/${created.body.data.id}`).set('Cookie', agent);
    expect(removed.status).toBe(200);
    const list = await request(app).get('/api/crm/clients?status=active').set('Cookie', agent);
    expect(list.body.data.total).toBe(0);
  });

  it('filters leads by search, source, and stage', async () => {
    const agent = await agentCookie();
    await request(app).post('/api/crm/leads').set('Cookie', agent).send(leadInput);
    await request(app).post('/api/crm/leads').set('Cookie', agent).send({ ...leadInput, name: 'Referral Lead', email: 'referral@example.com', source: 'referral' });
    const searched = await request(app).get('/api/crm/leads?q=Referral').set('Cookie', agent);
    expect(searched.body.data.total).toBe(1);
    const bySource = await request(app).get('/api/crm/leads?source=referral').set('Cookie', agent);
    expect(bySource.body.data.total).toBe(1);
    const byStage = await request(app).get('/api/crm/leads?stage=new').set('Cookie', agent);
    expect(byStage.body.data.total).toBe(2);
  });

  it('enforces default sub-agent permissions and grants them via role overrides', async () => {
    const sub = await subAgentCookie();
    const denied = await request(app).post('/api/crm/leads').set('Cookie', sub).send(leadInput);
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('PERMISSION_DENIED');
    const readable = await request(app).get('/api/crm/leads').set('Cookie', sub);
    expect(readable.status).toBe(200);
    db.collection('role_permissions').docs.push({ role: 'sub_agent', overrides: { leads: { create: true } } });
    const allowed = await request(app).post('/api/crm/leads').set('Cookie', sub).send(leadInput);
    expect(allowed.status).toBe(201);
    expect(allowed.body.data.assignedSubAgentId).toBe(SUBAGENT_ID);
  });

  it('assigns a lead and records the assignment activity', async () => {
    const agent = await agentCookie();
    const created = await request(app).post('/api/crm/leads').set('Cookie', agent).send(leadInput);
    const assigned = await request(app).post(`/api/crm/leads/${created.body.data.id}/assign`).set('Cookie', agent).send({ assignedAgentId: AGENT_ID, assignedSubAgentId: SUBAGENT_ID });
    expect(assigned.status).toBe(200);
    expect(assigned.body.data.assignedSubAgentId).toBe(SUBAGENT_ID);
    const detail = await request(app).get(`/api/crm/leads/${created.body.data.id}`).set('Cookie', agent);
    expect(detail.body.data.activity.some((item: { type: string }) => item.type === 'assignment')).toBe(true);
  });
});

describe('CRM Services catalog (mock DB)', () => {
  it('creates, lists, updates, and deactivates services', async () => {
    const admin = await adminCookie();
    const created = await request(app).post('/api/crm/services').set('Cookie', admin).send(serviceInput);
    expect(created.status).toBe(201);
    expect(created.body.data.pricingModel).toBe('monthly');
    const patched = await request(app).patch(`/api/crm/services/${created.body.data.id}`).set('Cookie', admin).send({ price: 1800, status: 'inactive' });
    expect(patched.status).toBe(200);
    expect(patched.body.data.price).toBe(1800);
    const list = await request(app).get('/api/crm/services?status=inactive').set('Cookie', admin);
    expect(list.body.data.total).toBe(1);
    const removed = await request(app).delete(`/api/crm/services/${created.body.data.id}`).set('Cookie', admin);
    expect(removed.status).toBe(200);
  });

  it('rejects invalid service prices and pricing models', async () => {
    const admin = await adminCookie();
    const invalid = await request(app).post('/api/crm/services').set('Cookie', admin).send({ ...serviceInput, price: -5 });
    expect(invalid.status).toBe(400);
    const invalidModel = await request(app).post('/api/crm/services').set('Cookie', admin).send({ ...serviceInput, pricingModel: 'barter' });
    expect(invalidModel.status).toBe(400);
  });

  it('allows agents to view the catalog but not create services', async () => {
    const agent = await agentCookie();
    const view = await request(app).get('/api/crm/services').set('Cookie', agent);
    expect(view.status).toBe(200);
    const create = await request(app).post('/api/crm/services').set('Cookie', agent).send(serviceInput);
    expect(create.status).toBe(403);
  });
});

describe('CRM Projects, Tasks, Milestones, Proposals (mock DB)', () => {
  async function seedClient(cookie: string) {
    const created = await request(app).post('/api/crm/clients').set('Cookie', cookie).send(clientInput);
    expect(created.status).toBe(201);
    return created.body.data.id as string;
  }

  it('creates a project with milestones and isolates it by ownership', async () => {
    const agent = await agentCookie();
    const clientId = await seedClient(agent);
    const created = await request(app).post('/api/crm/projects').set('Cookie', agent).send({ ...projectInput, clientId });
    expect(created.status).toBe(201);
    expect(created.body.data.clientName).toBe('Test Client');
    expect(created.body.data.milestones).toHaveLength(1);
    const other = await otherAgentCookie();
    const cross = await request(app).get(`/api/crm/projects/${created.body.data.id}`).set('Cookie', other);
    expect(cross.status).toBe(404);
    const list = await request(app).get('/api/crm/projects').set('Cookie', other);
    expect(list.body.data.total).toBe(0);
  });

  it('updates project progress, status, and milestones', async () => {
    const agent = await agentCookie();
    const clientId = await seedClient(agent);
    const created = await request(app).post('/api/crm/projects').set('Cookie', agent).send({ ...projectInput, clientId });
    const patched = await request(app).patch(`/api/crm/projects/${created.body.data.id}`).set('Cookie', agent).send({ progress: 60, status: 'on_hold', milestones: [{ name: 'Design', status: 'in_progress', progress: 50 }] });
    expect(patched.status).toBe(200);
    expect(patched.body.data.progress).toBe(60);
    expect(patched.body.data.status).toBe('on_hold');
    expect(patched.body.data.milestones[0].name).toBe('Design');
  });

  it('creates and updates a task; blocks invalid assignees', async () => {
    const agent = await agentCookie();
    const clientId = await seedClient(agent);
    const project = await request(app).post('/api/crm/projects').set('Cookie', agent).send({ ...projectInput, clientId });
    const projectId = project.body.data.id;
    const task = await request(app).post('/api/crm/tasks').set('Cookie', agent).send({ projectId, title: 'Build homepage', priority: 'high', assigneeId: SUBAGENT_ID });
    expect(task.status).toBe(201);
    expect(task.body.data.status).toBe('todo');
    const patched = await request(app).patch(`/api/crm/tasks/${task.body.data.id}`).set('Cookie', agent).send({ status: 'done' });
    expect(patched.status).toBe(200);
    expect(patched.body.data.status).toBe('done');
    const badAssignee = await request(app).post('/api/crm/tasks').set('Cookie', agent).send({ projectId, title: 'Bad assignee', assigneeId: 'aaaaaaaaaaaaaaaaaaaaaaaa' });
    expect(badAssignee.status).toBe(400);
  });

  it('adds project notes and exposes project activity', async () => {
    const agent = await agentCookie();
    const clientId = await seedClient(agent);
    const project = await request(app).post('/api/crm/projects').set('Cookie', agent).send({ ...projectInput, clientId });
    const projectId = project.body.data.id;
    const note = await request(app).post(`/api/crm/projects/${projectId}/notes`).set('Cookie', agent).send({ note: 'Client approved the wireframes.' });
    expect(note.status).toBe(201);
    const activity = await request(app).get(`/api/crm/projects/${projectId}/activity`).set('Cookie', agent);
    expect(activity.status).toBe(200);
    expect(activity.body.data.items.some((item: { type: string }) => item.type === 'note')).toBe(true);
    const empty = await request(app).post(`/api/crm/projects/${projectId}/notes`).set('Cookie', agent).send({ note: '   ' });
    expect(empty.status).toBe(400);
  });

  it('creates, updates, and closes proposals with linked client data', async () => {
    const agent = await agentCookie();
    const clientId = await seedClient(agent);
    const created = await request(app).post('/api/crm/proposals').set('Cookie', agent).send({ ...proposalInput, clientId });
    expect(created.status).toBe(201);
    expect(created.body.data.reference).toMatch(/^QT-/);
    const patched = await request(app).patch(`/api/crm/proposals/${created.body.data.id}`).set('Cookie', agent).send({ status: 'sent', amount: 9500 });
    expect(patched.status).toBe(200);
    expect(patched.body.data.status).toBe('sent');
    const list = await request(app).get('/api/crm/proposals?status=sent').set('Cookie', agent);
    expect(list.body.data.total).toBe(1);
    const removed = await request(app).delete(`/api/crm/proposals/${created.body.data.id}`).set('Cookie', agent);
    expect(removed.status).toBe(200);
  });

  it('blocks sub-agent proposal creation for another owner', async () => {
    const sub = await subAgentCookie();
    const res = await request(app).post('/api/crm/proposals').set('Cookie', sub).send({ ...proposalInput, assignedAgentId: OTHER_AGENT_ID });
    expect(res.status).toBe(403);
  });

  it('returns an overview with real database counts', async () => {
    const agent = await agentCookie();
    await request(app).post('/api/crm/leads').set('Cookie', agent).send(leadInput);
    await seedClient(agent);
    const overview = await request(app).get('/api/crm/overview').set('Cookie', agent);
    expect(overview.status).toBe(200);
    expect(overview.body.data.leads.total).toBe(1);
    expect(overview.body.data.clients.total).toBe(1);
    expect(overview.body.data.pipeline).toHaveLength(15);
  });
});
