import type { Db } from 'mongodb';
import { verifyPassword } from '../utils/password.js';

export function publicAdmin(user: { _id: { toString(): string }; name?: string; email?: string }) {
  return { id: user._id.toString(), name: user.name || '', email: user.email || '', role: 'super_admin' as const };
}

export async function authenticateAdmin(db: Db, email: string, password: string) {
  const user = await db.collection('partnership_admin_users').findOne({ normalizedEmail: email.trim().toLowerCase(), status: 'active' }) as unknown as { _id: { toString(): string }; name?: string; email?: string; passwordHash: string } | null;
  if (!user) return null;
  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) return null;
  return { user: publicAdmin(user), userId: user._id.toString() };
}
