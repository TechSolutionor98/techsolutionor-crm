import type { Db } from 'mongodb';
import { verifyPassword } from '../utils/password.js';

export type PartnerAccount = {
  _id: { toString(): string };
  name: string;
  email: string;
  role: 'agent' | 'sub_agent';
  status: 'pending_activation' | 'active' | 'suspended' | 'disabled';
  passwordHash?: string;
  passwordChangedAt?: Date;
};

export function publicPartner(account: PartnerAccount) {
  return { id: account._id.toString(), name: account.name, email: account.email, role: account.role, status: account.status };
}

export async function findPartnerAccount(db: Db, email: string): Promise<PartnerAccount | null> {
  return await db.collection('partner_accounts').findOne({ normalizedEmail: email.trim().toLowerCase() }) as unknown as PartnerAccount | null;
}

export async function verifyPartnerAccount(account: PartnerAccount | null, password: string): Promise<{ ok: boolean; reason?: string }> {
  if (!account) return { ok: false, reason: 'INVALID_CREDENTIALS' };
  if (!account.passwordHash) return { ok: false, reason: 'ACCOUNT_NOT_ACTIVATED' };
  if (account.status === 'suspended') return { ok: false, reason: 'ACCOUNT_SUSPENDED' };
  if (account.status === 'disabled') return { ok: false, reason: 'ACCOUNT_DISABLED' };
  if (account.status !== 'active') return { ok: false, reason: 'ACCOUNT_NOT_ACTIVE' };
  const valid = await verifyPassword(password, account.passwordHash);
  if (!valid) return { ok: false, reason: 'INVALID_CREDENTIALS' };
  return { ok: true };
}
