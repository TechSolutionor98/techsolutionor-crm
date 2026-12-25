require('@next/env').loadEnvConfig(process.cwd());
const { MongoClient, ObjectId } = require('mongodb');
const crypto = require('node:crypto');
const base = 'http://localhost:3010'; const email = 'phase04b.review@example.invalid'; const password = 'TempPhase04B-Review2026'; const cookieName = 'partnership_admin_session';
const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 }); let cookie = ''; let db; const out = {};
async function req(path, init = {}) { return fetch(base + path, { redirect: 'manual', ...init }); }
async function login() { const r = await req('/api/auth/login', { method: 'POST', headers: { origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) }); cookie = (r.headers.get('set-cookie') || '').split(';')[0]; return r; }
async function api(path, init = {}) { return req(path, { ...init, headers: { origin: base, cookie, ...(init.headers || {}) } }); }
(async () => { try {
  await client.connect(); db = client.db('techsolutionor_partnership_dev');
  out.login = (await login()).status === 200;
  let r = await api('/api/admin/overview'); let body = await r.json(); out.overviewConnected = r.status === 200 && typeof body.metrics?.totalApplications === 'number' && body.metrics.totalApplications >= 4;
  r = await api('/api/admin/applications?status=pending_review&limit=10'); body = await r.json(); out.applicationFilters = r.status === 200 && body.items.some((item) => item.reference === 'DEMO-APP-IND-001');
  const pending = body.items.find((item) => item.reference === 'DEMO-APP-IND-001');
  r = await api(`/api/admin/applications/${pending.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'approved' }) }); body = await r.json(); out.approvalWorks = r.status === 200 && body.accountCreated === false && body.invitationCreated === false;
  const approvedApp = await db.collection('partner_applications').findOne({ applicationReference: 'DEMO-APP-CMP-002' });
  r = await api('/api/admin/accounts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ applicationId: approvedApp._id.toString(), name: 'Northstar Systems Demo Account', email: 'northstar.demo@example.invalid', applicantType: 'company', partnershipCategory: 'technology-cloud', role: 'agent' }) }); body = await r.json(); out.manualAccountCreation = r.status === 201 && body.item?.status === 'pending_activation' && body.invitationCreated === false; const accountId = body.item?.id;
  r = await api('/api/admin/accounts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ applicationId: approvedApp._id.toString(), name: 'Duplicate Demo Account', email: 'northstar.demo@example.invalid', applicantType: 'company', partnershipCategory: 'technology-cloud', role: 'agent' }) }); out.duplicatePrevented = r.status === 409;
  r = await api('/api/admin/invitations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ accountId }) }); body = await r.json(); out.invitationRecordedNoEmail = r.status === 201 && body.item?.deliveryStatus === 'not_sent_development_transport' && !body.token;
  const invitationId = body.item?.id; r = await api(`/api/admin/invitations/${invitationId}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'revoke' }) }); out.invitationRevoked = r.status === 200;
  r = await api(`/api/admin/accounts/${accountId}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'suspended', reason: 'Verification suspension.' }) }); out.suspensionWorks = r.status === 200 && (await r.json()).item.status === 'suspended';
  r = await api(`/api/admin/accounts/${accountId}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'active', reason: 'Verification reactivation.' }) }); out.reactivationWorks = r.status === 200 && (await r.json()).item.status === 'active';
  r = await req('/api/admin/applications'); out.anonymousRejected = r.status === 401;
  r = await req('/api/admin/applications', { method: 'POST', headers: { origin: 'https://website.example', 'content-type': 'application/json', cookie }, body: '{}' }); out.csrfRejected = r.status === 403 || r.status === 405;
  r = await api('/api/admin/activity?limit=50'); body = await r.json(); out.auditVisible = r.status === 200 && body.items.some((item) => String(item.action).includes('application_approved'));
  console.log(JSON.stringify(out)); if (Object.values(out).some((value) => value !== true)) process.exitCode = 1;
 } catch (error) { console.error('Phase 04.B check failed:', error.message); process.exitCode = 1; } finally { await client.close().catch(() => {}); } })();
