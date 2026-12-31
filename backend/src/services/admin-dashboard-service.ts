import type { Db } from 'mongodb'; import { ObjectId } from 'mongodb'; import { escapeRegex, mapApplication } from './application-mapping.js'; import { ALL_PARTNERSHIP_CATEGORIES, PARTNERSHIP_CATEGORIES, LEGACY_PARTNERSHIP_CATEGORIES } from './partnership-categories.js'; import { HttpError } from '../utils/http.js'; import { normalizeEmail } from '../utils/password.js'; import { assertEmailAvailable, stripSensitiveFields } from './account-management-service.js';
export function getDashboardOverview(db: Db) {   const apps = db.collection('partner_applications');   const accounts = db.collection('partner_accounts');   return Promise.all([     apps.countDocuments({}),     apps.countDocuments({ $or: [{ status: { $exists: false } }, { status: null }, { status: { $in: ['pending_review', 'pending', 'Pending review', 'Pending Review', 'submitted'] } }] } as never),     apps.countDocuments({ status: { $in: ['approved', 'Approved', 'accepted'] } } as never),     apps.countDocuments({ status: { $in: ['rejected', 'Rejected', 'declined'] } } as never),     apps.countDocuments({ status: { $in: ['more_information', 'information_requested', 'needs_information'] } } as never),     accounts.countDocuments({ role: 'agent' } as never),     accounts.countDocuments({ role: 'sub_agent' } as never),     accounts.countDocuments({ status: 'active' } as never),     accounts.countDocuments({ status: 'pending_activation' } as never),     accounts.countDocuments({ status: 'suspended' } as never),     apps.find({}).sort({ createdAt: -1 }).limit(6).toArray(),     db.collection('partnership_audit_events').find({}).sort({ createdAt: -1 }).limit(6).toArray(),     apps.aggregate([{ $group: { _id: { $ifNull: ['$partnershipCategory', { $ifNull: ['$categoryId', { $ifNull: ['$partnershipType', { $ifNull: ['$partnerModel', '$category'] }] }] }] }, count: { $sum: 1 } } }]).toArray(),     apps.aggregate([{ $match: { createdAt: { $gte: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000) } } }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray(),
]).then(([totalApplications, pendingApplications, approvedApplications, rejectedApplications, moreInformation, agents, subAgents, activeAccounts, pendingActivations, suspendedAccounts, rawRecent, recentActivity, categoryCounts, monthlyCounts]) => {
    const byCategory = new Map(categoryCounts.map((item) => [String(item._id), Number(item.count)]));
    const countFor = (category: { id: string; title: string; model: string }) => byCategory.get(category.id) || byCategory.get(category.title) || byCategory.get(category.model) || 0;
    const statusDistribution = [
      { key: 'pending_review', label: 'Pending', value: pendingApplications },
      { key: 'approved', label: 'Approved', value: approvedApplications },
      { key: 'rejected', label: 'Rejected', value: rejectedApplications },
      { key: 'more_information', label: 'More information', value: moreInformation },
    ];
    return {
      metrics: { totalApplications, pendingApplications, approvedApplications, rejectedApplications, agents, subAgents, activeAccounts, pendingActivations, suspendedAccounts },
      recentApplications: rawRecent.map((doc) => mapApplication(doc as Record<string, unknown>)),
      recentActivity: recentActivity.map((event) => ({ id: String(event._id), action: String(event.action || 'activity'), target: String(event.target || ''), createdAt: event.createdAt instanceof Date ? event.createdAt.toISOString() : null })),
      statusDistribution,
      categoryDistribution: [
        ...PARTNERSHIP_CATEGORIES.map((category) => ({ key: category.id, label: category.title, value: countFor(category) })),
        ...LEGACY_PARTNERSHIP_CATEGORIES.map((category) => ({ key: category.id, label: category.title, value: countFor(category), legacy: true })).filter((item) => item.value > 0),
      ],
      monthlyApplications: monthlyCounts.map((item) => ({ month: String(item._id), value: Number(item.count) })),
    };
  });
}

export function listActivityEvents(db: Db, params: Record<string, string>) {
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page || '1', 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(params.limit || '20', 10) || 20));
  const skip = (page - 1) * limit;
  const search = params.q?.trim().slice(0, 120) || '';
  const action = params.action?.trim().slice(0, 80) || '';
  const query: Record<string, unknown> = {};
  if (action) query.action = action;
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ action: regex }, { target: regex }, { actorId: regex }];
  }
  const collection = db.collection('partnership_audit_events');
  return Promise.all([
    collection.countDocuments(query as never),
    collection.find(query as never).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).toArray(),
  ]).then(async ([total, events]) => {
    const actorIds = [...new Set(events.map((item) => item.actorId).filter((value) => typeof value === 'string'))];
    const actorObjectIds = actorIds.map((value) => /^[a-f\d]{24}$/i.test(value) ? new ObjectId(value) : null).filter((value): value is ObjectId => value !== null);
    const admins = actorObjectIds.length ? await db.collection('partnership_admin_users').find({ _id: { $in: actorObjectIds } } as never, { projection: { name: 1, email: 1 } } as never).toArray() : [];
    const actors = new Map(admins.map((admin) => [admin._id.toString(), admin.name || admin.email || 'Administrator']));
    return { items: events.map((event) => ({ id: event._id.toString(), action: event.action, actorId: event.actorId, actorName: actors.get(String(event.actorId)) || (event.actorId ? 'Administrator' : 'System'), target: event.target, createdAt: event.createdAt, ipAddress: event.ipAddress || null })), page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) };
  });
}

