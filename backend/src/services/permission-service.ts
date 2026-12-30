import { ObjectId, type Db } from 'mongodb';
import { applyOverrides, permissionsForRole, sanitizeOverrides, type PermissionMatrix, type PermissionOverrides, type Role } from '../../../shared/index.js';

export type PermissionDoc = {
  _id: unknown;
  role: Role;
  overrides?: PermissionOverrides;
  updatedAt?: Date;
  updatedBy?: string | null;
};

const COLLECTION = 'role_permissions';

// Super Admin authority is fixed by design and cannot be reduced through overrides.
export async function getEffectivePartnerPermissions(db: Db, role: Role, account?: { permissionOverrides?: PermissionOverrides } | null): Promise<PermissionMatrix> {
  const rolePermissions = await getRolePermissions(db, role);
  return applyOverrides(rolePermissions, account?.permissionOverrides);
}

export async function getPartnerAccountPermissions(db: Db, accountId: string): Promise<PermissionMatrix | null> {
  const accountObjectId = /^[a-f\d]{24}$/i.test(accountId) ? new ObjectId(accountId) : null;
  const account = accountObjectId
    ? await db.collection('partner_accounts').findOne({ _id: accountObjectId } as never) as unknown as { role: Role; permissionOverrides?: PermissionOverrides } | null
    : null;
  if (!account) return null;
  return getEffectivePartnerPermissions(db, account.role, account);
}

export async function getRolePermissions(db: Db, role: Role): Promise<PermissionMatrix> {
  const base = permissionsForRole(role);
  if (role === 'super_admin') return base;
  const doc = await db.collection(COLLECTION).findOne({ role }) as unknown as PermissionDoc | null;
  return applyOverrides(base, doc?.overrides);
}

export async function getRoleOverrides(db: Db, role: Role): Promise<PermissionOverrides | null> {
  if (role === 'super_admin') return null;
  const doc = await db.collection(COLLECTION).findOne({ role }) as unknown as PermissionDoc | null;
  return doc?.overrides ?? null;
}

export async function updateRolePermissions(db: Db, role: Role, overrides: PermissionOverrides, actorId: string): Promise<PermissionMatrix> {
  if (role === 'super_admin') throw new Error('SUPER_ADMIN_IMMUTABLE');
  const clean = sanitizeOverrides(overrides);
  const now = new Date();
  const collection = db.collection(COLLECTION);
  const existing = await collection.findOne({ role }) as unknown as PermissionDoc | null;
  if (existing) {
    await collection.updateOne({ _id: existing._id } as never, { $set: { overrides: clean, updatedAt: now, updatedBy: actorId } } as never);
  } else {
    await collection.insertOne({ role, overrides: clean, updatedAt: now, updatedBy: actorId } as never);
  }
  return applyOverrides(permissionsForRole(role), clean);
}

export async function listRolePermissions(db: Db): Promise<Array<{ role: Role; permissions: PermissionMatrix; overrides: PermissionOverrides | null; updatedAt: Date | null }>> {
  const docs = await db.collection(COLLECTION).find({}).toArray() as unknown as PermissionDoc[];
  const byRole = new Map(docs.map((doc) => [doc.role, doc]));
  return (['super_admin', 'agent', 'sub_agent'] as Role[]).map((role) => ({
    role,
    permissions: role === 'super_admin' ? permissionsForRole(role) : applyOverrides(permissionsForRole(role), byRole.get(role)?.overrides),
    overrides: role === 'super_admin' ? null : byRole.get(role)?.overrides ?? null,
    updatedAt: byRole.get(role)?.updatedAt ?? null,
  }));
}
