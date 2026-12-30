import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { PartnerProfile } from '../../shared/partner.js';

const PARTNER_COOKIE = 'partnership_agent_session';
const LOGIN_PATH: Record<'agent' | 'sub_agent', string> = { agent: '/agent/login', sub_agent: '/sub-agent/login' };
const BACKEND_URL = process.env.CRM_EXPRESS_URL || 'http://127.0.0.1:5000';

export type PartnerSessionUser = { id: string; name: string; email: string; role: 'agent' | 'sub_agent'; status: string };

export async function getPartnerUserFromCookies(): Promise<PartnerSessionUser | null> {
  const store = await cookies();
  const raw = store.get(PARTNER_COOKIE)?.value;
  if (!raw) return null;
  try {
    const upstream = await fetch(`${BACKEND_URL}/api/auth/session`, {
      headers: { cookie: `${PARTNER_COOKIE}=${raw}` },
      cache: 'no-store',
    });
    if (!upstream.ok) return null;
    const body = (await upstream.json()) as { ok?: boolean; data?: { authenticated?: boolean; user?: PartnerSessionUser } };
    if (!body.ok || !body.data?.authenticated || !body.data.user) return null;
    const user = body.data.user;
    if (user.role !== 'agent' && user.role !== 'sub_agent') return null;
    return user;
  } catch {
    return null;
  }
}

export async function requirePartnerProfile(role: 'agent' | 'sub_agent'): Promise<PartnerProfile> {
  const store = await cookies();
  const raw = store.get(PARTNER_COOKIE)?.value;
  if (!raw) redirect(LOGIN_PATH[role]);
  let profile: PartnerProfile | null = null;
  try {
    const upstream = await fetch(`${BACKEND_URL}/api/partner/me`, {
      headers: { cookie: `${PARTNER_COOKIE}=${raw}` },
      cache: 'no-store',
    });
    if (upstream.ok) {
      const body = (await upstream.json()) as { ok?: boolean; data?: PartnerProfile };
      if (body.ok && body.data && body.data.role === role) profile = body.data;
    }
  } catch {
    profile = null;
  }
  if (!profile) redirect(LOGIN_PATH[role]);
  return profile;
}
