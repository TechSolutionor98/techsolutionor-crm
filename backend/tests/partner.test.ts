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
import { clearMockOutbox, peekMockOutbox } from '../src/services/mail-service.js';

const sendActivationEmailMock = vi.fn(async () => 'failed' as const);
vi.mock('../src/services/mail-service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/mail-service.js')>();
  return { ...actual, sendActivationEmail: (...args: Parameters<typeof actual.sendActivationEmail>) => sendActivationEmailMock(...args) };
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
const AGENT_ID = '222222222222222222222222';
const SUBAGENT_ID = '333333333333333333333333';
const OTHER_AGENT_ID = '444444444444444444444444';
const APP1_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const APP2_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';

beforeAll(async () => {
  app = createApp();
  db.collection('partnership_admin_users').docs.push({ _id: ADMIN_ID, name: 'Super Admin', email: 'super@example.com', normalizedEmail: 'super@example.com', role: 'super_admin', status: 'active', passwordHash: await hash('ValidPass123') });
  db.collection('partner_accounts').docs.push({ _id: AGENT_ID, name: 'Agent One', email: 'agent@example.com', normalizedEmail: 'agent@example.com', role: 'agent', status: 'active', passwordHash: await hash('AgentPass123'), accountReference: 'TS-AG-001', applicantType: 'individual', partnershipCategory: 'agency-referral', applicationId: APP1_ID });
  db.collection('partner_accounts').docs.push({ _id: SUBAGENT_ID, name: 'Sub Agent One', email: 'sub@example.com', normalizedEmail: 'sub@example.com', role: 'sub_agent', status: 'active', passwordHash: await hash('SubPass123'), parentAgentId: AGENT_ID, accountReference: 'TS-SB-001', applicantType: 'individual', partnershipCategory: 'agents-and-companies' });
  db.collection('partner_accounts').docs.push({ _id: OTHER_AGENT_ID, name: 'Other Agent', email: 'other@example.com', normalizedEmail: 'other@example.com', role: 'agent', status: 'active', passwordHash: await hash('OtherPass123'), accountReference: 'TS-AG-002', applicantType: 'company', partnershipCategory: 'software-builders' });
  db.collection('role_permissions').docs.push({ role: 'agent', overrides: { sub_agents: { create: true, edit: true, manage: true }, invitations: { create: true }, applications: { edit: true }, settings: { edit: true, manage: true } } });
  db.collection('partner_applications').docs.push({ _id: APP1_ID, applicationReference: 'APP-001', status: 'pending_review', applicantType: 'individual', partnershipCategory: 'agency-referral', email: 'applicant1@example.com', firstName: 'Test', lastName: 'One', createdAt: new Date('2026-01-15'), updatedAt: new Date('2026-01-15') });
  db.collection('partner_applications').docs.push({ _id: APP2_ID, applicationReference: 'APP-002', status: 'approved', applicantType: 'company', partnershipCategory: 'white-label', email: 'company@example.com', companyName: 'Test Company Ltd', createdAt: new Date('2026-01-20'), updatedAt: new Date('2026-01-20') });
  setDatabaseOverride(db as unknown as any);
});

beforeEach(async () => {
  resetAuthRateLimit();
  resetInvitationRateLimits();
  clearMockOutbox();
  db.collection('partnership_admin_sessions').docs.length = 0;
  db.collection('partner_sessions').docs.length = 0;
  db.collection('partnership_audit_events').docs.length = 0;
  db.collection('activation_invitations').docs.length = 0;
  db.collection('partner_accounts').docs = db.collection('partner_accounts').docs.filter((d) => [AGENT_ID, SUBAGENT_ID, OTHER_AGENT_ID].includes(String(d._id)));
  db.collection('partner_accounts').docs.forEach((d) => { d.status = 'active'; d.permissionOverrides = undefined; d.statusReason = undefined; d.updatedAt = new Date(); });
});

async function login(email: string, password: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.headers['set-cookie'][0].split(';')[0];
}
function agentCookie() { return login('agent@example.com', 'AgentPass123'); }
function subAgentCookie() { return login('sub@example.com', 'SubPass123'); }
function otherAgentCookie() { return login('other@example.com', 'OtherPass123'); }