export async function addAdministrativeNote(db: Db, body: Record<string, unknown>, actorId: string, actorName: string) {
  const targetType = body.targetType;
  const targetId = typeof body.targetId === 'string' ? body.targetId : '';
  const value = typeof body.text === 'string' ? body.text.trim() : '';
  if (!['application', 'account'].includes(String(targetType)) || !/^[a-f\d]{24}$/i.test(targetId)) throw new HttpError(400, 'VALIDATION_ERROR', 'Choose a valid application or account.');
  if (!value || value.length > 2000) throw new HttpError(400, 'VALIDATION_ERROR', 'Notes must contain 1 to 2,000 characters.');
  const collection = targetType === 'application' ? 'partner_applications' : 'partner_accounts';
  if (!await db.collection(collection).findOne({ _id: new ObjectId(targetId) } as never, { projection: { _id: 1 } } as never)) throw new HttpError(404, 'NOT_FOUND', 'Record not found.');
  const now = new Date();
  const result = await db.collection('partner_admin_notes').insertOne({ targetType, targetId, text: value, actorId, actorName, createdAt: now, updatedAt: now } as never);
  return { item: { id: result.insertedId.toString(), targetType, targetId, text: value, actorName, createdAt: now }, auditAction: 'administrative_note_added', auditTarget: `${targetType}:${targetId}`, auditDetails: { noteId: result.insertedId.toString() } };
}

export async function getAdminSettings(db: Db, adminId: string, currentSessionId: string) {
  const objectId = /^[a-f\d]{24}$/i.test(adminId) ? new ObjectId(adminId) : null;
  if (!objectId) throw new HttpError(404, 'NOT_FOUND', 'Administrator profile is unavailable.');
  const [profile, sessions] = await Promise.all([
    db.collection('partnership_admin_users').findOne({ _id: objectId, status: 'active' } as never, { projection: { name: 1, email: 1, role: 1, createdAt: 1, updatedAt: 1 } } as never),
    db.collection('partnership_admin_sessions').find({ adminUserId: adminId, expiresAt: { $gt: new Date() }, revokedAt: { $exists: false } } as never, { projection: { createdAt: 1, lastUsedAt: 1, expiresAt: 1, userAgent: 1 } } as never).sort({ lastUsedAt: -1 }).limit(20).toArray(),
  ]);
  return {
    profile: profile ? stripSensitiveFields(profile) : profile,
    sessions: sessions.map((session) => ({ id: session._id.toString(), current: session._id.toString() === currentSessionId, createdAt: session.createdAt, lastUsedAt: session.lastUsedAt || session.createdAt, expiresAt: session.expiresAt, device: session.userAgent || 'Unknown browser' })),
    configuration: { database: process.env.PARTNERSHIP_DB_NAME || 'techsolutionor_partnership_dev', invitationMode: 'Development recording only — no email is sent', rolePermissions: 'Static Super Admin access; dynamic permissions are deferred to Phase 05.' },
  };
}

