'use client';

/**
 * Normalizes Express `{ ok, data }` / `{ ok, error }` envelopes for Super Admin pages.
 *
 * Session-expiry handling: on a 401 the browser clears ONLY the invalid admin session
 * cookie (never partner cookies, CSRF cookie, or unrelated storage) and redirects to the
 * sign-in page once. A guard prevents repeated redirects when multiple in-flight requests
 * fail at the same time or when the login page itself triggers a data load.
 */

export class AdminApiError extends Error {
  constructor(public code: string, message: string, public status: number) {
    super(message);
  }
}

type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

const ADMIN_COOKIE = 'partnership_admin_session';
let redirectingToLogin = false;

function clearInvalidAdminSession() {
  if (typeof document === 'undefined') return;
  // Clear only the invalid admin session cookie; preserve partner/CSRF cookies and other data.
  document.cookie = `${ADMIN_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

function redirectToLogin() {
  if (typeof window === 'undefined') return;
  if (redirectingToLogin) return; // already navigating; do not loop
  if (window.location.pathname.startsWith('/login')) return; // never loop from the login page
  redirectingToLogin = true;
  clearInvalidAdminSession();
  window.location.assign('/login?session=expired');
}

function fail(response: Response, body: unknown): never {
  const error = (body as { error?: { message?: string; code?: string } } | null)?.error;
  const message = error?.message
    || (typeof error === 'string' ? error : '')
    || 'The request could not be completed.';
  const code = error?.code || 'REQUEST_FAILED';
  if (response.status === 401 || code === 'UNAUTHENTICATED') redirectToLogin();
  throw new AdminApiError(code, message, response.status);
}

async function unwrap<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null) as Envelope<T> | null;
  if (!response.ok || !body || !body.ok) fail(response, body);
  return body.data;
}

export async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    cache: 'no-store',
    headers: { ...(init?.body ? { 'content-type': 'application/json' } : {}), ...(init?.headers || {}) },
  });
  return unwrap<T>(response);
}

export type PagedResult<T> = { items: T[]; total: number; page: number; pages: number; limit: number };

export async function adminList<T>(path: string): Promise<PagedResult<T>> {
  const data = await adminFetch<PagedResult<T>>(path);
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    total: Number.isFinite(data?.total) ? data.total : 0,
    page: Number.isFinite(data?.page) ? data.page : 1,
    pages: Number.isFinite(data?.pages) ? data.pages : 1,
    limit: Number.isFinite(data?.limit) ? data.limit : 20,
  };
}

export async function adminAction<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  return adminFetch<T>(path, init);
}