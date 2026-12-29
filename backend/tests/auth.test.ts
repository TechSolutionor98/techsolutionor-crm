import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { createApp } from '../src/app.js';
import { setDatabaseOverride } from '../src/config/database.js';
import { MockDb } from './mock-db.js';
import './setup.js';

const scryptAsync = promisify(scrypt) as (password: string, salt: string, keylen: number, options: Record<string, number>) => Promise<Buffer>;

async function hash(password: string): Promise<string> {
  const salt = 'a'.repeat(32);
  const buf = await scryptAsync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 });
  return `scrypt$N=16384,r=8,p=1$${salt}$${buf.toString('hex')}`;
}

let app: ReturnType<typeof createApp>;
const db = new MockDb();

beforeAll(async () => {
  app = createApp();
  const adminId = '111111111111111111111111';
  const partnerId = '222222222222222222222222';
  db.collection('partnership_admin_users').docs.push({ _id: adminId, name: 'Super Admin', email: 'super@example.com', normalizedEmail: 'super@example.com', role: 'super_admin', status: 'active', passwordHash: await hash('ValidPass123') });
  db.collection('partner_accounts').docs.push({ _id: partnerId, name: 'Agent One', email: 'agent@example.com', normalizedEmail: 'agent@example.com', role: 'agent', status: 'active', passwordHash: await hash('AgentPass123') });
  setDatabaseOverride(db as unknown as any);
});

beforeEach(() => {
  db.collection('partnership_admin_sessions').docs.length = 0;
  db.collection('partner_sessions').docs.length = 0;
  db.collection('partnership_audit_events').docs.length = 0;
});

describe('Super Admin authentication (mock DB)', () => {
  it('rejects invalid credentials', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'super@example.com', password: 'WrongPass123' });
    expect(res.status).toBe(401);
    expect(res.body.ok).toBe(false);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(res.body.error.message.toLowerCase()).not.toContain('password hash');
  });

  it('logs in valid Super Admin with HttpOnly cookie', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'super@example.com', password: 'ValidPass123' });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.data.user.role).toBe('super_admin');
    const cookieHeader = res.headers['set-cookie'][0];
    expect(cookieHeader).toContain('HttpOnly');
    expect(cookieHeader).toContain('partnership_admin_session=');
  });

  it('issues the admin session cookie with an 8-hour Max-Age (28800 seconds)', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'super@example.com', password: 'ValidPass123' });
    expect(res.status).toBe(200);
    const cookieHeader = res.headers['set-cookie'][0] as string;
    const maxAge = /Max-Age=(\d+)/i.exec(cookieHeader)?.[1];
    expect(maxAge).toBe('28800');
  });

  it('rejects anonymous access to protected route', async () => {
    const res = await request(app).get('/api/auth/admin-only');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects partner session on Super Admin route', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: 'agent@example.com', password: 'AgentPass123' });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const res = await request(app).get('/api/auth/admin-only').set('Cookie', cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('logs out and revokes the session', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: 'super@example.com', password: 'ValidPass123' });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const sessionCookie = login.headers['set-cookie'][0];
    const logout = await request(app).post('/api/auth/logout').set('Cookie', cookie);
    expect(logout.status).toBe(200);
    const sessionDoc = db.collection('partnership_admin_sessions').docs[0];
    expect(sessionDoc.revokedAt).toBeDefined();
    const after = await request(app).get('/api/auth/session').set('Cookie', cookie);
    expect(after.status).toBe(401);
    expect(sessionCookie).toContain('HttpOnly');
  });

  it('rejects expired sessions', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: 'super@example.com', password: 'ValidPass123' });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    db.collection('partnership_admin_sessions').docs[0].expiresAt = new Date(Date.now() - 1000);
    const res = await request(app).get('/api/auth/admin-only').set('Cookie', cookie);
    expect(res.status).toBe(401);
  });

  it('rejects suspended admin accounts', async () => {
    const admin = db.collection('partnership_admin_users').docs[0];
    admin.status = 'suspended';
    const res = await request(app).post('/api/auth/login').send({ email: 'super@example.com', password: 'ValidPass123' });
    expect(res.status).toBe(401);
    admin.status = 'active';
  });

  it('rejects disabled partner accounts at login', async () => {
    const partner = db.collection('partner_accounts').docs[0];
    partner.status = 'disabled';
    const res = await request(app).post('/api/auth/login').send({ email: 'agent@example.com', password: 'AgentPass123' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    partner.status = 'active';
  });


  it('rejects cross-origin login without CSRF token', async () => {
    const res = await request(app).post('/api/auth/login').set('Origin', 'https://evil.example.com').set('Host', 'localhost:5000').send({ email: 'super@example.com', password: 'ValidPass123' });
    expect([403, 500]).toContain(res.status);
  });
});