export async function updateAdminProfile(db: Db, admin: { id: string; name: string; email: string; role: string }, body: Record<string, unknown>) {
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
  const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
  if (!name) throw new HttpError(400, 'VALIDATION_ERROR', 'Enter a display name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'VALIDATION_ERROR', 'Enter a valid administrator email.');
  const adminId = /^[a-f\d]{24}$/i.test(admin.id) ? new ObjectId(admin.id) : null;
  if (!adminId) throw new HttpError(404, 'NOT_FOUND', 'Administrator profile is unavailable.');
  const current = await db.collection('partnership_admin_users').findOne({ _id: adminId, status: 'active' } as never, { projection: { name: 1, email: 1, normalizedEmail: 1 } } as never);
  if (!current) throw new HttpError(404, 'NOT_FOUND', 'Administrator profile is unavailable.');
  const emailChanged = email !== (current.normalizedEmail || normalizeEmail(String(current.email || '')));
  // Cross-collection duplicate check: the new email must not belong to a
  // partner account or another administrator.
  if (emailChanged) await assertEmailAvailable(db, email, { adminUserId: admin.id });
  try {
    const result = await db.collection('partnership_admin_users').updateOne({ _id: adminId, status: 'active' } as never, { $set: { name, email, normalizedEmail: email, updatedAt: new Date() } } as never);
    if (!result.matchedCount) throw new HttpError(404, 'NOT_FOUND', 'Administrator profile is unavailable.');
    if (emailChanged) {
      // Email is the login identity: revoke every admin session (including
      // the current one) so the administrator signs in again with the new email.
      await db.collection('partnership_admin_sessions').updateMany({ adminUserId: admin.id, revokedAt: { $exists: false } } as never, { $set: { revokedAt: new Date(), revokedReason: 'email_changed' } } as never);
    }
    return { profile: { id: admin.id, name, email, role: admin.role }, auditAction: 'admin_profile_updated', auditTarget: `admin:${admin.id}`, auditDetails: { nameChanged: name !== current.name, emailChanged } };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) throw new HttpError(409, 'DUPLICATE', 'That administrator email is already in use.');
    throw new HttpError(503, 'STORAGE_ERROR', 'Profile update failed.');
  }
}

export async function revokeAdminSessionById(db: Db, sessionId: string, adminId: string) {
  const sessionObjectId = /^[a-f\d]{24}$/i.test(sessionId) ? new ObjectId(sessionId) : null;
  const adminObjectId = /^[a-f\d]{24}$/i.test(adminId) ? new ObjectId(adminId) : null;
  if (!sessionObjectId || !adminObjectId) throw new HttpError(404, 'NOT_FOUND', 'Session not found.');
  const result = await db.collection('partnership_admin_sessions').updateOne({ _id: sessionObjectId, adminUserId: adminId, revokedAt: { $exists: false } } as never, { $set: { revokedAt: new Date(), revokedReason: 'admin_revoked' } } as never);
  if (!result.modifiedCount) throw new HttpError(404, 'NOT_FOUND', 'Session not found or already revoked.');
  return { ok: true, auditAction: 'admin_session_revoked', auditTarget: `admin-session:${sessionId}` };
}
