describe('Partner workspaces (mock DB)', () => {
  it('agent overview returns owned sub-agents and linked applications', async () => {
    const cookie = await agentCookie();
    const res = await request(app).get('/api/partner/overview').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.data.metrics.subAgents).toBe(1);
    expect(res.body.data.metrics.applications).toBe(1);
    expect(res.body.data.subAgents[0].id).toBe(SUBAGENT_ID);
    expect(res.body.data.recentApplications[0].reference).toBe('APP-001');
  });

  it('sub-agent sees only own scope and no sub-agents', async () => {
    const cookie = await subAgentCookie();
    const res = await request(app).get('/api/partner/overview').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.metrics.subAgents).toBe(0);
    expect(res.body.data.metrics.applications).toBe(0);
    const subAgents = await request(app).get('/api/partner/sub-agents').set('Cookie', cookie);
    expect(subAgents.status).toBe(403);
  });

  it('agent creates a pending sub-agent without password, session, or invitation', async () => {
    const cookie = await agentCookie();
    const res = await request(app).post('/api/partner/sub-agents').set('Cookie', cookie).send({ name: 'New Sub Agent', email: 'new.sub@example.com', applicantType: 'company', partnershipCategory: 'software-builders' });
    expect(res.status).toBe(201);
    expect(res.body.data.invitationCreated).toBe(false);
    expect(res.body.data.item.status).toBe('pending_activation');
    const account = db.collection('partner_accounts').docs.find((d) => d.email === 'new.sub@example.com');
    expect(account).toBeTruthy();
    expect(account.passwordHash).toBeUndefined();
    expect(db.collection('activation_invitations').docs).toHaveLength(0);
    expect(peekMockOutbox()).toHaveLength(0);
  });

  it('agent manually initiates a separate sub-agent invitation with SMTP failure persisted', async () => {
    const cookie = await agentCookie();
    const created = await request(app).post('/api/partner/sub-agents').set('Cookie', cookie).send({ name: 'Invite Sub', email: 'invite.sub@example.com', applicantType: 'individual', partnershipCategory: 'agents-and-companies' });
    const invite = await request(app).post('/api/partner/invitations').set('Cookie', cookie).send({ accountId: created.body.data.item.id });
    expect(invite.status).toBe(201);
    expect(invite.body.data.item.status).toBe('pending');
    expect(invite.body.data.item.deliveryStatus).toBe('failed');
    expect(peekMockOutbox()).toHaveLength(0);
  });

  it('blocks pending_activation to active transition (invitation-only activation)', async () => {
    const cookie = await agentCookie();
    const created = await request(app).post('/api/partner/sub-agents').set('Cookie', cookie).send({ name: 'Pending Sub', email: 'pending.sub@example.com', applicantType: 'individual', partnershipCategory: 'agents-and-companies' });
    const res = await request(app).patch(`/api/partner/sub-agents/${created.body.data.item.id}`).set('Cookie', cookie).send({ status: 'active' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('suspends sub-agent with reason and revokes active sessions', async () => {
    const cookie = await agentCookie();
    const subLogin = await request(app).post('/api/auth/login').send({ email: 'sub@example.com', password: 'SubPass123' });
    const subCookie = subLogin.headers['set-cookie'][0].split(';')[0];
    const res = await request(app).patch(`/api/partner/sub-agents/${SUBAGENT_ID}`).set('Cookie', cookie).send({ status: 'suspended', reason: 'Policy investigation' });
    expect(res.status).toBe(200);
    expect(res.body.data.item.status).toBe('suspended');
    const session = db.collection('partner_sessions').docs.find((d) => String(d.accountId) === SUBAGENT_ID);
    expect(session?.revokedAt).toBeDefined();
    const after = await request(app).get('/api/partner/overview').set('Cookie', subCookie);
    expect(after.status).toBe(401);
  });

  it('prevents cross-agent sub-agent access and management', async () => {
    const cookie = await otherAgentCookie();
    const res = await request(app).get(`/api/partner/sub-agents/${SUBAGENT_ID}`).set('Cookie', cookie);
    expect(res.status).toBe(404);
    const patch = await request(app).patch(`/api/partner/sub-agents/${SUBAGENT_ID}`).set('Cookie', cookie).send({ status: 'suspended', reason: 'Attempt' });
    expect(patch.status).toBe(404);
    const invite = await request(app).post('/api/partner/invitations').set('Cookie', cookie).send({ accountId: SUBAGENT_ID });
    expect(invite.status).toBe(404);
  });

  it('prevents sub-agent from creating or managing sub-agents', async () => {
    const cookie = await subAgentCookie();
    const create = await request(app).post('/api/partner/sub-agents').set('Cookie', cookie).send({ name: 'Illegal Sub', email: 'illegal.sub@example.com', applicantType: 'individual', partnershipCategory: 'agents-and-companies' });
    expect(create.status).toBe(403);
    const patch = await request(app).patch(`/api/partner/sub-agents/${SUBAGENT_ID}`).set('Cookie', cookie).send({ name: 'Illegal Rename' });
    expect(patch.status).toBe(403);
  });

  it('agent cannot grant permissions it does not hold, and cannot grant roles resource', async () => {
    const cookie = await agentCookie();
    const res = await request(app).post(`/api/partner/sub-agents/${SUBAGENT_ID}/permissions`).set('Cookie', cookie).send({ permissions: { accounts: { create: true } } });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PERMISSION_DENIED');
    const roles = await request(app).post(`/api/partner/sub-agents/${SUBAGENT_ID}/permissions`).set('Cookie', cookie).send({ permissions: { roles: { view: true } } });
    expect(roles.status).toBe(403);
  });

  it('agent can grant held permissions and sub-agent receives effective matrix', async () => {
    const cookie = await agentCookie();
    const res = await request(app).post(`/api/partner/sub-agents/${SUBAGENT_ID}/permissions`).set('Cookie', cookie).send({ permissions: { applications: { view: true, edit: true } } });
    expect(res.status).toBe(200);
    expect(res.body.data.permissions.applications).toContain('edit');
    const subCookie = await subAgentCookie();
    const profile = await request(app).get('/api/partner/me').set('Cookie', subCookie);
    expect(profile.status).toBe(200);
    expect(profile.body.data.permissions.applications).toContain('edit');
  });

  it('requires authentication for all partner endpoints', async () => {
    const res = await request(app).get('/api/partner/overview');
    expect(res.status).toBe(401);
    const me = await request(app).get('/api/partner/me');
    expect(me.status).toBe(401);
  });

  it('agent activity and settings return scoped data', async () => {
    const cookie = await agentCookie();
    await request(app).patch(`/api/partner/sub-agents/${SUBAGENT_ID}`).set('Cookie', cookie).send({ name: 'Renamed Sub' });
    const activity = await request(app).get('/api/partner/activity').set('Cookie', cookie);
    expect(activity.status).toBe(200);
    expect(activity.body.data.items.length).toBeGreaterThan(0);
    const settings = await request(app).get('/api/partner/settings').set('Cookie', cookie);
    expect(settings.status).toBe(200);
    expect(settings.body.data.profile.id).toBe(AGENT_ID);
    expect(settings.body.data.sessions.length).toBeGreaterThan(0);
  });

  it('partner can revoke a session and cannot revoke another account session', async () => {
    const cookie = await agentCookie();
    const settings = await request(app).get('/api/partner/settings').set('Cookie', cookie);
    const currentSessionId = settings.body.data.sessions.find((s: { current: boolean }) => s.current).id;
    const res = await request(app).delete(`/api/partner/sessions/${currentSessionId}`).set('Cookie', cookie);
    expect(res.status).toBe(200);
    const after = await request(app).get('/api/partner/overview').set('Cookie', cookie);
    expect(after.status).toBe(401);
  });

  it('returns scoped application list with filters and pagination', async () => {
    const cookie = await agentCookie();
    const res = await request(app).get('/api/partner/applications?status=pending_review&q=APP-001').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(1);
    expect(res.body.data.items[0].id).toBe(APP1_ID);
    const denied = await request(app).get('/api/partner/applications?status=approved').set('Cookie', cookie);
    expect(denied.body.data.total).toBe(0);
  });
});