describe('Partner authentication and role isolation (mock DB)', () => {
  it('logs in agent and blocks partner from admin route', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: 'agent@example.com', password: 'AgentPass123' });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    expect(login.body.data.user.role).toBe('agent');
    const res = await request(app).get('/api/auth/admin-only').set('Cookie', cookie);
    expect(res.status).toBe(403);
  });

  it('allows partner-only route for agent', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: 'agent@example.com', password: 'AgentPass123' });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const res = await request(app).get('/api/auth/partner-only').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe('agent');
  });

  it('rejects Super Admin session from partner-only route', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: 'super@example.com', password: 'ValidPass123' });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const res = await request(app).get('/api/auth/partner-only').set('Cookie', cookie);
    expect(res.status).toBe(403);
  });

  it('blocks suspended partner session after login', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: 'agent@example.com', password: 'AgentPass123' });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const partner = db.collection('partner_accounts').docs[0];
    partner.status = 'suspended';
    const res = await request(app).get('/api/auth/partner-only').set('Cookie', cookie);
    expect(res.status).toBe(401);
    partner.status = 'active';
  });

  it('rejects website CMS session cookies (unknown session token)', async () => {
    const res = await request(app).get('/api/auth/admin-only').set('Cookie', 'techsolutionor_cms_session=anything');
    expect(res.status).toBe(401);
  });
});

describe('Activation and password reset token security (mock DB)', () => {
  it('rejects expired activation tokens and prevents replay', async () => {
    const accountId = '333333333333333333333333';
    const token = 'a'.repeat(64);
    const { hashToken } = await import('../src/utils/tokens.js');
    db.collection('partner_accounts').docs.push({ _id: accountId, name: 'Sub Agent', email: 'sub@example.com', normalizedEmail: 'sub@example.com', role: 'sub_agent', status: 'pending_activation' });
    db.collection('activation_invitations').docs.push({ _id: 'inv-1', accountId, tokenHash: hashToken(token), status: 'pending', expiresAt: new Date(Date.now() - 1000) });
    const res = await request(app).post('/api/auth/activate').send({ token, password: 'NewPass12345' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TOKEN');

    db.collection('activation_invitations').docs[0].expiresAt = new Date(Date.now() + 3600_000);
    db.collection('activation_invitations').docs[0].status = 'pending';
    const first = await request(app).post('/api/auth/activate').send({ token, password: 'NewPass12345' });
    expect(first.status).toBe(200);
    const second = await request(app).post('/api/auth/activate').send({ token, password: 'NewPass56789' });
    expect(second.status).toBe(400);
  });

  it('rejects invalid password reset tokens and prevents replay', async () => {
    const bad = await request(app).post('/api/auth/reset-password').send({ token: 'b'.repeat(64), password: 'NewPass12345' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_TOKEN');

    const token = 'c'.repeat(64);
    const { hashResetToken } = await import('../src/utils/tokens.js');
    db.collection('partnership_password_resets').docs.push({ _id: 'r1', subjectId: '111111111111111111111111', tokenHash: hashResetToken(token), status: 'pending', expiresAt: new Date(Date.now() + 3600_000) });
    const first = await request(app).post('/api/auth/reset-password').send({ token, password: 'ResetPass1234' });
    expect(first.status).toBe(200);
    const second = await request(app).post('/api/auth/reset-password').send({ token, password: 'ResetPass4567' });
    expect(second.status).toBe(400);
  });

  it('records audit events for auth activity', async () => {
    await request(app).post('/api/auth/login').send({ email: 'super@example.com', password: 'WrongPass1' });
    const audits = db.collection('partnership_audit_events').docs.filter((e) => e.action === 'admin_login_failed');
    expect(audits.length).toBeGreaterThan(0);
  });
});

describe('Login rate limiting (isolated shared bucket)', () => {
  it('returns 429 after repeated failed logins', async () => {
    for (let i = 0; i < 25; i++) {
      const res = await request(app).post('/api/auth/login').send({ email: 'ratelimit@example.com', password: 'wrong' });
      if (res.status === 429) { expect(res.body.error.code).toBe('RATE_LIMITED'); return; }
    }
    throw new Error('Expected 429');
  });
});