import { cookies } from 'next/headers';

// Super Admin session verification is delegated to the Express backend
// (GET /api/auth/session), the same pattern partner-auth.ts uses for
// agents/sub-agents. The frontend holds no database credentials: its only
// runtime setting is CRM_EXPRESS_URL (see .env.example).
//
// Only the admin cookie is forwarded, never the partner cookie, and the
// backend-reported role must be exactly 'super_admin' — a partner
// (agent/sub-agent) session cannot pass the admin layout.
export const ADMIN_COOKIE = 'partnership_admin_session';
const BACKEND_URL = process.env.CRM_EXPRESS_URL || 'http://127.0.0.1:5000';

export type AdminUser = { id: string; name: string; email: string; role: 'super_admin' };

export async function getAdminFromCookies(): Promise<AdminUser | null> {
  const store = await cookies();
  const raw = store.get(ADMIN_COOKIE)?.value;
  if (!raw) return null;
  try {
    const upstream = await fetch(`${BACKEND_URL}/api/auth/session`, {
      headers: { cookie: `${ADMIN_COOKIE}=${raw}` },
      cache: 'no-store',
    });
    if (!upstream.ok) return null;
    const body = (await upstream.json()) as {
      ok?: boolean;
      data?: { authenticated?: boolean; user?: { id?: unknown; name?: unknown; email?: unknown; role?: unknown } };
    };
    const user = body.data?.user;
    if (!body.ok || !body.data?.authenticated || !user || user.role !== 'super_admin' || typeof user.id !== 'string') {
      return null;
    }
    return {
      id: user.id,
      name: typeof user.name === 'string' ? user.name : '',
      email: typeof user.email === 'string' ? user.email : '',
      role: 'super_admin',
    };
  } catch {
    return null;
  }
}
