export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

export class CrmApiError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

export async function crmFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/crm${path}`, {
    ...init,
    credentials: 'include',
    headers: { ...(init?.body ? { 'content-type': 'application/json' } : {}), ...(init?.headers || {}) },
  });
  const body = (await response.json().catch(() => null)) as ApiResult<T> | null;
  if (!response.ok || !body || !body.ok) {
    throw new CrmApiError(
      body && !body.ok ? body.error.code : 'REQUEST_FAILED',
      body && !body.ok ? body.error.message : 'The request could not be completed.',
    );
  }
  return body.data;
}

export function crmQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

export type Paged<T> = { items: T[]; total: number; page: number; pages: number; limit: number };
